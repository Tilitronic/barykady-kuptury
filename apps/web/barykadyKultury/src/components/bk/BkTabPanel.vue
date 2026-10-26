<template>
  <QTabPanel :name="name" v-bind="merged">
    <template v-for="(_, slotName) in $slots" #[slotName]="scope">
      <slot
        :name="slotName"
        v-bind="(scope as Record<string, unknown>) ?? {}"
      />
    </template>
  </QTabPanel>
</template>

<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { QTabPanel } from "quasar";

import { tabPanelId, type TabName } from "./tabWiring";

/**
 * BkTabPanel — the bk/ seam over Quasar QTabPanel.
 *
 * WHY a default id: QTabPanel renders `role="tabpanel"` but no id, so the
 * matching BkTab has nothing to point `aria-controls` at. Both wrappers derive
 * the id from the same `name`, which keeps the association stable without
 * asking the caller to repeat an id in two places. A caller-owned `id` wins
 * (attrs are merged last).
 *
 * Hidden panels are not focusable by construction: QTabPanels renders only the
 * active panel, so an inactive panel is absent from the document rather than
 * merely hidden with a live tab stop. The active panel keeps Quasar's
 * tabindex="0" so keyboard users can reach empty panel content.
 *
 * WHY `name` is required: it is the panel's QTabPanels key and the source of
 * the id. A panel without it cannot be selected or linked from a tab.
 */
defineOptions({ inheritAttrs: false });

const props = defineProps<{ name: TabName }>();

const attrs = useAttrs();

const merged = computed(() => ({
  id: tabPanelId(props.name),
  ...(attrs as Record<string, unknown>)
}));
</script>
