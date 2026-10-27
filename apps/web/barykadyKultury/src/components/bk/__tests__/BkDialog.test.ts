import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref } from "vue";

import { mountWithPlugins } from "@/test-utils/mount";

import BkButton from "../BkButton.vue";
import BkDialog from "../BkDialog.vue";

/**
 * BkDialog — the modal-seam focus contract (T-049 Phase 4, D-51).
 *
 * QDialog owns the behaviour, but the wrapper is the seam every consumer uses,
 * so these tests pin the guarantees callers rely on: focus enters, stray focus
 * is recaptured, focus returns to the opener, and Escape is reported as a
 * dismiss. All queries read `document.body` because QDialog teleports its
 * surface out of `wrapper.find` scope.
 */
const Harness = defineComponent({
  components: { BkButton, BkDialog },
  setup() {
    const open = ref(false);
    const dismissals = ref(0);
    return { open, dismissals };
  },
  template: `
    <div>
      <button id="opener" type="button" @click="open = true">Open settings</button>
      <BkDialog
        v-model="open"
        aria-labelledby="settings-title"
        @dismiss="dismissals += 1"
      >
        <div class="test-dialog">
          <h2 id="settings-title">Settings</h2>
          <BkButton id="first-action" data-autofocus="true" label="First" />
          <BkButton id="last-action" label="Last" />
        </div>
      </BkDialog>
      <p id="dismiss-count">{{ dismissals }}</p>
    </div>
  `
});

const mountedWrappers: Array<Awaited<ReturnType<typeof mountWithPlugins>>> = [];

async function flush(): Promise<void> {
  await nextTick();
  // The 0 ms show/hide completion timer also releases the focus queue.
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

async function mountHarness() {
  const wrapper = await mountWithPlugins(Harness, { attachTo: document.body });
  mountedWrappers.push(wrapper);
  return wrapper;
}

function dialog(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>('[role="dialog"]');
}

function pressEscape(): void {
  // Quasar's escape-key helper works on window keyup and the legacy keyCode.
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true })
  );
  window.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Escape", keyCode: 27, bubbles: true })
  );
}

async function openDialog(
  wrapper: Awaited<ReturnType<typeof mountHarness>>
): Promise<void> {
  const opener = wrapper.get("#opener");
  (opener.element as HTMLElement).focus();
  await opener.trigger("click");
  await flush();
}

afterEach(() => {
  for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount();
  document.body.innerHTML = "";
});

describe("BkDialog", () => {
  it("renders a modal dialog named by the caller only while open", async () => {
    const wrapper = await mountHarness();

    expect(dialog()).toBeNull();

    await openDialog(wrapper);

    const element = dialog();
    expect(element).not.toBeNull();
    // The default backdrop is what makes QDialog announce aria-modal="true";
    // seamless mode would drop both the backdrop and the modal semantics.
    expect(element!.getAttribute("aria-modal")).toBe("true");
    expect(element!.getAttribute("aria-labelledby")).toBe("settings-title");
    expect(document.getElementById("settings-title")?.textContent).toBe(
      "Settings"
    );
  });

  it("moves focus to the data-autofocus target on open", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    expect(document.activeElement?.id).toBe("first-action");
  });

  it("recaptures focus that tries to leave the modal", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    // QDialog listens for focus escaping the portal and returns it to the
    // first tabbable control. Focusing the page opener is the same handoff a
    // Tab press produces once it runs off the last control.
    (wrapper.get("#opener").element as HTMLElement).focus();
    await flush();

    expect(document.activeElement?.id).toBe("first-action");
  });

  it("returns focus to the opener on close", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    pressEscape();
    await flush();

    expect(dialog()).toBeNull();
    expect(document.activeElement?.id).toBe("opener");
  });

  it("emits dismiss when Escape closes the dialog", async () => {
    const wrapper = await mountHarness();
    await openDialog(wrapper);

    pressEscape();
    await flush();

    expect(wrapper.get("#dismiss-count").text()).toBe("1");
    expect(dialog()).toBeNull();
  });
});
