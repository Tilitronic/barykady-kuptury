<template>
  <div v-if="visible" class="content-update" role="status" aria-live="polite">
    <span class="content-update__text">{{ t("content.updateAvailable") }}</span>
    <!--
      T-049 Phase 2: the banner action is a quiet outline BkButton. It keeps
      the visible text as its accessible name (WCAG 2.5.3), stays a non-submit
      control, and disables through QBtn's own `disable` state (which renders
      the native `disabled` attribute the old button carried).
    -->
    <BkButton
      type="button"
      variant="outline"
      class="content-update__button focus-ring"
      :label="applying ? t('content.updating') : t('content.showUpdate')"
      :disable="applying"
      @click="$emit('show')"
    />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { BkButton } from "@/components/bk";

/**
 * T-042 S9 — non-blocking update affordance. It never covers or replaces the
 * article; the page owns the skeleton + refetch when the user activates it.
 */
withDefaults(
  defineProps<{
    visible: boolean;
    applying?: boolean;
  }>(),
  { applying: false }
);

defineEmits<{ show: [] }>();

const { t } = useI18n();
</script>

<style scoped>
.content-update {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: 0.5rem;
  background: var(--color-surface-raised);
  color: var(--color-text);
}

.content-update__text {
  font-weight: 600;
}

/*
 * Target size + rhythm from the native control. QBtn supplies the surface
 * (outline variant: transparent fill + 1 px currentColor hairline), so only
 * the sizing and the banner's token colours remain here.
 */
.content-update__button {
  min-height: 2.75rem;
  padding: 0.375rem 0.875rem;
  border-radius: 0.375rem;
  /* QBtn fixes 14 px; the native button inherited the banner's font. */
  font-size: inherit;
  font-weight: 600;
}

/*
 * Quasar paints the outline variant with `.text-primary`
 * (`color: … !important`). The banner action was a quiet surface control,
 * not a scarlet label, so re-assert the text token and keep the old accent
 * hairline (the outline's `:before` follows currentColor).
 */
.content-update__button {
  color: var(--color-text) !important;
}

.content-update__button::before {
  border-color: var(--color-accent);
}

.content-update__button:disabled {
  /* QBtn's own disabled rule is `!important` (opacity .7). */
  opacity: 0.6 !important;
  cursor: wait;
}
</style>
