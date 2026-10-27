import { describe, expect, it } from "vitest";

import ContentUpdateBanner from "../ContentUpdateBanner.vue";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * T-042 S9 — the non-blocking update affordance.
 *
 * T-049 Phase 2 (lane C3): the action is a BkButton on the `bk/` seam.
 * These assertions pin what the native button used to guarantee: a visible
 * text name (WCAG 2.5.3), a non-submit type, the `focus-ring` hook, and the
 * disabled/busy contract while an update is being applied.
 */
describe("ContentUpdateBanner", () => {
  it("renders the action as an outline BkButton with its visible text as name", async () => {
    const wrapper = await mountWithPlugins(ContentUpdateBanner, {
      props: { visible: true }
    });

    expect(wrapper.get("[role='status']").text()).toContain(
      "An update is available."
    );

    const action = wrapper.get<HTMLButtonElement>("button");
    expect(action.text()).toBe("Show update");
    expect(action.attributes("type")).toBe("button");
    expect(action.classes()).toContain("q-btn--outline");
    expect(action.classes()).toContain("content-update__button");
    expect(action.classes()).toContain("focus-ring");
    expect(action.attributes("disabled")).toBeUndefined();
  });

  it("disables and relabels the action while the update is applying", async () => {
    const wrapper = await mountWithPlugins(ContentUpdateBanner, {
      props: { visible: true, applying: true }
    });

    const action = wrapper.get("button");
    expect(action.text()).toBe("Loading the update…");
    expect(action.attributes("disabled")).toBeDefined();
  });

  it("emits show only when the action is actionable", async () => {
    const wrapper = await mountWithPlugins(ContentUpdateBanner, {
      props: { visible: true }
    });

    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("show")).toHaveLength(1);

    const busy = await mountWithPlugins(ContentUpdateBanner, {
      props: { visible: true, applying: true }
    });
    await busy.get("button").trigger("click");
    expect(busy.emitted("show")).toBeUndefined();
  });

  it("renders nothing when the banner is not visible", async () => {
    const wrapper = await mountWithPlugins(ContentUpdateBanner, {
      props: { visible: false }
    });

    expect(wrapper.find("[role='status']").exists()).toBe(false);
  });
});
