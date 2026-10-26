<template>
  <QOptionGroup :model-value="modelValue" type="radio" v-bind="merged">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QOptionGroup>
</template>

<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { QOptionGroup } from "quasar";

/**
 * BkOptionGroup — the bk/ seam over Quasar QOptionGroup.
 *
 * WHY type="radio", dense and color="primary": the reader language picker is
 * a single-choice control, so it must render radios, not checkboxes; the
 * compact density and action colour match the surrounding chrome. A caller can
 * override any default through attrs (pass-through wins).
 *
 * WHY the caller must supply a name: QOptionGroup renders `role="radiogroup"`
 * but has no label prop. A radiogroup without an accessible name is announced
 * as an unnamed group, so every call-site must pass `aria-label` or
 * `aria-labelledby`.
 *
 * The `#label` scoped slot passes through unchanged. That is deliberate: the
 * reader uses it to give each language option its own `lang` attribute, which
 * WCAG 3.1.2 requires for text in a language different from the page. A
 * wrapper that flattened the slot into a string would silently break correct
 * pronunciation.
 *
 * Quasar already provides the radiogroup keyboard contract: one tab stop
 * (the checked radio, or the first enabled one), and arrow keys that move both
 * focus and selection. The wrapper does not re-implement it.
 */
defineOptions({ inheritAttrs: false });

defineProps<{ modelValue?: unknown }>();

const attrs = useAttrs();

/**
 * WHY computed: options and their validation state can change after mount
 * (for example when a new locale arrives), so defaults are re-merged on each
 * render rather than frozen at setup.
 *
 * WHY type is a literal template attribute instead of a merged key: Quasar
 * types it as the union "radio" | "checkbox" | "toggle", and a merged object
 * widens it to string. Keeping the literal in the template preserves the
 * type-check while still letting a caller-supplied `type` attr override it
 * through the later v-bind.
 */
const merged = computed(() => ({
  dense: true,
  color: "primary",
  ...(attrs as Record<string, unknown>)
}));
</script>
