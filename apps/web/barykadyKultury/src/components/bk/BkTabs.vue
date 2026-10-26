<template>
  <QTabs
    :model-value="modelValue"
    :vertical="vertical"
    v-bind="merged"
    @update:model-value="emit('update:modelValue', $event)"
    @keydown.capture="onKeydown"
  >
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QTabs>
</template>

<script setup lang="ts">
import { computed, provide, useAttrs } from "vue";
import { QTabs, useQuasar } from "quasar";

import { tabRegistryKey, type TabName, type TabRegistry } from "./tabWiring";

/**
 * BkTabs — the bk/ seam over Quasar QTabs.
 *
 * WHY shrink/dense/noCaps: the product's tab strips are compact chrome, not
 * page headings. Shrink keeps a short set from stretching; dense and noCaps
 * match the sentence-case DESIGN_SYSTEM type treatment. Any default can be
 * overridden by the caller (pass-through wins).
 *
 * WHY the caller must supply a name: QTabs renders a `role="tablist"` but has
 * no `label` prop, so the group has no accessible name unless the caller adds
 * `aria-label` or `aria-labelledby`. An unnamed tablist is announced as just
 * "tab list"; every call-site must provide one of the two attributes.
 *
 * Keyboard contract: Quasar already renders the tablist role, the horizontal/
 * vertical orientation and a roving tabindex (exactly one tab is in the tab
 * order). Quasar moves focus on Arrow/Home/End but leaves selection to
 * Enter/Space; this wrapper upgrades that to the WAI-ARIA automatic-activation
 * behaviour the seam promises by emitting the newly focused tab's name. BkTab
 * registers its root element with the registry below so the name survives
 * without encoding it into the DOM.
 */
defineOptions({ inheritAttrs: false });

const props = defineProps<{
  modelValue?: TabName;
  /** Drives aria-orientation and which arrow pair changes selection. */
  vertical?: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: TabName];
}>();

const attrs = useAttrs();
const $q = useQuasar();

const merged = computed(() => ({
  shrink: true,
  dense: true,
  noCaps: true,
  ...(attrs as Record<string, unknown>)
}));

/** Maps each mounted BkTab root element to its model name. */
const tabNames = new Map<Element, TabName>();

const registry: TabRegistry = {
  register(name, element) {
    tabNames.set(element, name);
  },
  unregister(element) {
    tabNames.delete(element);
  },
  nameFor(element) {
    return tabNames.get(element);
  }
};

provide(tabRegistryKey, registry);

/** Enabled tabs in DOM order, matching the set Quasar itself can focus. */
function enabledTabs(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      '[role="tab"]:not([aria-disabled="true"])'
    )
  );
}

/**
 * Resolves the next selection from the key. Home/End are absolute; arrows wrap
 * in DOM order. Horizontal arrows mirror Quasar's RTL handling so selection
 * moves in the same direction as focus.
 */
function nextIndexForKey(
  event: KeyboardEvent,
  current: number,
  length: number
): number | null {
  if (event.key === "Home") return 0;
  if (event.key === "End") return length - 1;

  let direction = 0;

  if (props.vertical === true) {
    if (event.key === "ArrowUp") direction = -1;
    else if (event.key === "ArrowDown") direction = 1;
  } else if (event.key === "ArrowLeft") {
    direction = $q.lang.rtl === true ? 1 : -1;
  } else if (event.key === "ArrowRight") {
    direction = $q.lang.rtl === true ? -1 : 1;
  }

  return direction === 0 ? null : (current + direction + length) % length;
}

/**
 * Capture phase: Quasar's QTab handler stops propagation when it moves focus,
 * so a bubble listener on the tablist would never run. Selection is emitted
 * before Quasar focuses the target; both then agree on the active tab.
 */
function onKeydown(event: KeyboardEvent): void {
  if (!(event.target instanceof Element)) return;

  const tab = event.target.closest<HTMLElement>('[role="tab"]');
  const root = event.currentTarget;
  if (tab === null || !(root instanceof HTMLElement)) return;

  const tabs = enabledTabs(root);
  const current = tabs.indexOf(tab);
  if (current === -1) return;

  const next = nextIndexForKey(event, current, tabs.length);
  if (next === null) return;

  const nextTab = tabs[next];
  const name = nextTab === undefined ? undefined : tabNames.get(nextTab);
  if (name !== undefined && name !== props.modelValue) {
    emit("update:modelValue", name);
  }
}
</script>
