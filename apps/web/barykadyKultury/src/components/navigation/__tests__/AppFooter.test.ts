import { describe, expect, it } from "vitest";

import AppFooter from "@/components/navigation/AppFooter.vue";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * Footer admin entry point.
 *
 * The link is a staff utility in the baseline row, not a public CTA: it keeps
 * native link semantics (`<a>`, visible text = accessible name) and points at
 * the admin subtree root so the router guard — not the footer — owns the
 * anonymous redirect to sign-in.
 */
async function mountFooter(locale: "en" | "pl" | "uk" = "en") {
  return mountWithPlugins(AppFooter, {
    locale,
    initialRoute: `/${locale}`
  });
}

describe("AppFooter admin entry", () => {
  it("links to the admin subtree root for the current locale", async () => {
    const wrapper = await mountFooter("en");

    const link = wrapper.get(".app-footer__legal .app-footer__admin-link");
    expect(link.attributes("href")).toBe("/en/admin");
  });

  it.each([
    ["en", "Admin sign-in"],
    ["pl", "Logowanie administratora"],
    ["uk", "Вхід для адміністратора"]
  ] as const)("uses the localized visible name in %s", async (locale, name) => {
    const wrapper = await mountFooter(locale);

    const link = wrapper.get(".app-footer__admin-link");
    expect(link.text()).toBe(name);
    // WCAG 2.5.3: the accessible name must not diverge from visible text.
    expect(link.attributes("aria-label")).toBeUndefined();
  });

  it("stays a native link with the shared focus ring", async () => {
    const wrapper = await mountFooter();

    const link = wrapper.get(".app-footer__admin-link");
    expect(link.element.tagName).toBe("A");
    expect(link.classes()).toContain("focus-ring");
    expect(link.attributes("role")).toBeUndefined();
  });
});
