<template>
  <!--
    Attachment editor for the project form (UI LANE requirement 2). The page
    owns WHEN the set is written (after the project save — a new project has
    no id until then); this component owns WHAT a row looks like and which
    row is wrong, so the edit page stays a form choreographer, not a
    per-field validation host.
  -->
  <section
    class="project-attachments-editor"
    :aria-labelledby="titleId"
    :aria-describedby="hintId"
  >
    <h2 :id="titleId" class="project-attachments-editor__title">
      {{ t("admin.projects.fields.attachmentsTitle") }}
    </h2>
    <p :id="hintId" class="project-attachments-editor__hint">
      {{ t("admin.projects.fields.attachmentsHint") }}
    </p>

    <!--
      WHY the lock on load failure: `set_project_attachments_v1` is an atomic
      FULL replacement. Overwriting an unknown baseline could delete links the
      admin never saw, so the editor refuses input until the set is known.
    -->
    <p
      v-if="loadFailed"
      class="project-attachments-editor__notice"
      role="status"
      data-testid="attachments-load-failed"
    >
      {{ t("admin.projects.errors.loadFailed") }}
    </p>
    <p
      v-else-if="rows.length === 0"
      class="project-attachments-editor__empty"
      role="note"
      data-testid="attachments-empty"
    >
      {{ t("admin.projects.fields.attachmentsEmpty") }}
    </p>

    <div
      v-for="(row, index) in rows"
      :key="row.key"
      class="project-attachments-editor__row"
      data-testid="attachment-row"
    >
      <BkInput
        :model-value="row.label"
        :label="t('admin.projects.fields.attachmentLabel')"
        :disable="locked"
        :error="failedField(index) === 'label'"
        :error-message="failedField(index) === 'label' ? invalidMessage : null"
        data-testid="attachment-label"
        @update:model-value="
          (value: unknown) => updateRow(index, 'label', value)
        "
      />

      <BkInput
        :model-value="row.url"
        :label="t('admin.projects.fields.attachmentUrl')"
        :disable="locked"
        :error="failedField(index) === 'url'"
        :error-message="failedField(index) === 'url' ? invalidMessage : null"
        data-testid="attachment-url"
        @update:model-value="(value: unknown) => updateRow(index, 'url', value)"
      />

      <BkButton
        type="button"
        variant="flat"
        color="negative"
        :label="t('admin.projects.fields.removeAttachment')"
        :disable="locked"
        class="project-attachments-editor__remove"
        data-testid="attachment-remove"
        @click="removeRow(index)"
      />
    </div>

    <BkButton
      type="button"
      variant="outline"
      :label="t('admin.projects.fields.addAttachment')"
      :disable="locked || rows.length >= ATTACHMENT_MAX_ITEMS"
      data-testid="attachment-add"
      @click="addRow"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, useId } from "vue";
import { useI18n } from "vue-i18n";

import { BkButton, BkInput } from "@/components/bk";
import {
  createAttachmentRow,
  type AttachmentRow
} from "@/components/admin/attachmentRows";
import {
  ATTACHMENT_MAX_ITEMS,
  normalizeAttachments,
  type AttachmentValidationCode
} from "@/features/projects/attachmentRules";

/**
 * Rows come and go through `v-model`; the parent page owns persistence.
 *
 * WHY `normalizeAttachments` is the ONLY validator here (requirement 3): the
 * client rule and the database CHECK/RPC predicate are the same code path
 * (attachmentRules.ts), so the UI can never accept what the database would
 * refuse — nor refuse something it would accept. No local regex exists.
 * Each row is checked once in isolation (field-level rules) and once inside
 * the full set (duplicate pairs are a set property, and the shared rule
 * reports the repeated row's index).
 */
const rows = defineModel<AttachmentRow[]>({ required: true });

const props = defineProps<{
  /** While the page is saving (requirement 2: disable-while-saving). */
  disable?: boolean;
  /** The stored set could not be read; editing would risk a blind delete. */
  loadFailed?: boolean;
}>();

const { t } = useI18n();
const titleId = `${useId()}-attachments-editor-title`;
const hintId = `${useId()}-attachments-editor-hint`;

const locked = computed(
  () => props.disable === true || props.loadFailed === true
);

/**
 * WHY one message for every code: the committed i18n set (327017a) provides
 * the single `attachmentInvalid` string for this editor. Code-specific copy
 * would be a new UI string without a translated message, which AGENTS.md
 * rule 9 forbids — so the code only picks WHICH field lights up.
 */
const invalidMessage = computed(() =>
  t("admin.projects.fields.attachmentInvalid")
);

function fieldForCode(code: AttachmentValidationCode): "label" | "url" | null {
  switch (code) {
    case "empty-label":
    case "label-too-long":
      return "label";
    case "invalid-url":
    case "duplicate":
      return "url";
    case "too-many":
      // Set-level; unreachable through the UI because Add disables at the
      // shared maximum. The page's submit guard still refuses the write.
      return null;
  }
}

/** Row index → the one field that fails the shared rule. */
const failedFields = computed(() => {
  const byIndex = new Map<number, "label" | "url">();

  rows.value.forEach((row, index) => {
    const own = normalizeAttachments([row]);
    if (!own.ok) {
      const field = fieldForCode(own.code);
      if (field !== null) byIndex.set(index, field);
    }
  });

  // Duplicates only exist relative to the set; the shared rule names the
  // repeated row, which is the row the admin should fix.
  const whole = normalizeAttachments(rows.value);
  if (!whole.ok && whole.code === "duplicate" && whole.index !== undefined) {
    if (!byIndex.has(whole.index)) byIndex.set(whole.index, "url");
  }

  return byIndex;
});

function failedField(index: number): "label" | "url" | null {
  return failedFields.value.get(index) ?? null;
}

function updateRow(
  index: number,
  field: "label" | "url",
  // QInput's update event rides BkInput's attribute pass-through, so the
  // template handler sees the wide `unknown` model type; `String()` above
  // the field keeps text and number inputs interchangeable.
  value: unknown
): void {
  const current = rows.value[index];
  if (!current) return;
  const next = [...rows.value];
  next[index] = { ...current, [field]: String(value ?? "") };
  rows.value = next;
}

/** The first failing row's offending field, for the page's submit guard. */
function firstFailure(): { index: number; field: "label" | "url" } | null {
  const entry = failedFields.value.entries().next();
  return entry.done ? null : { index: entry.value[0], field: entry.value[1] };
}

/**
 * Quasar owns the native input ids, so the stable handle is the forwarded
 * `data-testid` (same seam the page uses for its own fields). The DOM order
 * equals the model order, so `nth(index)` addresses the right row.
 */
function focusRowIndex(index: number, field: "label" | "url"): void {
  document
    .querySelectorAll<HTMLElement>(`[data-testid="attachment-${field}"]`)
    .item(index)
    ?.focus();
}

function focusFirstInvalid(): void {
  const failure = firstFailure();
  if (failure) focusRowIndex(failure.index, failure.field);
}

function addRow(): void {
  rows.value = [...rows.value, createAttachmentRow()];
  // WHY focus moves: the pointer user's next action is typing in the new
  // row; the keyboard user must not hunt through the tab order for it.
  const index = rows.value.length - 1;
  void nextTick(() => focusRowIndex(index, "label"));
}

function removeRow(index: number): void {
  rows.value = rows.value.filter((_, row) => row !== index);
}

defineExpose({ focusFirstInvalid });
</script>

<style scoped lang="scss">
/*
  Density matches the existing form grid (`auto-fit` fields, 0.75–1rem gaps)
  so attachment rows read as part of the project form, not an embedded tool.
  Tokens only; no Quasar utility classes (T-049 §2).
*/
.project-attachments-editor {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem;
  border: 1px solid var(--color-border);
  border-radius: 0.5rem;
  background-color: var(--color-surface);
}

.project-attachments-editor__title {
  margin: 0;
  color: var(--color-text);
  font-size: 1.125rem;
  font-weight: 700;
}

.project-attachments-editor__hint,
.project-attachments-editor__empty,
.project-attachments-editor__notice {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}

.project-attachments-editor__notice {
  padding: 0.5rem 0.75rem;
  border-inline-start: 3px solid var(--color-danger);
  background-color: var(--color-surface-raised);
  color: var(--color-danger);
  font-weight: 600;
}

.project-attachments-editor__row {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) auto;
  align-items: center;
}

.project-attachments-editor__remove {
  min-height: 2.25rem;
}

/* 320 px and narrow admin columns: rows stack instead of squeezing fields
   below their readable width (WCAG 1.4.10 reflow). */
@media (max-width: 40rem) {
  .project-attachments-editor__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
