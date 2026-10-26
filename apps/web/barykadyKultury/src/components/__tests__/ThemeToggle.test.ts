import { nextTick } from "vue";
import type { VueWrapper } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";

import ThemeToggle from "@/components/ThemeToggle.vue";
import { THEME_STORAGE_KEY } from "@/features/theme/theme";
import { themeController } from "@/features/theme/themeRuntime";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * Component contract for the theme control (docs/PRODUCT_REQUIREMENTS.md §3,
 * docs/DESIGN_SYSTEM.md §5/§6).
 *
 * The control is a labelled ON/OFF switch (user decision, brand-fixes
 * series), now rendered through BkToggle/QToggle. The seam owns the
 * `role="switch"` surface and the brand colour; Quasar owns the keyboard
 * contract. The tests assert:
 *  - one switch control, named by the visible localized label (WCAG 2.5.3);
 *  - `aria-checked` mirrors the RESOLVED theme (system-following included);
 *  - activation pins the override through the real controller and persists
 *    to `localStorage[THEME_STORAGE_KEY]`;
 *  - the label text in all three locales.
 *
 * The controller is the app-wide singleton so the test exercises the real
 * persistence path rather than a stand-in.
 */
type Locale = "en" | "pl" | "uk";

/**
 * Visible label == accessible name, per catalogue. These are also the
 * strings the E2E specs target with getByRole("switch", { name }).
 */
const SWITCH_NAMES: Record<Locale, string> = {
  en: "Dark mode",
  pl: "Tryb ciemny",
  uk: "Темний режим"
};

async function mountToggle(locale: Locale = "en") {
  return mountWithPlugins(ThemeToggle, { locale });
}

function switchControl(wrapper: VueWrapper) {
  return wrapper.get('[role="switch"]');
}

describe("ThemeToggle — labelled dark-mode switch", () => {
  beforeEach(() => {
    localStorage.clear();
    // Reset the shared controller to "follow the system" between tests.
    themeController.setOverride(null);
  });

  it("is a single switch named by its visible label", async () => {
    const wrapper = await mountToggle();
    const control = switchControl(wrapper);

    expect(control.attributes("role")).toBe("switch");
    expect(["true", "false"]).toContain(control.attributes("aria-checked"));

    // The visible label is the name source; Quasar mirrors that same text
    // into aria-label, so the two can never drift (WCAG 2.5.3).
    expect(control.get(".q-toggle__label").text().trim()).toBe(SWITCH_NAMES.en);
    expect(control.attributes("aria-label")).toBe(SWITCH_NAMES.en);

    // Radiogroup/fieldset remnants are gone.
    expect(wrapper.find("fieldset").exists()).toBe(false);
    expect(wrapper.find("legend").exists()).toBe(false);
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(0);
  });

  it("mirrors the RESOLVED theme, not just the stored override", async () => {
    themeController.setOverride("dark");
    const wrapper = await mountToggle();
    expect(switchControl(wrapper).attributes("aria-checked")).toBe("true");

    themeController.setOverride("light");
    await nextTick();
    expect(switchControl(wrapper).attributes("aria-checked")).toBe("false");
  });

  it("activating the switch pins the opposite override and persists it", async () => {
    themeController.setOverride("light");
    const wrapper = await mountToggle();

    await switchControl(wrapper).trigger("click");
    await nextTick();

    expect(themeController.theme.value).toBe("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(switchControl(wrapper).attributes("aria-checked")).toBe("true");

    await switchControl(wrapper).trigger("click");
    await nextTick();

    expect(themeController.theme.value).toBe("light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(switchControl(wrapper).attributes("aria-checked")).toBe("false");
  });

  it("labels the switch in every supported locale", async () => {
    for (const locale of ["en", "pl", "uk"] as const) {
      const wrapper = await mountToggle(locale);
      expect(switchControl(wrapper).get(".q-toggle__label").text().trim()).toBe(
        SWITCH_NAMES[locale]
      );
      expect(switchControl(wrapper).attributes("aria-label")).toBe(
        SWITCH_NAMES[locale]
      );
    }
  });
});
