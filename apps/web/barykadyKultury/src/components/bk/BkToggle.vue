<template>
  <QToggle :model-value="modelValue" v-bind="merged">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QToggle>
</template>

<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { QToggle } from "quasar";

/**
 * BkToggle — the bk/ seam over Quasar QToggle.
 *
 * WHY color="primary": the switch is an action-state control, so its on state
 * must read as the brand action colour. Callers can still override it through
 * attrs (pass-through wins).
 *
 * Accessible name (WCAG 2.5.3, Label in Name): put the visible name in the
 * `label` prop or the default slot. The wrapper deliberately does not add an
 * `aria-label`; the switch role must be named by the text the user can see, so
 * "dark mode" on screen is also "dark mode" to assistive technology. Quasar
 * mirrors the `label` prop into `aria-label`, which keeps the two equal; a
 * slot-only label is named from its rendered text.
 */
defineOptions({ inheritAttrs: false });

defineProps<{ modelValue?: unknown }>();

const attrs = useAttrs();

/**
 * WHY computed: `modelValue`, `disable` and the label can change after mount,
 * so a frozen snapshot would leave the switch announcing stale state.
 */
const merged = computed(() => ({
  color: "primary",
  ...(attrs as Record<string, unknown>)
}));
</script>
