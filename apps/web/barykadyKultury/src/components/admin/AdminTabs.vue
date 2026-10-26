<template>
  <!--
    T-048 — generic keyboard-operable tab strip.

    This is the AdminLocaleTabs interaction contract (roving tabindex,
    ArrowLeft/ArrowRight/Home/End, focus follows selection) applied to any tab
    set. AdminLocaleTabs stays the per-locale completeness strip; this
    component is the settings-surface chrome, so neither special case has to
    grow flags for the other.

    T-049 — the interaction contract now lives in BkTabs rather than in a
    hand-rolled `@keydown` handler here. BkTabs also owns the `role="tablist"`,
    the roving tabindex and automatic activation, so this wrapper only maps the
    AdminTab model to the seam.
  -->
  <BkTabs
    :id="`${idPrefix}-tablist`"
    class="admin-tabs"
    :model-value="active"
    :aria-label="label"
    @update:model-value="onSelect"
  >
    <!--
      Every id is passed explicitly because existing tests and the pages that
      own the panel container address `${idPrefix}-tab-*` / `${idPrefix}-panel-*`.
      BkTab/BkTabPanel would otherwise derive their own `bk-tab-*` ids, and
      silently renaming the contract would break those selectors.
    -->
    <BkTab
      v-for="tab in tabs"
      :id="`${idPrefix}-tab-${tab.id}`"
      :key="tab.id"
      :name="tab.id"
      :aria-controls="`${idPrefix}-panel-${tab.id}`"
      :data-testid="tab.testId"
      class="admin-tabs__tab focus-ring"
      :class="{ 'admin-tabs__tab--active': active === tab.id }"
    >
      {{ tab.label }}
    </BkTab>
  </BkTabs>
</template>

<script setup lang="ts">
import { BkTab, BkTabs } from "@/components/bk";
import type { TabName } from "@/components/bk/tabWiring";

/**
 * T-048 — presentational tab strip. The parent owns tab state (and the route
 * query); this component only adapts that state to BkTabs.
 */
export interface AdminTab {
  readonly id: string;
  readonly label: string;
  readonly testId: string;
}

const props = defineProps<{
  readonly tabs: readonly AdminTab[];
  readonly active: string;
  readonly label: string;
  readonly idPrefix: string;
}>();

const emit = defineEmits<{
  "update:active": [id: string];
}>();

/**
 * Emits a click selection and suppresses a duplicate for the already-active
 * tab, mirroring the pre-seam behaviour: callers treat `update:active` as a
 * real change, not as a notification that a tab was pressed.
 */
function select(id: string): void {
  if (id !== props.active) emit("update:active", id);
}

/**
 * BkTabs speaks `TabName` (string | number) because Quasar allows numeric tab
 * names. AdminTab ids are strings by contract, so a non-string value cannot
 * name a tab and is ignored rather than coerced.
 */
function onSelect(value: TabName): void {
  if (typeof value !== "string") return;
  select(value);
}
</script>

<style scoped>
.admin-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
  margin-bottom: 1.5rem;
}

.admin-tabs__tab {
  padding: 0.5rem 0.875rem;
  border: none;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

/* Active tab: a thick underline in addition to the label — never color alone. */
.admin-tabs__tab--active {
  border-bottom-color: var(--color-accent);
}
</style>
