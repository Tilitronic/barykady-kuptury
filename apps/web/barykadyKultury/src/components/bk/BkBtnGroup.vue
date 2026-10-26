<template>
  <QBtnGroup v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QBtnGroup>
</template>

<script setup lang="ts">
import { QBtnGroup } from "quasar";

/**
 * BkBtnGroup — the bk/ seam over Quasar QBtnGroup.
 *
 * WHY the wrapper forwards role/aria-label: QBtnGroup renders a plain <div>
 * with no group role, so a set of reader controls would be announced as
 * unrelated buttons. Callers must supply `role="group"` and an accessible
 * name (`aria-label` or `aria-labelledby`); attrs ride through to the root
 * unchanged.
 *
 * WHY noCaps is not set here: QBtnGroup has no `noCaps` prop — it only styles
 * the container. The sentence-case rule belongs to the buttons inside, and
 * BkButton already applies it. Passing an invented `noCaps` through this
 * wrapper would leak a meaningless `nocaps` attribute onto the DOM.
 */
defineOptions({ inheritAttrs: false });
</script>
