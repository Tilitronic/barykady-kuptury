<template>
  <QDrawer v-bind="merged">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QDrawer>
</template>

<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { QDrawer } from "quasar";

/**
 * BkDrawer — the bk/ seam over Quasar QDrawer.
 *
 * WHY `breakpoint` defaults to 1279: the app's own drawer band is 1280 px
 * (`AppHeader`'s hamburger media query), not Quasar's 1023 default. Using
 * Quasar's default would collapse the navigation at 1024–1279 px — the exact
 * inline-overflow band the header lane fixed. 1279 is the last pixel at which
 * the collapsed bar is used, so the two breakpoints agree.
 *
 * WHY `bordered`: the drawer is a distinct surface from the page; a hairline
 * keeps the boundary visible without relying on colour or shadow.
 *
 * WHY the label is a prop: QDrawer renders the exposed `<aside>` landmark and
 * routes `aria-*` attributes onto it, but it cannot name itself. A drawer
 * without an accessible name is announced as an unnamed complementary
 * region. `label` becomes `aria-label`; an explicit call-site `aria-label`
 * attr still wins.
 *
 * WHY the wrapper does NOT trap focus: QDrawer documents that it never traps
 * or moves focus, and the application's tested drawer contract is Escape
 * closes and focus returns to the trigger (AppHeader.closeMenu). The seam
 * keeps that behaviour; it does not invent a trap that would break the
 * keyboard journeys.
 *
 * MOTION: QLayout.sass hard-codes the drawer transition at 0.12 s, outside
 * the `--motion-duration` token. The style block below re-binds it so
 * `prefers-reduced-motion` (which zeroes the token) also collapses the
 * drawer motion.
 */
defineOptions({ inheritAttrs: false });

const props = defineProps<{
  /** Accessible name for the complementary `<aside>` landmark. */
  label?: string;
}>();

const attrs = useAttrs();

// Brand defaults first, caller attrs last — explicit choices still win.
const merged = computed(() => ({
  side: "right" as const,
  breakpoint: 1279,
  bordered: true,
  ...(props.label === undefined ? {} : { "aria-label": props.label }),
  ...(attrs as Record<string, unknown>)
}));
</script>

<style scoped>
/*
 * Quasar writes the drawer/backdrop durations directly into QLayout.sass
 * (0.12 s), so the global `--motion-duration` token cannot reach them. This
 * namespaced override is the seam's one motion hook: normal users get the
 * design token's duration, and the reduced-motion rule that zeroes the token
 * stops the drawer slide too.
 */
:global(.q-body--layout-animate .q-drawer),
:global(.q-body--layout-animate .q-drawer__backdrop) {
  transition-duration: var(--motion-duration) !important;
}
</style>
