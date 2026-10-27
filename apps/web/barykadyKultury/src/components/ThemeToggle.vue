<template>
  <!--
    Root classes are kept on purpose:
      - `theme-toggle` is the control slot the header unit test locates;
      - `theme-toggle__switch` is the representative animated element the
        reduced-motion E2E measures.
    `focus-ring` stays a site hook: Quasar's `no-outline` must not win.
  -->
  <BkToggle
    :model-value="isDark"
    :label="t('theme.darkMode')"
    class="theme-toggle theme-toggle__switch focus-ring"
    @update:model-value="onToggle"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { BkToggle } from "@/components/bk";
import { themeController } from "@/features/theme/themeRuntime";

/**
 * Visible, keyboard-operable theme control as a labelled ON/OFF switch
 * (docs/PRODUCT_REQUIREMENTS.md §3, docs/DESIGN_SYSTEM.md §5/§6).
 *
 * User decision (brand-fixes series): replace the Light/Dark radio pair with
 * the settings-toggle pattern — one control, one question: "Dark mode?"
 *
 * WHY BkToggle instead of a hand-rolled native checkbox: the seam owns the
 * switch role and the brand on-state colour (BkToggle.vue), while Quasar's
 * own implementation supplies the Space/Enter keyboard contract and the
 * `aria-checked` mirror. The root is Quasar's 40 px tall track+label surface,
 * so the target stays above the ≥ 36 px minimum (WCAG 2.5.8).
 *
 * Label semantics (WCAG 2.5.3): the visible `label` prop is the localized
 * text, and Quasar mirrors that same text into `aria-label`. The accessible
 * name therefore stays exactly the words on screen — we never author a
 * separate aria-label that could drift from them. The thumb's left/right
 * position plus the track fill are the state cue, never colour alone.
 *
 * The checked state mirrors the **resolved** theme (`themeController.theme`),
 * not the stored override, so while the page follows the system preference
 * the switch shows what is actually painted — and a live
 * `prefers-color-scheme` change re-renders it, because the controller owns
 * that reactive value. Activating the switch pins the opposite explicit
 * override via `setOverride()`; the component never touches `localStorage`
 * itself (T-010 review gate: one source of truth).
 */
const { t } = useI18n();

const isDark = computed(() => themeController.theme.value === "dark");

function onToggle(value: boolean): void {
  themeController.setOverride(value ? "dark" : "light");
}
</script>

<style scoped>
/*
  Layout only. Quasar already draws the 40 px track+thumb surface; adding a
  matching horizontal inset keeps the label+track cluster aligned with the
  old native switch without shrinking the hit target.
*/
.theme-toggle {
  min-height: 2.25rem;
  padding-inline: 0.5rem;
  color: var(--color-text);
}

/*
  Why a box-shadow ring instead of the site's `.focus-ring` outline: Quasar's
  QToggle root carries `.no-outline` (`outline: 0 !important`), which defeats
  `.focus-ring:focus-visible` no matter the specificity. A ring on the same
  element restores the keyboard indicator with the same brand focus token and
  ≥3:1 contrast in both themes (WCAG 2.4.11) without entering an !important
  arms race. The radius follows the switch track's corner.
*/
.theme-toggle:focus-visible {
  border-radius: 0.5rem;
  box-shadow: 0 0 0 3px var(--color-focus);
}

.theme-toggle :deep(.q-toggle__label) {
  font-weight: 500;
  white-space: nowrap;
}

/*
  Quasar's thumb moves on its own 220 ms curve, which `--motion-duration`
  cannot reach. Re-declaring the movement on the token keeps the switch
  compliant with reduced motion (WCAG 2.3.3) alongside the rest of the site.
  The root transition is the one the reduced-motion E2E measures.
*/
.theme-toggle__switch,
.theme-toggle__switch :deep(.q-toggle__track) {
  transition:
    color var(--motion-duration),
    background-color var(--motion-duration);
}

.theme-toggle__switch :deep(.q-toggle__thumb) {
  transition:
    left var(--motion-duration),
    background-color var(--motion-duration);
}
</style>
