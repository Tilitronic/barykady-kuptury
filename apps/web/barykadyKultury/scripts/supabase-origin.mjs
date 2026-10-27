#!/usr/bin/env node
/**
 * D-56 item 2 — derive the exact Supabase origin for a production CSP.
 *
 * WHY a shared module instead of inlining the URL handling in the build:
 * - The build script and `verify:deploy` must agree on the *same* normalised
 *   origin. If they each implement trimming/validation, the verifier can pass
 *   while the shipped policy points somewhere else. One pure function is the
 *   single source of truth.
 * - `VITE_SUPABASE_URL` is owner-supplied and may be `.env.local`-loaded at
 *   build time (Quasar's dotenv pipeline) or injected by Netlify. The helper
 *   accepts either a raw string or an env-like object so callers do not need
 *   their own extraction logic.
 *
 * Security intent (D-56): a CSP wildcard such as `https://*.supabase.co` lets
 * any XSS exfiltrate to *any* Supabase project. The production policy must
 * name the one project origin. This module never returns the wildcard; the
 * caller decides how to degrade when the origin is missing/local.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Hostnames that mean "development machine", not a hosted Supabase project. */
const LOOPBACK_HOSTS = new Set(["localhost", "::1", "0.0.0.0"]);

/**
 * True for loopback hosts. `URL.hostname` keeps IPv6 brackets, so strip them
 * before comparing; `127.0.0.0/8` is also entirely loopback per RFC 1122.
 */
export function isLocalHostname(hostname) {
  const host = String(hostname)
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  return (
    LOOPBACK_HOSTS.has(host) ||
    host.endsWith(".localhost") ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

/** Accept both `supabaseOrigins("https://...")` and `supabaseOrigins(env)`. */
function readRawUrl(value) {
  if (typeof value === "string") {
    return value;
  }
  return value?.VITE_SUPABASE_URL;
}

/**
 * Classify and normalise `VITE_SUPABASE_URL`.
 *
 * - `state: "pinned"` — absolute http(s), non-local; `httpOrigin`/`wsOrigin`
 *   are the exact CSP host sources (realtime uses `ws(s)://`).
 * - `state: "missing"` — unset/blank; callers should warn and use a dev-safe
 *   fallback.
 * - `state: "local"` — loopback; deliberately treated like missing because a
 *   localhost origin must never be baked into a deployed policy.
 * - `state: "invalid"` — not an absolute http(s) URL; the production build
 *   treats this as a hard error (a typo must not silently widen the policy).
 *
 * The returned origins never contain a path, query, fragment or wildcard:
 * CSP host sources only need the origin, and `URL.origin` drops the trailing
 * slash that operators habitually append to `VITE_SUPABASE_URL`.
 */
export function inspectSupabaseUrl(value) {
  const raw = readRawUrl(value);
  const trimmed = raw?.trim() ?? "";

  if (trimmed === "") {
    return { httpOrigin: null, wsOrigin: null, state: "missing" };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { httpOrigin: null, wsOrigin: null, state: "invalid" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { httpOrigin: null, wsOrigin: null, state: "invalid" };
  }

  // Never echo a wildcard back as a "pinned" origin. A wildcard input is a
  // configuration error, not a host source to normalise.
  if (parsed.hostname.includes("*")) {
    return { httpOrigin: null, wsOrigin: null, state: "invalid" };
  }

  if (isLocalHostname(parsed.hostname)) {
    return { httpOrigin: null, wsOrigin: null, state: "local" };
  }

  const httpOrigin = parsed.origin;
  const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";

  return {
    httpOrigin,
    // Realtime connects over a WebSocket to the same host. Deriving it from
    // the parsed protocol keeps http(s) and ws(s) aligned without a second
    // configuration knob.
    wsOrigin: `${wsProtocol}//${parsed.host}`,
    state: "pinned"
  };
}

/**
 * The public contract used by tests and callers that only need CSP sources.
 * Kept intentionally small: `{ httpOrigin, wsOrigin }`, nulls when the value
 * is not a deployable origin.
 */
export function supabaseOrigins(value) {
  const { httpOrigin, wsOrigin } = inspectSupabaseUrl(value);
  return { httpOrigin, wsOrigin };
}

/**
 * Build the two CSP source-list fragments the policy needs.
 *
 * `connect-src` needs the WebSocket form for Supabase Realtime; `img-src`
 * only needs the HTTP(S) origin. `pinned: false` is the development fallback
 * (the old wildcard) and must always be accompanied by a visible warning in
 * the caller — never used quietly for a real origin.
 */
export function supabaseCspSources(value) {
  const { httpOrigin, wsOrigin, state } = inspectSupabaseUrl(value);

  if (state !== "pinned" || httpOrigin === null || wsOrigin === null) {
    return {
      pinned: false,
      state,
      connectSrc: "https://*.supabase.co",
      imgSrc: "https://*.supabase.co"
    };
  }

  return {
    pinned: true,
    state,
    connectSrc: `${httpOrigin} ${wsOrigin}`,
    imgSrc: httpOrigin
  };
}

/**
 * Resolve the URL the app build actually used.
 *
 * An explicitly-set process variable (including an empty string) wins; this
 * lets `VITE_SUPABASE_URL= pnpm build` deterministically exercise the missing
 * fallback even when `.env.local` exists. Otherwise read the same `.env.local`
 * Quasar loads, so the CSP cannot silently use a wildcard while the bundle
 * talks to a real project.
 */
export async function resolveSupabaseUrl({ appRoot, env = process.env } = {}) {
  if (env.VITE_SUPABASE_URL !== undefined) {
    return env.VITE_SUPABASE_URL;
  }

  if (appRoot === undefined) {
    return undefined;
  }

  const text = await readFile(join(appRoot, ".env.local"), "utf8").catch(
    () => ""
  );

  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match?.[1] !== "VITE_SUPABASE_URL") {
      continue;
    }
    return match[2].replace(/^["']|["']$/g, "").trim();
  }

  return undefined;
}
