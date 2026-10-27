<template>
  <QPageContainer v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QPageContainer>
</template>

<script setup lang="ts">
import { QPageContainer } from "quasar";

/**
 * BkPageContainer — the bk/ seam over Quasar QPageContainer.
 *
 * WHY the wrapper exists: QPageContainer is the element Quasar measures the
 * header/footer/drawer offsets into. Keeping it in the seam means call-sites
 * compose `BkPageContainer > BkPage` without importing Quasar, and the layout
 * contract (offset padding is owned by Quasar, never hand-written) stays in
 * one place.
 *
 * It renders a `<div class="q-page-container">`; the `<main>` landmark comes
 * from BkPage inside it. Do not put a second `<main>` or page padding here —
 * the container's padding is Quasar's, and a margin on it would break the
 * computed offsets.
 */
defineOptions({ inheritAttrs: false });
</script>
