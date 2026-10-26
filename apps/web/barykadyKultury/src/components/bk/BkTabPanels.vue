<template>
  <QTabPanels :model-value="modelValue" v-bind="$attrs">
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QTabPanels>
</template>

<script setup lang="ts">
import { QTabPanels } from "quasar";

import type { TabName } from "./tabWiring";

/**
 * BkTabPanels — the bk/ seam over Quasar QTabPanels.
 *
 * WHY modelValue is declared: QTabPanels requires it, and the same value drives
 * BkTabs. Leaving it in $attrs would make vue-tsc treat the required prop as
 * missing while the value still reached the component at runtime.
 *
 * WHY no visual defaults: QTabPanels is a state container, not a surface. Its
 * only accessibility job is to render the active BkTabPanel; the panel id and
 * tabpanel role live in that child. Attributes, events and slots ride through.
 */
defineOptions({ inheritAttrs: false });

defineProps<{ modelValue: TabName }>();
</script>
