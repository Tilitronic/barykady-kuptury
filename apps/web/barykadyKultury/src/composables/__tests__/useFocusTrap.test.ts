import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";

import { useFocusTrap } from "../useFocusTrap";

/**
 * T-049 Phase 5 follow-up — focus trap contract.
 *
 * WHY the tests dispatch Tab instead of relying on the browser: the composable
 * owns only the boundary decision. A synthetic keydown on the active element
 * proves the wrap (and the preventDefault that stops the browser's native
 * move), without depending on happy-dom implementing sequential focus
 * navigation.
 */

const TrapHarness = defineComponent({
  setup() {
    const panel = ref<HTMLElement | null>(null);
    const active = ref(false);

    useFocusTrap(panel, active);

    return {
      panel,
      setActive(value: boolean) {
        active.value = value;
      }
    };
  },
  template: `
    <div>
      <button id="outside">Outside</button>
      <div id="panel" ref="panel" tabindex="-1">
        <a id="first" href="#first">First</a>
        <button id="middle">Middle</button>
        <button id="last">Last</button>
      </div>
    </div>
  `
});

let mountedWrapper: ReturnType<typeof mount> | null = null;

async function mountTrap() {
  const wrapper = mount(TrapHarness, { attachTo: document.body });
  mountedWrapper = wrapper;
  await flushPromises();
  return wrapper;
}

async function activate(
  wrapper: Awaited<ReturnType<typeof mountTrap>>
): Promise<void> {
  wrapper.vm.setActive(true);
  await flushPromises();
}

function pressTab(shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey,
    bubbles: true,
    cancelable: true
  });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

function focusedId(): string {
  return document.activeElement?.id ?? "";
}

afterEach(() => {
  // Unmount so the document-level listener is removed; otherwise a previous
  // test's trap would intercept Tab in the next one.
  mountedWrapper?.unmount();
  mountedWrapper = null;
  document.body.innerHTML = "";
});

describe("useFocusTrap", () => {
  it("moves focus to the first control when the trap activates", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    expect(focusedId()).toBe("first");
  });

  it("wraps Tab from the last control back to the first", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    document.getElementById("last")!.focus();
    const event = pressTab();

    expect(event.defaultPrevented).toBe(true);
    expect(focusedId()).toBe("first");
  });

  it("wraps Shift+Tab from the first control back to the last", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    document.getElementById("first")!.focus();
    const event = pressTab(true);

    expect(event.defaultPrevented).toBe(true);
    expect(focusedId()).toBe("last");
  });

  it("leaves Tab in the middle of the set to native focus navigation", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    document.getElementById("middle")!.focus();
    const event = pressTab();

    expect(event.defaultPrevented).toBe(false);
    expect(focusedId()).toBe("middle");
  });

  it("pulls focus back from outside the container (page behind the backdrop)", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    document.getElementById("outside")!.focus();
    const forward = pressTab();
    expect(forward.defaultPrevented).toBe(true);
    expect(focusedId()).toBe("first");

    document.getElementById("outside")!.focus();
    const backward = pressTab(true);
    expect(backward.defaultPrevented).toBe(true);
    expect(focusedId()).toBe("last");
  });

  it("recomputes the focusable set at keydown time (new control becomes the new last)", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    const appended = document.createElement("button");
    appended.id = "appended";
    appended.textContent = "Appended";
    document.getElementById("panel")!.appendChild(appended);

    appended.focus();
    const event = pressTab();

    expect(event.defaultPrevented).toBe(true);
    expect(focusedId()).toBe("first");
  });

  it("ignores controls hidden by a collapsed ancestor (v-show disclosure)", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    const collapsedGroup = document.createElement("div");
    collapsedGroup.style.display = "none";
    const hiddenButton = document.createElement("button");
    hiddenButton.id = "hidden-control";
    hiddenButton.textContent = "Hidden locale";
    collapsedGroup.appendChild(hiddenButton);
    document.getElementById("panel")!.appendChild(collapsedGroup);

    document.getElementById("last")!.focus();
    const event = pressTab();

    expect(event.defaultPrevented).toBe(true);
    expect(focusedId()).toBe("first");
  });

  it("does nothing while inactive, so desktop focus order stays native", async () => {
    await mountTrap();

    document.getElementById("last")!.focus();
    const event = pressTab();

    expect(event.defaultPrevented).toBe(false);
    expect(focusedId()).toBe("last");
  });

  it("leaves an external modal dialog (site search) to its own trap", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);

    const modal = document.createElement("div");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    const modalControl = document.createElement("button");
    modalControl.id = "modal-control";
    modalControl.textContent = "Search";
    modal.appendChild(modalControl);
    document.body.appendChild(modal);

    modalControl.focus();
    const event = pressTab();

    expect(event.defaultPrevented).toBe(false);
    expect(focusedId()).toBe("modal-control");
  });

  it("removes the document listener on unmount", async () => {
    const wrapper = await mountTrap();
    await activate(wrapper);
    wrapper.unmount();
    mountedWrapper = null;

    const outside = document.createElement("button");
    outside.id = "outside-after-unmount";
    outside.textContent = "After unmount";
    document.body.appendChild(outside);
    outside.focus();
    const event = pressTab();

    expect(event.defaultPrevented).toBe(false);
    expect(focusedId()).toBe("outside-after-unmount");
  });
});
