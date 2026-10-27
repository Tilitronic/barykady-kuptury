import { describe, expect, it } from "vitest";
import { defineComponent, ref } from "vue";

import { mountWithPlugins } from "@/test-utils/mount";

import BkDrawer from "../BkDrawer.vue";
import BkFooter from "../BkFooter.vue";
import BkHeader from "../BkHeader.vue";
import BkLayout from "../BkLayout.vue";
import BkPage from "../BkPage.vue";
import BkPageContainer from "../BkPageContainer.vue";

/**
 * T-049 Phase 5 — the shell wrappers.
 *
 * WHY these assertions are structural: the whole point of the shell seam is
 * that Quasar owns the landmark and layout contract while the application
 * keeps exactly one banner, one contentinfo and one main. A visual regression
 * would not catch a duplicated landmark, so each guarantee is proven against
 * the rendered DOM and the Quasar props that produce it.
 */

const ShellHarness = defineComponent({
  components: { BkLayout, BkHeader, BkPageContainer, BkPage, BkFooter },
  template: `
    <BkLayout>
      <BkHeader data-testid="header"><p>header content</p></BkHeader>
      <BkPageContainer>
        <BkPage id="main" tabindex="-1"><p>page content</p></BkPage>
      </BkPageContainer>
      <BkFooter data-testid="footer"><p>footer content</p></BkFooter>
    </BkLayout>
  `
});

const DrawerHarness = defineComponent({
  components: { BkLayout, BkDrawer },
  setup() {
    return { open: ref(true) };
  },
  template: `
    <BkLayout>
      <BkDrawer
        id="app-panel"
        v-model="open"
        label="Full menu"
        data-testid="drawer"
      >
        <a href="#one">One</a>
      </BkDrawer>
    </BkLayout>
  `
});

describe("BkLayout", () => {
  it("renders QLayout and defaults to the fixed-header, in-flow-footer view", async () => {
    const wrapper = await mountWithPlugins(ShellHarness);

    expect(wrapper.find(".q-layout").exists()).toBe(true);
    expect(wrapper.findComponent({ name: "QLayout" }).props("view")).toBe(
      "HHH lpr fff"
    );
  });

  it("lets a call-site override the view (the admin shell keeps its in-flow bar)", async () => {
    const OverriddenHarness = defineComponent({
      components: { BkLayout },
      template: `<BkLayout view="hhh lpr fff"><div>body</div></BkLayout>`
    });

    const wrapper = await mountWithPlugins(OverriddenHarness);
    expect(wrapper.findComponent({ name: "QLayout" }).props("view")).toBe(
      "hhh lpr fff"
    );
  });
});

describe("shell landmarks", () => {
  it("renders exactly one banner, one contentinfo and one main", async () => {
    const wrapper = await mountWithPlugins(ShellHarness);

    const headers = wrapper.findAll("header");
    expect(headers).toHaveLength(1);
    expect(headers[0]?.classes()).toContain("q-header");
    expect(wrapper.get("[data-testid='header']").text()).toContain(
      "header content"
    );

    const footers = wrapper.findAll("footer");
    expect(footers).toHaveLength(1);
    expect(footers[0]?.classes()).toContain("q-footer");
    expect(wrapper.get("[data-testid='footer']").text()).toContain(
      "footer content"
    );

    const mains = wrapper.findAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]?.attributes("id")).toBe("main");
    expect(mains[0]?.attributes("tabindex")).toBe("-1");
  });

  it("BkPage keeps Quasar's page container wiring and forwards the skip target", async () => {
    const wrapper = await mountWithPlugins(ShellHarness);

    expect(wrapper.find(".q-page-container").exists()).toBe(true);
    expect(wrapper.get("main").classes()).toContain("q-page");
    expect(wrapper.get("main").text()).toContain("page content");
  });

  it("BkPage overrides Quasar's vh minimum height with a dynamic-viewport styleFn", async () => {
    const wrapper = await mountWithPlugins(ShellHarness);

    const style = wrapper.get("main").attributes("style") ?? "";
    expect(style).toContain("min-height: 100dvh");
    expect(style).not.toContain("100vh");
    expect(
      wrapper.findComponent({ name: "QPage" }).props("styleFn")
    ).toBeTypeOf("function");
  });

  it("BkPage accepts a call-site styleFn override", async () => {
    const CustomHeightHarness = defineComponent({
      components: { BkLayout, BkPageContainer, BkPage },
      template: `
        <BkLayout>
          <BkPageContainer>
            <BkPage id="main" :style-fn="() => ({ minHeight: '42rem' })">
              body
            </BkPage>
          </BkPageContainer>
        </BkLayout>
      `
    });

    const wrapper = await mountWithPlugins(CustomHeightHarness);
    expect(wrapper.get("main").attributes("style") ?? "").toContain(
      "min-height: 42rem"
    );
  });
});

describe("BkDrawer", () => {
  it("renders the aside landmark with the required name and app breakpoint", async () => {
    const wrapper = await mountWithPlugins(DrawerHarness);

    const aside = wrapper.get("aside");
    expect(aside.attributes("aria-label")).toBe("Full menu");
    expect(aside.classes()).toContain("q-drawer");
    expect(aside.classes()).toContain("q-drawer--right");
    expect(aside.classes()).toContain("q-drawer--bordered");

    const drawer = wrapper.findComponent({ name: "QDrawer" });
    expect(drawer.props("breakpoint")).toBe(1279);
    expect(drawer.props("side")).toBe("right");
    expect(drawer.props("bordered")).toBe(true);
  });

  it("keeps the caller's id on the real content target, not the landmark", async () => {
    const wrapper = await mountWithPlugins(DrawerHarness);

    const content = wrapper.get("#app-panel");
    expect(content.text()).toContain("One");
    expect(content.element.tagName).toBe("DIV");
    expect(wrapper.get("aside").attributes("id")).toBeUndefined();
  });
});
