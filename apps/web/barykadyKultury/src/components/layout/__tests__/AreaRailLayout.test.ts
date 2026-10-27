import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";

import AreaRailLayout from "../AreaRailLayout.vue";

/**
 * Structural contract of the shared area rail. The visual breakpoints are
 * proven by `e2e/about-rail.spec.ts` (and the projects rail spec); this unit
 * test locks the slot contract and the DOM order that the grid and the
 * accessibility tree depend on.
 */

function mountLayout(columnClass?: string) {
  return mount(AreaRailLayout, {
    ...(columnClass === undefined ? {} : { props: { columnClass } }),
    slots: {
      toc: '<nav class="stub-toc">TOC</nav>',
      default: '<h1 class="stub-content">Content</h1>'
    }
  });
}

describe("AreaRailLayout", () => {
  it("renders rail, content column and mirror in that DOM order", () => {
    const wrapper = mountLayout();
    const bleed = wrapper.get(".area-rail__bleed");
    const children = Array.from(bleed.element.children).map(
      element => element.className
    );

    // Grid auto-placement + screen-reader order both follow this sequence:
    // TOC → content → decorative mirror.
    expect(children[0]).toContain("area-rail__rail");
    expect(children[1]).toContain("area-rail__column");
    expect(children[2]).toContain("area-rail__mirror");

    expect(bleed.get(".area-rail__rail .stub-toc").text()).toBe("TOC");
    expect(bleed.get(".area-rail__column .stub-content").text()).toBe(
      "Content"
    );
  });

  it("keeps the mirror out of the accessibility tree", () => {
    const wrapper = mountLayout();

    expect(wrapper.get(".area-rail__mirror").attributes("aria-hidden")).toBe(
      "true"
    );
  });

  it("adds a page-owned column class without replacing the layout class", () => {
    const wrapper = mountLayout("about-page__column");
    const column = wrapper.get(".area-rail__column");

    // The page class is an address for existing selectors/E2E; the layout
    // class remains the geometry contract.
    expect(column.classes()).toContain("area-rail__column");
    expect(column.classes()).toContain("about-page__column");
  });
});
