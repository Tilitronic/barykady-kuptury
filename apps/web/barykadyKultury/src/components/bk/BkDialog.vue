<template>
  <QDialog
    class="bk-dialog"
    :model-value="modelValue"
    :maximized="maximized"
    :full-width="fullWidth"
    :no-route-dismiss="noRouteDismiss"
    :no-refocus="noRefocus"
    :transition-duration="transitionDuration"
    @update:model-value="onModelUpdate"
    @escape-key="emit('dismiss')"
  >
    <slot />
  </QDialog>
</template>

<script setup lang="ts">
import { QDialog } from "quasar";

/**
 * BkDialog — the bk/ seam over Quasar QDialog (D-46, D-51).
 *
 * WHY QDialog now: the two dialogs it replaces (the confirm seam and the
 * search shell) each hand-rolled the same modal plumbing — backdrop, role,
 * scroll lock, Tab containment, Escape and focus return. QDialog owns that
 * contract once, including the portal stacking order. Its show/hide completion
 * runs on `useTimeout`, not `transitionend`, so it settles deterministically
 * under happy-dom; the only test cost is that portal content leaves
 * `wrapper.find` scope, which is why dialog assertions query `document.body`.
 *
 * NAMING: QDialog renders `role="dialog"` but cannot name itself. Every
 * call-site therefore passes exactly one of:
 *   - `aria-labelledby` pointing at the id of the visible heading, or
 *   - `aria-label` when the dialog has no visible heading.
 * Without one the dialog is announced as an unnamed "dialog".
 *
 * FOCUS: QDialog moves focus in on open, recaptures focus that escapes the
 * modal, and returns focus to the element that was focused when it opened.
 * Express "focus this control first" with `data-autofocus` on that element —
 * on a destructive dialog it belongs on Cancel, the safe action. Pass
 * `no-refocus` only when the consumer must own the return target itself (the
 * site-search shortcut case, where the opener is not the trigger).
 *
 * NAVIGATION: QDialog dismisses on route change by default, which is right
 * for transient chrome such as search. Pass `no-route-dismiss` for a dialog
 * that must survive navigation.
 *
 * MOTION: the pre-migration shells were static, so the default transition is
 * 0 ms; callers may opt into a short animation. The reduced-motion rule below
 * forces 0 ms even for those, because QDialog writes its duration as an inline
 * `--q-transition-duration` that the global `--motion-duration` token cannot
 * reach.
 *
 * The default slot must render one root element: QDialog styles the direct
 * child of its inner wrapper as the dialog surface (radius, max height).
 *
 * WHY this wrapper intentionally differs from the other bk/ wrappers (which
 * merge attrs into a computed object): QDialog has no brand default that a
 * call-site attr could clobber — its whole surface is caller-authored — and
 * `aria-labelledby`/`aria-label` MUST reach the QDialog root untouched, which
 * Vue already does for a single-root component. The props below are declared
 * explicitly because the model event and Escape are remapped to the app's
 * `update:modelValue`/`dismiss` API; hiding that behind a generic spread would
 * make the dialog's control flow harder to follow, not easier. Review flag
 * (T-049 rev-1): recorded here rather than "fixed" into an inconsistency.
 */
withDefaults(
  defineProps<{
    modelValue: boolean;
    /** Full-screen dialog (QDialog's maximized mode). */
    maximized?: boolean;
    /** Stretch the surface to the available width (QDialog's full-width mode). */
    fullWidth?: boolean;
    /** Keep the dialog open when the route changes. */
    noRouteDismiss?: boolean;
    /** Let the consumer restore focus instead of QDialog's opener capture. */
    noRefocus?: boolean;
    /** Show/hide duration in milliseconds; 0 keeps the dialog static. */
    transitionDuration?: number | string;
  }>(),
  {
    maximized: false,
    fullWidth: false,
    noRouteDismiss: false,
    noRefocus: false,
    transitionDuration: 0
  }
);

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  /** The user dismissed the dialog without choosing (Escape). */
  dismiss: [];
}>();

/**
 * Forward QDialog's controlled-model event. QDialog only completes a hide
 * after the bound prop changes, so this must stay an explicit emit rather
 * than a swallowed local ref.
 */
function onModelUpdate(value: boolean): void {
  emit("update:modelValue", value);
}
</script>

<style scoped>
/*
 * QDialog teleports its root to <body>, so the internals live outside the
 * component's scoped-id tree. The `:global` rules stay namespaced under
 * `.bk-dialog` (the class this wrapper owns on the portal root), which keeps
 * them local to bk dialogs while still reaching QDialog's own markup.
 *
 * WHY the padding override: QDialog's minimized preset reserves 24 px around
 * the surface. That is too wide once the surface goes edge-to-edge on small
 * screens (it caused horizontal overflow at 320 px); 12 px matches the
 * narrow layout the search modal shipped with.
 */
:global(.bk-dialog .q-dialog__inner--minimized) {
  padding: 1.5rem;
}

@media (max-width: 480px) {
  :global(.bk-dialog .q-dialog__inner--minimized) {
    padding: 0.75rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  :global(.bk-dialog .q-dialog__inner) {
    --q-transition-duration: 0ms !important;
  }
}
</style>
