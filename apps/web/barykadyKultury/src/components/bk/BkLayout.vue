<template>
  <QLayout v-bind="merged">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QLayout>
</template>

<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { QLayout } from "quasar";

/**
 * BkLayout — the bk/ seam over Quasar QLayout.
 *
 * WHY the default view string is `HHH lpr fff`:
 *   - The top row is uppercase (`H`), so QHeader is fixed. The public shell
 *     has always rendered a sticky header, and a fixed header is Quasar's
 *     layout-managed equivalent: the page container receives the matching
 *     top padding, so content never hides under the bar.
 *   - The bottom row stays lowercase (`f`), so QFooter is in normal flow at
 *     the end of the document. A fixed footer would pin the marketing footer
 *     to the viewport on every page — a different product decision.
 *   - The middle row is the standard `lpr` (left drawer, page, right drawer)
 *     so QPageContainer participates in Quasar's offset calculation.
 *
 * WHY callers may override `view`: the admin shell predates this seam and
 * has a non-sticky bar. It passes `view="hhh lpr fff"` to preserve that
 * behaviour rather than inheriting the public header's fixed treatment.
 *
 * The default slot must contain the landmark components (BkHeader, BkDrawer,
 * BkPageContainer, BkFooter). QLayout supplies the layout context those
 * components inject; it does not create landmarks itself.
 */
defineOptions({ inheritAttrs: false });

const attrs = useAttrs();

// Brand defaults first, caller attrs last — an explicit `view` wins.
const merged = computed(() => ({
  view: "HHH lpr fff",
  ...(attrs as Record<string, unknown>)
}));
</script>
