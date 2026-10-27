import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent } from "vue";
import { createPinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import BkLayout from "@/components/bk/BkLayout.vue";
import AppHeader from "@/components/navigation/AppHeader.vue";
import { focusableElementsIn } from "@/composables/useFocusTrap";
import { routes } from "@/router/routes";
import { createTestI18n } from "@/test-utils/mount";
import { Quasar } from "quasar";

/**
 * T-049 Phase 5: AppHeader is content inside BkHeader, so its drawer (QDrawer)
 * needs the QLayout context the real shell provides. Mount the real seam
 * rather than a bare component, or the drawer branch cannot render.
 */
const HeaderHost = defineComponent({
  components: { BkLayout, AppHeader },
  template: `<BkLayout><AppHeader /></BkLayout>`
});

/**
 * Phone-band header (< 600 px, owner-approved lane): the header collapses to
 * a slim strip — brand + ONE search trigger + the hamburger fallback — the
 * section links live in the bottom bar, and the drawer landmark is renamed
 * to "Full menu" so the bottom bar keeps the only "Main navigation" name.
 * jsdom cannot media-query CSS, so the band is driven through matchMedia.
 */

function stubPhoneBand(matches: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      media: query,
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn()
    }))
  });
}

async function mountHeader() {
  const router = createRouter({ history: createMemoryHistory(), routes });
  await router.push("/en");
  await router.isReady();

  const wrapper = mount(HeaderHost, {
    global: {
      // Quasar is installed app-wide; AppHeader renders the seam theme switch (QToggle).
      plugins: [Quasar, createPinia(), createTestI18n("en"), router],
      stubs: { QTooltip: true }
    },
    attachTo: document.body
  });
  await flushPromises();
  return wrapper;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("AppHeader — phone band", () => {
  it("keeps exactly one search trigger in the action strip and renames the drawer nav", async () => {
    stubPhoneBand(true);
    const wrapper = await mountHeader();

    const triggers = wrapper.findAll("[data-testid='site-search-trigger']");
    expect(triggers).toHaveLength(1);
    // The trigger sits in the header action cell, not in the drawer panel.
    expect(
      wrapper
        .get(".app-header__actions")
        .find("[data-testid='site-search-trigger']")
        .exists()
    ).toBe(true);
    expect(
      wrapper
        .get("#app-panel .app-header__controls")
        .find("[data-testid='site-search-trigger']")
        .exists()
    ).toBe(false);

    expect(wrapper.get("#app-nav").attributes("aria-label")).toBe("Full menu");
    // The bottom bar renders the main navigation landmark once.
    const navs = wrapper
      .findAll("nav")
      .filter(nav => nav.attributes("aria-label") === "Main navigation");
    expect(navs).toHaveLength(1);
    expect(navs[0]!.attributes("data-testid")).toBe("bottom-nav");
  });

  it("moves the only search trigger into the drawer while it is open", async () => {
    stubPhoneBand(true);
    const wrapper = await mountHeader();
    const menuTrigger = wrapper.get("[data-testid='menu-trigger']");

    await menuTrigger.trigger("click");
    await flushPromises();

    // Open: the drawer owns the single trigger; the strip instance is gone.
    expect(wrapper.findAll("[data-testid='site-search-trigger']")).toHaveLength(
      1
    );
    expect(
      wrapper
        .get("#app-panel .app-header__controls")
        .find("[data-testid='site-search-trigger']")
        .exists()
    ).toBe(true);
    expect(
      wrapper
        .find(".app-header__actions [data-testid='site-search-trigger']")
        .exists()
    ).toBe(false);

    // Closed: the strip is restored and the drawer instance is unmounted.
    await menuTrigger.trigger("click");
    await flushPromises();

    expect(wrapper.findAll("[data-testid='site-search-trigger']")).toHaveLength(
      1
    );
    expect(
      wrapper
        .get(".app-header__actions")
        .find("[data-testid='site-search-trigger']")
        .exists()
    ).toBe(true);
    expect(
      wrapper
        .find(
          "#app-panel .app-header__controls [data-testid='site-search-trigger']"
        )
        .exists()
    ).toBe(false);
  });

  it("traps Tab inside the open drawer and still returns focus to the burger", async () => {
    stubPhoneBand(true);
    const wrapper = await mountHeader();

    const trigger = wrapper.get("[data-testid='menu-trigger']");
    await trigger.trigger("click");
    await flushPromises();

    // Opening a modal drawer moves focus into the surface…
    const panel = wrapper.get("#app-panel").element as HTMLElement;
    const focusable = focusableElementsIn(panel);
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    expect(document.activeElement).toBe(first);

    // …Tab wraps at the last control, Shift+Tab at the first.
    last.focus();
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true
      })
    );
    expect(document.activeElement).toBe(first);

    first.focus();
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        shiftKey: true,
        bubbles: true,
        cancelable: true
      })
    );
    expect(document.activeElement).toBe(last);

    // Closing still hands focus back to the trigger (unchanged contract).
    panel.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true
      })
    );
    await flushPromises();
    expect(trigger.attributes("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger.element);
  });

  it("tablet/desktop keep the search in the controls cluster and one 'Main navigation' drawer", async () => {
    stubPhoneBand(false);
    const wrapper = await mountHeader();

    expect(
      wrapper
        .get(".app-header__controls")
        .find("[data-testid='site-search-trigger']")
        .exists()
    ).toBe(true);
    expect(wrapper.findAll("[data-testid='site-search-trigger']")).toHaveLength(
      1
    );
    expect(wrapper.get("#app-nav").attributes("aria-label")).toBe(
      "Main navigation"
    );
    expect(wrapper.find("[data-testid='bottom-nav']").exists()).toBe(true); // present but CSS-hidden — display swap is E2E-verified
  });
});
