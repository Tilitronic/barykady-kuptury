import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { Quasar } from "quasar";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import { createTestI18n } from "@/test-utils/mount";

import PublicLayout from "../PublicLayout.vue";

/**
 * T-049 Phase 5 — public shell landmark contract.
 *
 * The pre-migration layout owned `<header>`, `<main>` and `<footer>` itself.
 * After the Seam migration those landmarks are BkHeader, BkPage and BkFooter
 * (Quasar's QHeader/QPage/QFooter). This test proves the content components
 * are content-only: exactly one of each landmark exists and the skip link is
 * still the first focusable element with a working `#main` target.
 */

async function mountLayout() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:locale(.*)?", component: { template: "<div />" } }]
  });
  await router.push("/en");
  await router.isReady();

  const wrapper = mount(PublicLayout, {
    global: {
      plugins: [createPinia(), createTestI18n("en"), router, Quasar],
      stubs: { RouterView: true }
    },
    attachTo: document.body
  });
  await flushPromises();
  return wrapper;
}

afterEach(() => {
  // The skip handler resolves #main by id, so a leaked previous mount would
  // steal focus from the current one. Clear the document between tests.
  document.body.innerHTML = "";
});

describe("PublicLayout landmarks", () => {
  it("renders exactly one header, one footer and one main", async () => {
    const wrapper = await mountLayout();

    expect(wrapper.findAll("header")).toHaveLength(1);
    expect(wrapper.findAll("footer")).toHaveLength(1);
    expect(wrapper.findAll("main")).toHaveLength(1);
  });

  it("places the header and footer content inside their landmarks", async () => {
    const wrapper = await mountLayout();

    // AppHeader/AppFooter are content-only roots now; nesting their old
    // <header>/<footer> elements would have duplicated the landmarks.
    expect(wrapper.find("header .app-header").exists()).toBe(true);
    expect(wrapper.find("header header").exists()).toBe(false);
    expect(wrapper.find("footer .app-footer").exists()).toBe(true);
    expect(wrapper.find("footer footer").exists()).toBe(false);
  });

  it("keeps the skip link first and points it at the single main", async () => {
    const wrapper = await mountLayout();

    const focusables = wrapper
      .findAll("a[href], button, input, [tabindex]:not([tabindex='-1'])")
      .map(node => node.attributes("class") ?? "");
    expect(focusables[0]).toContain("public-layout__skip-link");

    const main = wrapper.get("main");
    expect(main.attributes("id")).toBe("main");
    expect(main.attributes("tabindex")).toBe("-1");

    const skip = wrapper.get(".public-layout__skip-link");
    expect(skip.attributes("href")).toBe("#main");
    await skip.trigger("click");
    expect(document.activeElement).toBe(main.element);
  });

  it("uses the fixed-header layout view", async () => {
    const wrapper = await mountLayout();
    expect(wrapper.findComponent({ name: "QLayout" }).props("view")).toBe(
      "HHH lpr fff"
    );
  });
});
