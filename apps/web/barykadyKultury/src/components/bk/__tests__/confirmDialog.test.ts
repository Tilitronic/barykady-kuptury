import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref } from "vue";

import { mountWithPlugins } from "@/test-utils/mount";

import BkConfirmDialog from "../BkConfirmDialog.vue";

/**
 * Spec axis: docs/tickets/T-027-admin-projects.md — "delete requires
 * confirmation, restores focus, and RLS permits only admins" and
 * docs/DESIGN_SYSTEM.md §6 (complete keyboard operation, no keyboard traps,
 * programmatic focus management).
 *
 * The dialog is the destructive-action seam: it must move focus into itself,
 * close on Escape, and return focus to the control that opened it so a keyboard
 * user is never stranded.
 *
 * WHY these assertions query document.body instead of the wrapper: the dialog
 * is now a QDialog, which teleports its surface to a portal node. `wrapper.find`
 * only sees the component's own tree, so every portal-aware assertion reads the
 * document (D-51).
 */
const Harness = defineComponent({
  components: { BkConfirmDialog },
  setup() {
    const open = ref(false);
    const confirmations = ref(0);
    return { open, confirmations };
  },
  template: `
    <div>
      <button id="delete-trigger" type="button" @click="open = true">
        Delete project
      </button>
      <BkConfirmDialog
        v-model="open"
        title="Delete this project?"
        message="This cannot be undone."
        confirm-label="Delete"
        cancel-label="Cancel"
        @confirm="confirmations += 1"
      />
      <p id="confirm-count">{{ confirmations }}</p>
    </div>
  `
});

/** Wrappers mounted into the document; unmounted before the body is cleared. */
const mountedWrappers: Array<Awaited<ReturnType<typeof mountWithPlugins>>> = [];

async function flush(): Promise<void> {
  await nextTick();
  // QDialog completes its 0 ms show/hide transition on a timer, and queues the
  // focus restore until that timer fires; a microtask flush is not enough.
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

/** Attach to the document so `document.activeElement` reflects focus. */
async function mountHarness() {
  const wrapper = await mountWithPlugins(Harness, { attachTo: document.body });
  mountedWrappers.push(wrapper);
  return wrapper;
}

/** The portal root that carries role="dialog". */
function dialog(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>('[role="dialog"]');
}

function portalQuery<T extends Element>(selector: string): T | null {
  return document.body.querySelector<T>(selector);
}

/**
 * QDialog closes on Escape through Quasar's escape-key helper, which listens on
 * window keyup and identifies the key by the legacy keyCode field. Happy-dom
 * leaves keyCode at 0 unless the init sets it, so both fields are required.
 */
function pressEscape(): void {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true })
  );
  window.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Escape", keyCode: 27, bubbles: true })
  );
}

/**
 * Focus the trigger (happy-dom does not move focus on click, unlike a real
 * browser), then open the dialog.
 */
async function openDialog(
  wrapper: Awaited<ReturnType<typeof mountHarness>>
): Promise<void> {
  const trigger = wrapper.get("#delete-trigger");
  (trigger.element as HTMLElement).focus();
  await trigger.trigger("click");
  await flush();
}

afterEach(() => {
  // Unmount first: it removes the portal node and releases QDialog's scroll
  // lock; only then is clearing the body safe.
  for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount();
  document.body.innerHTML = "";
});

describe("BkConfirmDialog", () => {
  it("is absent until opened, then exposes a labelled modal dialog", async () => {
    const wrapper = await mountHarness();

    expect(dialog()).toBeNull();

    await openDialog(wrapper);

    const element = dialog();
    expect(element).not.toBeNull();
    expect(element!.getAttribute("aria-modal")).toBe("true");
    expect(element!.textContent).toContain("Delete this project?");
    expect(element!.textContent).toContain("This cannot be undone.");

    // The accessible name/description must point at the visible copy, not at
    // decorative ids: a screen reader announces the question and the warning.
    const titleId = element!.getAttribute("aria-labelledby");
    const messageId = element!.getAttribute("aria-describedby");
    expect(titleId).toBeTruthy();
    expect(messageId).toBeTruthy();
    expect(document.getElementById(titleId!)?.textContent).toBe(
      "Delete this project?"
    );
    expect(document.getElementById(messageId!)?.textContent).toBe(
      "This cannot be undone."
    );
  });

  it("moves focus into the dialog (cancel is the safe default)", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "confirm-cancel"
    );
  });

  it("closes on Escape and restores focus to the trigger", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    pressEscape();
    await flush();

    expect(dialog()).toBeNull();
    expect(document.activeElement?.id).toBe("delete-trigger");
  });

  it("closes on cancel and restores focus without confirming", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    portalQuery<HTMLButtonElement>('[data-testid="confirm-cancel"]')!.click();
    await flush();

    expect(wrapper.get("#confirm-count").text()).toBe("0");
    expect(document.activeElement?.id).toBe("delete-trigger");
  });

  it("confirms the destructive action and closes", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    portalQuery<HTMLButtonElement>('[data-testid="confirm-accept"]')!.click();
    await flush();

    expect(wrapper.get("#confirm-count").text()).toBe("1");
    expect(dialog()).toBeNull();
  });

  it("keeps focus inside the dialog when it tries to escape", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    // QDialog does not intercept Tab. It listens for focus leaving the modal and
    // pulls it back to the first tabbable control, which is the safe action.
    // Simulating the browser's Tab handoff to the page trigger proves the same
    // guarantee the old hand-rolled trap provided: focus never lands on page
    // chrome behind the dialog.
    const accept = portalQuery<HTMLButtonElement>(
      '[data-testid="confirm-accept"]'
    )!;
    accept.focus();
    await flush();
    (wrapper.get("#delete-trigger").element as HTMLElement).focus();
    await flush();

    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "confirm-cancel"
    );
  });
});
