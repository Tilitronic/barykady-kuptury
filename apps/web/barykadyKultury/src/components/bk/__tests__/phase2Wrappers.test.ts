import { describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref } from "vue";

import { mountWithPlugins } from "@/test-utils/mount";

import BkBtnGroup from "../BkBtnGroup.vue";
import BkButton from "../BkButton.vue";
import BkOptionGroup from "../BkOptionGroup.vue";
import BkTab from "../BkTab.vue";
import BkTabPanel from "../BkTabPanel.vue";
import BkTabPanels from "../BkTabPanels.vue";
import BkTabs from "../BkTabs.vue";
import BkToggle from "../BkToggle.vue";

/**
 * T-049 Phase 2 controls — the bk/ seam for tabs, toggles, option groups and
 * button groups.
 *
 * WHY these tests are DOM/ARIA-first: the whole reason these wrappers exist is
 * that the hand-rolled controls they replace carried the interaction contract
 * themselves. The brand defaults (props) are asserted separately from the
 * accessible structure, so a future Quasar upgrade cannot silently drop the
 * switch role, the tablist/panel wiring, the roving tabindex or the group
 * naming while the visual output still looks right.
 *
 * The wrappers must render Quasar's own structure. Tests therefore assert
 * roles, aria state and Quasar component props — never authored utility
 * classes (stylingPolicy.test.ts enforces that boundary).
 */

const TabsHarness = defineComponent({
  components: { BkTabs, BkTab, BkTabPanels, BkTabPanel },
  setup() {
    return { active: ref<string | number>("overview") };
  },
  template: `
    <div>
      <BkTabs v-model="active" aria-label="Reader sections">
        <BkTab name="overview" label="Overview" />
        <BkTab name="details" label="Details" />
        <BkTab name="notes" label="Notes" />
      </BkTabs>
      <BkTabPanels v-model="active">
        <BkTabPanel name="overview"><p>overview body</p></BkTabPanel>
        <BkTabPanel name="details"><p>details body</p></BkTabPanel>
        <BkTabPanel name="notes"><p>notes body</p></BkTabPanel>
      </BkTabPanels>
    </div>
  `
});

const VerticalTabsHarness = defineComponent({
  components: { BkTabs, BkTab },
  setup() {
    return { active: ref<string | number>("top") };
  },
  template: `
    <BkTabs v-model="active" vertical aria-label="Sections">
      <BkTab name="top" label="Top" />
      <BkTab name="bottom" label="Bottom" />
    </BkTabs>
  `
});

const CustomIdsHarness = defineComponent({
  components: { BkTabs, BkTab, BkTabPanels, BkTabPanel },
  setup() {
    return { active: ref<string | number>("one") };
  },
  template: `
    <div>
      <BkTabs v-model="active" aria-label="Custom ids">
        <BkTab name="one" label="One" aria-controls="custom-panel" />
      </BkTabs>
      <BkTabPanels v-model="active">
        <BkTabPanel name="one" id="custom-panel"><p>body</p></BkTabPanel>
      </BkTabPanels>
    </div>
  `
});

const LanguageHarness = defineComponent({
  components: { BkOptionGroup },
  setup() {
    return {
      selected: ref("en"),
      options: [
        { value: "en", label: "English", lang: "en" },
        { value: "pl", label: "Polski", lang: "pl" },
        { value: "uk", label: "Українська", lang: "uk" }
      ]
    };
  },
  template: `
    <BkOptionGroup
      v-model="selected"
      :options="options"
      aria-label="Reader language"
    >
      <template #label="option">
        <span :lang="option.lang">{{ option.label }}</span>
      </template>
    </BkOptionGroup>
  `
});

const ButtonGroupHarness = defineComponent({
  components: { BkBtnGroup, BkButton },
  template: `
    <BkBtnGroup role="group" aria-label="Reader zoom">
      <BkButton label="Zoom out" />
      <BkButton label="Zoom in" />
    </BkBtnGroup>
  `
});

describe("BkToggle", () => {
  it("renders a switch named by its visible label and forwards the model", async () => {
    const updates: unknown[] = [];
    const wrapper = await mountWithPlugins(BkToggle, {
      props: {
        modelValue: false,
        "onUpdate:modelValue": (value: unknown) => updates.push(value)
      },
      slots: { default: "Dark mode" }
    });

    const toggle = wrapper.get('[role="switch"]');
    expect(toggle.attributes("aria-checked")).toBe("false");
    expect(toggle.text()).toContain("Dark mode");
    // No aria-label is invented: the accessible name comes from the visible
    // text, which is what WCAG 2.5.3 label-in-name requires.
    expect(toggle.attributes("aria-label")).toBeUndefined();

    // Brand default lives on the Quasar component, not on authored markup.
    expect(wrapper.findComponent({ name: "QToggle" }).props("color")).toBe(
      "primary"
    );

    await toggle.trigger("click");
    expect(updates).toEqual([true]);

    await wrapper.setProps({ modelValue: true });
    expect(toggle.attributes("aria-checked")).toBe("true");
  });
});

describe("BkTabs / BkTab / BkTabPanels / BkTabPanel", () => {
  it("renders a labelled tablist with one tab stop and wired panels", async () => {
    const wrapper = await mountWithPlugins(TabsHarness);

    const tablist = wrapper.get('[role="tablist"]');
    expect(tablist.attributes("aria-label")).toBe("Reader sections");
    expect(tablist.attributes("aria-orientation")).toBe("horizontal");

    const tabs = wrapper.findAll('[role="tab"]');
    expect(tabs).toHaveLength(3);
    expect(tabs.map(tab => tab.attributes("tabindex"))).toEqual([
      "0",
      "-1",
      "-1"
    ]);
    expect(tabs.map(tab => tab.attributes("aria-selected"))).toEqual([
      "true",
      "false",
      "false"
    ]);
    expect(tabs[0]?.attributes("aria-controls")).toBe("bk-tab-panel-overview");

    // Only the active panel is rendered; an inactive panel cannot be a
    // focus stop because it is not in the document at all.
    const panels = wrapper.findAll('[role="tabpanel"]');
    expect(panels).toHaveLength(1);
    expect(panels[0]?.attributes("id")).toBe("bk-tab-panel-overview");
    expect(panels[0]?.attributes("tabindex")).toBe("0");
    expect(wrapper.text()).not.toContain("details body");

    // Brand defaults.
    const qtabs = wrapper.findComponent({ name: "QTabs" });
    expect(qtabs.props("shrink")).toBe(true);
    expect(qtabs.props("dense")).toBe(true);
    expect(qtabs.props("noCaps")).toBe(true);
    expect(wrapper.findComponent({ name: "QTab" }).props("noCaps")).toBe(true);
  });

  it("moves selection with ArrowRight, End and Home (roving tabindex)", async () => {
    const wrapper = await mountWithPlugins(TabsHarness);

    const firstTab = wrapper.get('[role="tab"]');
    await firstTab.trigger("keydown", { key: "ArrowRight", keyCode: 39 });
    await nextTick();

    let tabs = wrapper.findAll('[role="tab"]');
    expect(tabs[1]?.attributes("aria-selected")).toBe("true");
    expect(tabs.map(tab => tab.attributes("tabindex"))).toEqual([
      "-1",
      "0",
      "-1"
    ]);
    expect(wrapper.get('[role="tabpanel"]').attributes("id")).toBe(
      "bk-tab-panel-details"
    );
    expect(wrapper.text()).toContain("details body");

    await tabs[1]?.trigger("keydown", { key: "End", keyCode: 35 });
    await nextTick();
    tabs = wrapper.findAll('[role="tab"]');
    expect(tabs[2]?.attributes("aria-selected")).toBe("true");

    await tabs[2]?.trigger("keydown", { key: "Home", keyCode: 36 });
    await nextTick();
    tabs = wrapper.findAll('[role="tab"]');
    expect(tabs[0]?.attributes("aria-selected")).toBe("true");
    expect(tabs[0]?.attributes("tabindex")).toBe("0");
  });

  it("announces vertical orientation and uses the up/down arrow pair", async () => {
    const wrapper = await mountWithPlugins(VerticalTabsHarness);

    const tablist = wrapper.get('[role="tablist"]');
    expect(tablist.attributes("aria-orientation")).toBe("vertical");

    await wrapper
      .get('[role="tab"]')
      .trigger("keydown", { key: "ArrowDown", keyCode: 40 });
    await nextTick();

    const tabs = wrapper.findAll('[role="tab"]');
    expect(tabs[1]?.attributes("aria-selected")).toBe("true");
  });

  it("passes caller-owned tab and panel ids through unchanged", async () => {
    const wrapper = await mountWithPlugins(CustomIdsHarness);

    expect(wrapper.get('[role="tab"]').attributes("aria-controls")).toBe(
      "custom-panel"
    );
    expect(wrapper.get('[role="tabpanel"]').attributes("id")).toBe(
      "custom-panel"
    );
  });
});

describe("BkOptionGroup", () => {
  it("is a named radiogroup with one tab stop and arrow-key selection", async () => {
    const wrapper = await mountWithPlugins(LanguageHarness);

    const group = wrapper.get('[role="radiogroup"]');
    expect(group.attributes("aria-label")).toBe("Reader language");

    const optionGroup = wrapper.findComponent({ name: "QOptionGroup" });
    expect(optionGroup.props("type")).toBe("radio");
    expect(optionGroup.props("dense")).toBe(true);
    expect(optionGroup.props("color")).toBe("primary");

    const radios = wrapper.findAll(".q-radio");
    expect(radios).toHaveLength(3);
    expect(radios.map(radio => radio.attributes("tabindex"))).toEqual([
      "0",
      "-1",
      "-1"
    ]);

    await radios[0]?.trigger("keydown", { keyCode: 39 });
    await nextTick();

    const updatedRadios = wrapper.findAll(".q-radio");
    expect(updatedRadios.map(radio => radio.attributes("tabindex"))).toEqual([
      "-1",
      "0",
      "-1"
    ]);
    expect(updatedRadios[1]?.attributes("aria-checked")).toBe("true");
  });

  it("passes the #label slot through so per-option lang survives (WCAG 3.1.2)", async () => {
    const wrapper = await mountWithPlugins(LanguageHarness);

    expect(wrapper.get('span[lang="pl"]').text()).toBe("Polski");
    expect(wrapper.get('span[lang="uk"]').text()).toBe("Українська");
  });
});

describe("BkBtnGroup", () => {
  it("renders the child buttons and forwards caller-supplied group semantics", async () => {
    const wrapper = await mountWithPlugins(ButtonGroupHarness);

    const group = wrapper.get('[role="group"]');
    expect(group.classes()).toContain("q-btn-group");
    expect(group.attributes("aria-label")).toBe("Reader zoom");
    expect(group.findAll("button.q-btn")).toHaveLength(2);
  });
});
