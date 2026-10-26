import { describe, expect, it } from "vitest";

import { PROJECT_COMPLETENESS_LABELS } from "@/features/admin/projects/completeness";
import type { LocaleCompleteness } from "@/features/admin/shared/completeness";
import { SUPPORTED_LOCALES, type Locale } from "@/features/i18n/locales";
import { mountWithPlugins } from "@/test-utils/mount";

import AdminLocaleTabs from "../AdminLocaleTabs.vue";

/**
 * T-028/T-049 — the per-locale tab strip now delegates its interaction
 * contract to BkTabs. These assertions pin what the editor pages and their
 * tests still depend on after the migration: the caller-owned id pair, the
 * separate `data-testid` prefix, the compound label (TranslationStatus inside
 * the tab, not flattened into a label prop) and arrow-key selection.
 */

const ENTRIES: Record<Locale, LocaleCompleteness> = {
  en: {
    locale: "en",
    complete: true,
    hasContent: true,
    missing: []
  },
  pl: {
    locale: "pl",
    complete: false,
    hasContent: false,
    missing: ["title"]
  },
  uk: {
    locale: "uk",
    complete: false,
    hasContent: true,
    missing: ["body"]
  }
};

const TAB_LABELS: Record<Locale, string> = {
  en: "English",
  pl: "Polski",
  uk: "Українська"
};

async function mountLocaleTabs(active: Locale = "en") {
  return mountWithPlugins(AdminLocaleTabs, {
    props: {
      locales: SUPPORTED_LOCALES,
      active,
      label: "Translations",
      tabLabels: TAB_LABELS,
      entries: ENTRIES,
      labels: PROJECT_COMPLETENESS_LABELS,
      idPrefix: "project",
      testIdPrefix: "project"
    }
  });
}

describe("AdminLocaleTabs", () => {
  it("keeps the caller-owned ids and the test-id prefix", async () => {
    const wrapper = await mountLocaleTabs("en");

    expect(wrapper.get('[role="tablist"]').attributes("aria-label")).toBe(
      "Translations"
    );

    const polish = wrapper.get('[data-testid="project-tab-pl"]');
    expect(polish.attributes("id")).toBe("project-tab-pl");
    expect(polish.attributes("aria-controls")).toBe("project-panel-pl");
    expect(polish.attributes("tabindex")).toBe("-1");
    expect(polish.attributes("aria-selected")).toBe("false");
  });

  it("renders TranslationStatus inside the tab label (compound content)", async () => {
    const wrapper = await mountLocaleTabs("en");

    const english = wrapper.get('[data-testid="project-tab-en"]');
    expect(english.text()).toContain("English");
    // The shared verdict is a child, so its text is part of the tab's
    // accessible name rather than a separate, disconnected element.
    expect(english.find(".translation-status").exists()).toBe(true);
    expect(english.text()).toContain("Complete");
  });

  it("moves selection with the arrow keys and ignores unrelated keys", async () => {
    const wrapper = await mountLocaleTabs("pl");
    const polish = wrapper.get('[data-testid="project-tab-pl"]');

    await polish.trigger("keydown", { key: "ArrowRight" });
    expect(wrapper.emitted("update:active")?.at(-1)).toEqual(["uk"]);

    await polish.trigger("keydown", { key: "Home" });
    expect(wrapper.emitted("update:active")?.at(-1)).toEqual(["en"]);

    await polish.trigger("keydown", { key: "Tab" });
    expect(wrapper.emitted("update:active")).toHaveLength(2);
  });
});
