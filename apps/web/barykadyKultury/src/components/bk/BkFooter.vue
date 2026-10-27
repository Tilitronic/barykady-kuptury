<template>
  <QFooter v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QFooter>
</template>

<script setup lang="ts">
import { QFooter } from "quasar";

/**
 * BkFooter — the bk/ seam over Quasar QFooter.
 *
 * WHY this wrapper guarantees the contentinfo landmark: QFooter renders a
 * real `<footer>` element as its root. Outside article/aside/main/nav/section
 * that element maps to `role="contentinfo"`, so the page exposes exactly one
 * contentinfo even as the footer's inner content changes.
 *
 * The inner content (AppFooter) is intentionally a plain root element: a
 * nested `<footer role="contentinfo">` would duplicate the landmark. Content
 * styling and column layout stay in AppFooter; the wrapper owns only the
 * landmark and Quasar's footer offset contract.
 */
defineOptions({ inheritAttrs: false });
</script>
