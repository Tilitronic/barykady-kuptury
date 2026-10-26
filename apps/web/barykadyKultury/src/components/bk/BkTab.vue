<template>
  <QTab ref="tabRef" :name="name" v-bind="merged">
    <template v-for="(_, slotName) in $slots" #[slotName]="scope">
      <slot
        :name="slotName"
        v-bind="(scope as Record<string, unknown>) ?? {}"
      />
    </template>
  </QTab>
</template>

<script setup lang="ts">
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  useAttrs,
  watch,
  type ComponentPublicInstance
} from "vue";
import { QTab } from "quasar";

import { tabPanelId, tabRegistryKey, type TabName } from "./tabWiring";

/**
 * BkTab — the bk/ seam over Quasar QTab.
 *
 * WHY noCaps: the tab label is part of the DS sentence-case type system;
 * Quasar's caps transform would fight it (DESIGN_SYSTEM §2).
 *
 * WHY the wrapper supplies aria-controls: Quasar renders `role="tab"` and
 * `aria-selected`, but never links the tab to its panel. The default points at
 * the panel id BkTabPanel derives from the same `name`, so one value wires both
 * sides. A caller-owned `aria-controls` wins (attrs are merged last), which is
 * the escape hatch for an existing id scheme or two tab sets sharing a name.
 *
 * WHY `name` is required: it is the QTabs model value and the source of the
 * panel id. Without it the tab cannot be selected or wired to a panel.
 */
defineOptions({ inheritAttrs: false });

const props = defineProps<{ name: TabName }>();

const attrs = useAttrs();
const registry = inject(tabRegistryKey, null);
const tabRef = ref<ComponentPublicInstance | null>(null);

/**
 * The element registered with BkTabs. Keeping our own reference means a name
 * change can unregister the old key even if the component ref is already
 * detaching during unmount.
 */
let registeredElement: HTMLElement | null = null;

/** The tab's rendered root element, used by BkTabs for keyboard selection. */
function tabElement(): HTMLElement | null {
  const element = tabRef.value?.$el;
  return element instanceof HTMLElement ? element : null;
}

function register(): void {
  const element = tabElement();
  if (element !== null && registry !== null) {
    registeredElement = element;
    registry.register(props.name, element);
  }
}

function unregister(): void {
  if (registeredElement !== null && registry !== null) {
    registry.unregister(registeredElement);
  }
  registeredElement = null;
}

onMounted(register);
onBeforeUnmount(unregister);

// A renamed tab must update the registry key as well as Quasar's model.
watch(
  () => props.name,
  () => {
    unregister();
    register();
  }
);

const merged = computed(() => ({
  noCaps: true,
  "aria-controls": tabPanelId(props.name),
  ...(attrs as Record<string, unknown>)
}));
</script>
