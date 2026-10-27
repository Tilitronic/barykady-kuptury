<template>
  <!--
    BkConfirmDialog — the bk/ seam for destructive confirmations (T-027, D-51).

    The public contract is unchanged: two actions, Escape cancels, focus enters
    on the safe action and returns to the opener. The modal shell now lives in
    BkDialog (QDialog) instead of bespoke backdrop/role/focus-trap markup.

    Accessibility contract (DESIGN_SYSTEM.md §6):
      - role="dialog" + aria-modal + aria-labelledby/aria-describedby —
        supplied by QDialog and the ids below;
      - focus moves to the safe action (Cancel) on open via data-autofocus;
      - Escape cancels; focus that escapes the dialog is recaptured by QDialog;
      - focus returns to the element that opened the dialog on close.
  -->
  <BkDialog
    :model-value="modelValue"
    no-route-dismiss
    :aria-labelledby="titleId"
    :aria-describedby="messageId"
    @update:model-value="onModelUpdate"
  >
    <div class="bk-confirm__surface">
      <h2 :id="titleId" class="bk-confirm__title">{{ title }}</h2>
      <p :id="messageId" class="bk-confirm__message">{{ message }}</p>
      <div class="bk-confirm__actions">
        <!--
          data-autofocus is QDialog's contract for "focus this control when the
          dialog opens". It sits on Cancel because destructive confirmations
          must default to the safe action: a reflexive Enter or Space cancels
          rather than deletes.
        -->
        <BkButton
          variant="flat"
          :label="cancelLabel"
          data-testid="confirm-cancel"
          data-autofocus="true"
          @click="cancel"
        />
        <BkButton
          variant="primary"
          :color="danger ? 'negative' : undefined"
          :label="confirmLabel"
          data-testid="confirm-accept"
          @click="confirm"
        />
      </div>
    </div>
  </BkDialog>
</template>

<script setup lang="ts">
import { useId } from "vue";

import BkButton from "./BkButton.vue";
import BkDialog from "./BkDialog.vue";

/**
 * BkConfirmDialog — the destructive-action seam used by admin pages.
 *
 * WHY QDialog underneath (D-51): the old bespoke implementation existed to
 * avoid teleport timing in happy-dom, but QDialog completes show/hide on a
 * timer (`useTimeout`), not `transitionend`, so it settles the same way. The
 * framework version also gives us the tested modal contract for free: portal
 * stacking, aria-modal, scroll lock, focus recapture, Escape and focus
 * restoration. The cost is that tests must query `document.body` because the
 * portal leaves `wrapper.find` scope.
 *
 * The focus semantics are the product contract, not decoration: focus enters
 * on Cancel (the safe action), Escape cancels, focus cannot reach the page
 * behind the modal, and closing returns focus to whichever control opened it.
 * Every admin delete flow relies on this.
 */
const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    /** Renders the confirm action as a destructive (negative) button. */
    danger?: boolean;
  }>(),
  { danger: false }
);

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  confirm: [];
}>();

const titleId = `${useId()}-confirm-title`;
const messageId = `${useId()}-confirm-message`;

/**
 * QDialog emits the model change for Escape/backdrop dismissal as well as our
 * own actions, so this single bridge keeps `v-model` authoritative.
 */
function onModelUpdate(value: boolean): void {
  emit("update:modelValue", value);
}

function close(): void {
  emit("update:modelValue", false);
}

function cancel(): void {
  close();
}

function confirm(): void {
  emit("confirm");
  close();
}
</script>

<style scoped>
/*
 * The slot root is QDialog's dialog surface (the direct child of its inner
 * wrapper). Only the visual treatment lives here; modal positioning, backdrop
 * and stacking belong to QDialog/BkDialog.
 */
.bk-confirm__surface {
  width: 100%;
  max-width: 28rem;
  padding: 1.5rem;
  border: 1px solid var(--color-border);
  border-radius: 0.5rem;
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-md);
}

.bk-confirm__title {
  margin: 0 0 0.5rem;
  font-size: 1.125rem;
  font-weight: 700;
}

.bk-confirm__message {
  margin: 0 0 1.5rem;
  line-height: 1.6;
}

.bk-confirm__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.75rem;
}
</style>
