<template>
  <QPage v-bind="merged">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QPage>
</template>

<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { QPage } from "quasar";

/**
 * BkPage — the bk/ seam over Quasar QPage.
 *
 * WHY it owns a `styleFn` default: QPage's built-in minimum height is written
 * in `vh`, and in its no-screen-metrics branch it produces `calc(100vh - …)`.
 * `vh` resolves against the largest possible viewport on mobile browsers, so
 * a full-height page sits underneath the collapsing browser chrome. The repo
 * standardised on dynamic viewport units (`dvh`); this default reproduces
 * Quasar's measured-offset contract — header/footer are subtracted — while
 * using `100dvh`. A caller may still pass its own `style-fn`; attrs win.
 *
 * WHY the wrapper guarantees exactly one `<main>`: QPage renders a real
 * `<main>` element. Pages must not add another one. Pass the skip-link target
 * through as attrs, e.g. `id="main" tabindex="-1"`.
 *
 * WHY no page margin is added here: this element is a child of
 * BkPageContainer, not of QLayout, so centering with `margin-inline: auto`
 * is safe. The QLayout children (header/footer/drawer/container) are left
 * margin-free because Quasar's offset arithmetic assumes that.
 */
defineOptions({ inheritAttrs: false });

/**
 * Mirror Quasar's offset arithmetic in dynamic viewport units.
 *
 * `offset` is the measured header + footer height in CSS pixels, supplied by
 * QPage. Using `calc(100dvh - offset)` keeps the page at least viewport-tall
 * below the layout furniture without the `vh` mobile-chrome gap.
 */
function dynamicViewportMinHeight(offset: number): Record<string, string> {
  return {
    minHeight: offset === 0 ? "100dvh" : `calc(100dvh - ${offset}px)`
  };
}

const attrs = useAttrs();

// The dvh default comes first so an explicit call-site `style-fn` still wins.
const merged = computed(() => ({
  styleFn: dynamicViewportMinHeight,
  ...(attrs as Record<string, unknown>)
}));
</script>
