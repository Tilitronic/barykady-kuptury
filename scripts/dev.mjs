#!/usr/bin/env node
/**
 * `pnpm dev` — run the Quasar dev server with the Bun calendar mock attached.
 *
 * WHY THE MOCK IS PART OF `dev` NOW
 * ---------------------------------
 * `quasar.config.ts` (T-037 Lane B) proxies `/.netlify/functions/calendar-events`
 * to the Bun mock in development. Without that mock the Events page fails on
 * every ordinary `pnpm dev`, yet the only way to get it used to be `pnpm demo`,
 * which also starts Supabase, applies migrations and seeds demo content. A
 * developer who only wants the app had to choose between an erroring calendar
 * and a heavy database reset.
 *
 * This script starts just the mock — no migrations, no seed, no Supabase — and
 * then runs `quasar dev` in the foreground. Database setup remains `pnpm demo`'s
 * job and stays idempotent there.
 *
 * MOCK LIFECYCLE
 * --------------
 * - A mock started by this run is stopped on normal exit, SIGINT and SIGTERM.
 *   The dev server runs in its own process group, so Ctrl-C is forwarded to the
 *   whole group and neither process is orphaned.
 * - A mock reused from `pnpm demo` (or `pnpm demo:calendar`) is NEVER stopped
 *   here: the demo workflow owns it, and ending a dev session must not tear down
 *   someone else's environment.
 * - The recorded PID is re-verified against `/proc` (`pidMatches`) before it is
 *   signalled, so a recycled PID is never killed.
 *
 * WHY NODE RUNS THIS ENTRY POINT
 * ------------------------------
 * Node is the runtime guaranteed by `engines`. That lets the script detect a
 * missing Bun binary and print the same actionable message as `pnpm demo`
 * instead of failing with a bare "command not found". Bun is still required to
 * serve the mock, so a missing runtime is a hard error rather than a silent
 * calendar-less dev server: a degraded mode would look identical to an upstream
 * outage and hide the actual setup problem.
 *
 * Environment:
 *   CALENDAR_MOCK_PORT  mock port (default 8787), forwarded to the Vite proxy
 *   DEMO_DEV_PORT       Quasar dev-server port (default 9000)
 */
import { spawn } from "node:child_process";
import { constants as osConstants } from "node:os";
import {
  APP_DIR,
  CALENDAR_PATH,
  MOCK_MARKER,
  REPO_ROOT,
  assertBunCommand,
  canConnect,
  devBaseUrl,
  devPort,
  ensureCalendarMock,
  isProcessAlive,
  mockBaseUrl,
  portInUseMessage,
  readPid,
  removePid,
  stopProcessByPid
} from "./demo/demo-lib.mjs";

/** Mock state is module-scoped because signal handlers must reach it later. */
let calendarMock = null;
let devProcess = null;
let stopping = false;
let mockReleased = false;

function usage() {
  console.log(`Usage: pnpm dev

Starts the Bun calendar mock (reusing a running one) and runs the Quasar dev
server in the foreground. Ctrl-C stops both, but a mock started by \`pnpm demo\`
is left running.

Environment:
  CALENDAR_MOCK_PORT  calendar mock port (default 8787)
  DEMO_DEV_PORT       Quasar dev-server port (default 9000)

For a seeded database and demo users use \`pnpm demo\` instead.
`);
}

function exitCodeForSignal(signal) {
  const signalNumber = osConstants.signals[signal] ?? 0;
  return signalNumber > 0 ? 128 + signalNumber : 1;
}

/**
 * Sends a signal to the dev server's process group. The group contains the
 * `pnpm exec` wrapper and Quasar/Vite beneath it, so one call stops the whole
 * tree instead of leaving a child attached to the port.
 */
function forwardToDevServer(signal) {
  if (
    devProcess === null ||
    devProcess.exitCode !== null ||
    devProcess.signalCode !== null
  ) {
    return;
  }

  try {
    process.kill(-devProcess.pid, signal);
    return;
  } catch {
    // The group may already be gone while the leader is still reaping.
  }

  try {
    devProcess.kill(signal);
  } catch {
    // Nothing left to signal; the exit handler still releases the mock.
  }
}

/**
 * Stops the mock only when this run started it. Re-reading the PID file instead
 * of using the recorded PID could target a mock that `pnpm demo` started later,
 * so identity is checked against the exact PID we spawned.
 */
async function releaseCalendarMock() {
  if (mockReleased) return;
  mockReleased = true;

  if (calendarMock === null || !calendarMock.startedByThisRun) return;

  const { pid } = calendarMock;
  const stopped = await stopProcessByPid(pid, MOCK_MARKER, { cwd: REPO_ROOT });

  // A stale file is safe to remove only once the process is proven gone; if the
  // PID now belongs to something else, leave the file for `demo:stop` to judge.
  if (!isProcessAlive(pid) && readPid("calendar-mock") === pid) {
    removePid("calendar-mock");
  }

  console.log(
    stopped
      ? `dev: stopped the calendar mock (PID ${pid})`
      : "dev: the calendar mock was already stopped"
  );
}

function handleSignal(signal) {
  if (stopping) return;
  stopping = true;

  const mockNote = calendarMock?.startedByThisRun
    ? " and the mock it started"
    : "";
  console.log(
    `\ndev: ${signal} received — stopping the dev server${mockNote}…`
  );
  forwardToDevServer(signal);

  // Safety net for a wedged child: without it a terminal close could wait
  // forever and leave the mock running.
  const forceStop = setTimeout(() => forwardToDevServer("SIGKILL"), 10_000);
  forceStop.unref();
}

/** Releases the mock, then mirrors the dev server's exit status to the shell. */
async function finish(exitCode, exitSignal) {
  await releaseCalendarMock();
  process.exit(exitSignal ? exitCodeForSignal(exitSignal) : (exitCode ?? 1));
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    usage();
    return;
  }

  assertBunCommand();

  const port = devPort();
  const baseUrl = devBaseUrl(port);

  // Checked before the mock starts so a busy port does not leave a stray mock.
  if (await canConnect(port)) {
    throw new Error(
      portInUseMessage("Quasar dev server", port, "DEMO_DEV_PORT", "pnpm dev")
    );
  }

  calendarMock = await ensureCalendarMock({
    label: "dev",
    retryHint: "pnpm dev"
  });

  console.log(
    `dev: calendar events come from ${mockBaseUrl(calendarMock.port)}${CALENDAR_PATH}`
  );
  console.log(
    `dev: starting the Quasar dev server on ${baseUrl} (Ctrl-C stops both)…`
  );

  // Only force a port when the caller asked for one: passing `-p` always makes
  // Quasar print a port-tip, and the default experience should stay unchanged.
  const quasarArguments = ["--dir", APP_DIR, "exec", "quasar", "dev"];
  if (process.env.DEMO_DEV_PORT?.trim()) {
    quasarArguments.push("-p", String(port));
  }

  devProcess = spawn("pnpm", quasarArguments, {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      // Keep the Vite proxy target aligned with the mock this run is using.
      CALENDAR_MOCK_PORT: String(calendarMock.port)
    },
    stdio: "inherit",
    // Own process group: one signal reaches pnpm and Quasar/Vite together.
    detached: true
  });

  devProcess.once("error", error => {
    void (async () => {
      await releaseCalendarMock();
      console.error(
        `dev: could not start the Quasar dev server: ${error.message}`
      );
      process.exit(1);
    })();
  });

  devProcess.once("exit", (exitCode, exitSignal) => {
    void finish(exitCode, exitSignal);
  });

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => handleSignal(signal));
  }
}

main().catch(async error => {
  await releaseCalendarMock();
  console.error(
    `\n✖ dev: ${error instanceof Error ? error.message : String(error)}\n`
  );
  process.exit(1);
});
