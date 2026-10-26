<template>
  <!--
    Shared per-locale tab strip for the admin editors (T-028, TDD step 5).

    T-049 — the keyboard contract (roving tabindex, ArrowLeft/ArrowRight and
    Home/End, focus follows selection) now comes from BkTabs instead of this
    component's own `@keydown` handler. Each tab still renders the shared
    `TranslationStatus` component, so every editor shows the same text verdict
    and colour is never the only signal (DESIGN_SYSTEM.md §6).
  -->
  <BkTabs
    :id="`${idPrefix}-tablist`"
    class="admin-locale-tabs"
    :model-value="active"
    :aria-label="label"
    @update:model-value="onSelect"
  >
    <!--
      The caller-owned ids stay explicit: editor pages render the matching
      `${idPrefix}-panel-*` container and every unit/E2E selector uses
      `${testIdPrefix}-tab-*`. BkTabs/BkTab would otherwise default the panel
      reference to `bk-tab-panel-*`.
    -->
    <BkTab
      v-for="locale in locales"
      :id="`${idPrefix}-tab-${locale}`"
      :key="locale"
      :name="locale"
      :aria-controls="`${idPrefix}-panel-${locale}`"
      :data-testid="`${testIdPrefix}-tab-${locale}`"
      class="admin-locale-tabs__tab focus-ring"
      :class="{ 'admin-locale-tabs__tab--active': active === locale }"
    >
      {{ tabLabels[locale] }}
      <TranslationStatus :entry="entries[locale]" :labels="labels" />
    </BkTab>
  </BkTabs>
</template>

<script setup lang="ts">
import { BkTab, BkTabs } from "@/components/bk";
import type { TabName } from "@/components/bk/tabWiring";

import TranslationStatus from "@/components/admin/TranslationStatus.vue";
import type {
  CompletenessLabelKeys,
  LocaleCompleteness
} from "@/features/admin/shared/completeness";
import { isLocale, type Locale } from "@/features/i18n/locales";

/**
 * T-028 — one tab-strip implementation for every scoped editor.
 *
 * The component owns interaction only; the parent owns the mutable translation
 * objects. That split is deliberate: the immutable per-locale update functions
 * are what guarantee one tab cannot overwrite another locale's fields.
 */
const props = defineProps<{
  readonly locales: readonly Locale[];
  readonly active: Locale;
  readonly label: string;
  readonly tabLabels: Record<Locale, string>;
  /** Per-locale completeness verdicts (rendered by TranslationStatus). */
  readonly entries: Record<Locale, LocaleCompleteness>;
  /** Catalogue keys for the calling editor. */
  readonly labels: CompletenessLabelKeys;
  /** Prefix for the tab/panel id pair (`site-page`, `team-member`). */
  readonly idPrefix: string;
  /** Prefix for `data-testid` hooks (kept separate from DOM ids). */
  readonly testIdPrefix: string;
}>();

const emit = defineEmits<{
  "update:active": [locale: Locale];
}>();

/**
 * BkTabs reports `TabName` (string | number); only a supported locale may
 * change the editor, so the guard keeps the domain type honest at the seam.
 * An unchanged active tab emits nothing — callers treat the event as a change.
 */
function onSelect(value: TabName): void {
  if (!isLocale(value) || value === props.active) return;
  emit("update:active", value);
}
</script>

<style scoped>
.admin-locale-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.admin-locale-tabs__tab {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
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
.admin-locale-tabs__tab--active {
  border-bottom-color: var(--color-accent);
}
</style>
