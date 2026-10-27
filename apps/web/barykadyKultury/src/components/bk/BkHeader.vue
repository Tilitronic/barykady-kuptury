<template>
  <QHeader v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QHeader>
</template>

<script setup lang="ts">
import { QHeader } from "quasar";

/**
 * BkHeader — the bk/ seam over Quasar QHeader.
 *
 * WHY this wrapper guarantees the banner landmark: QHeader renders a real
 * `<header>` element as its root. A `<header>` that is not nested inside
 * article/aside/main/nav/section maps to `role="banner"`, so every shell gets
 * exactly one page banner without any page remembering to add it.
 *
 * WHY the content components must not render their own `<header>`: nesting a
 * second `<header>` (the pre-migration AppHeader did) creates a second banner
 * landmark. AppHeader and AppFooter are therefore content-only roots placed
 * inside this landmark.
 *
 * Position, elevation and border remain Quasar props driven by BkLayout's
 * `view` and the call-site — the wrapper does not impose a second bar style.
 */
defineOptions({ inheritAttrs: false });
</script>
