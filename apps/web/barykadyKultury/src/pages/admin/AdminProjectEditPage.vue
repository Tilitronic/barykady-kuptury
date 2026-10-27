<template>
  <!--
    T-027 — project create/edit (`/:locale/admin/projects/new` and `/:locale/admin/projects/:id`).

    Contract notes:
      * every mutation goes through `features/admin/projects` — this page never
        builds a query (T-027 review gate, docs/architecture.md §3);
      * NO optimistic UI: a status change is only reflected after the awaited
        mutation resolves and the row is re-read (docs/PRODUCT_REQUIREMENTS.md §6);
      * validation runs at the trust boundary (the form) and again in the
        database (RLS + constraints), and every failure is recoverable;
      * per-locale completeness is visible while editing (T-031 reuses it).
  -->
  <div class="admin-project-edit">
    <p class="admin-project-edit__back">
      <RouterLink
        :to="listPath"
        class="admin-project-edit__back-link focus-ring"
      >
        {{ t("admin.projects.actions.back") }}
      </RouterLink>
    </p>

    <p v-if="loading" class="admin-project-edit__state" role="status">
      {{ t("content.loading") }}
    </p>

    <BkBanner
      v-else-if="loadError !== null"
      class="admin-project-edit__banner"
      rounded
      role="status"
      aria-live="polite"
      data-testid="project-load-error"
    >
      {{ loadErrorMessage }}
    </BkBanner>

    <AdminSubmitShell
      v-else
      mode="project"
      submit-mode
      class="admin-project-edit__form"
      :heading="
        isNew ? t('admin.projects.newProject') : t('admin.projects.heading')
      "
      @submit="submit('save')"
    >
      <!-- ── Root fields ─────────────────────────────────────────────────── -->
      <div class="admin-project-edit__grid">
        <BkInput
          v-model="values.slug"
          :label="t('admin.projects.fields.slug')"
          :hint="t('admin.projects.fields.slugHint')"
          :error="errors.slug !== null"
          :error-message="slugErrorText"
          data-testid="project-slug"
        />

        <BkSelect
          v-model="values.status"
          :options="statusOptions"
          emit-value
          map-options
          :label="t('admin.projects.fields.status')"
          data-testid="project-status"
        />

        <BkInput
          v-model="values.startDate"
          type="date"
          :label="t('admin.projects.fields.startDate')"
          :error="errors.startDate !== null"
          :error-message="t('admin.projects.errors.startDateInvalid')"
          data-testid="project-start-date"
        />

        <BkInput
          v-model="values.endDate"
          type="date"
          :label="t('admin.projects.fields.endDate')"
          :error="errors.endDate !== null"
          :error-message="t('admin.projects.errors.endDateBeforeStart')"
          data-testid="project-end-date"
        />
      </div>

      <div class="admin-project-edit__featured">
        <BkCheckbox
          v-model="values.featured"
          :label="t('admin.projects.fields.featured')"
          data-testid="project-featured"
        />
        <p class="admin-project-edit__hint">
          {{ t("admin.projects.fields.featuredHint") }}
        </p>
      </div>

      <template #project-extra>
        <div class="admin-project-edit__cover">
          <BkFile
            :model-value="coverFile"
            for="project-cover"
            :label="t('admin.projects.fields.cover')"
            accept="image/png,image/jpeg,image/webp"
            data-testid="project-cover"
            @update:model-value="onCoverChange"
            @rejected="onCoverRejected"
          />
          <p class="admin-project-edit__hint">
            {{ t("admin.projects.fields.coverHint") }}
          </p>
          <p v-if="coverName !== ''" class="admin-project-edit__hint">
            {{ t("admin.projects.fields.coverSelected", { name: coverName }) }}
          </p>
          <p
            v-else-if="values.coverPath !== null"
            class="admin-project-edit__hint"
          >
            {{ t("admin.projects.fields.coverCurrent") }}
          </p>
        </div>

        <!--
          Attachment editor directly under the cover field (requirement 2).
          Rows live here, not in `values`: the set is saved as its own atomic
          RPC AFTER the project row, so the project form validation never has
          to know about it (and vice versa).
        -->
        <ProjectAttachmentsEditor
          ref="attachmentsEditor"
          v-model="attachmentRows"
          class="admin-project-edit__attachments"
          :disable="pending !== null"
          :load-failed="attachmentsLoadFailed"
        />
      </template>

      <!-- ── Per-locale tabs ─────────────────────────────────────────────── -->
      <div class="admin-project-edit__tabs">
        <h2 class="admin-project-edit__section-title">
          {{ t("admin.projects.tabs.label") }}
        </h2>

        <!--
          T-049 — keyboard interaction is BkTabs's contract now. The ids are
          spelled out because the project E2E suite addresses
          `project-tab-*` / `project-panel-*` (BkTab would otherwise link to a
          `bk-tab-panel-*` id).
        -->
        <BkTabs
          class="admin-project-edit__tablist"
          :model-value="activeLocale"
          :aria-label="t('admin.projects.tabs.label')"
          @update:model-value="onLocaleSelect"
        >
          <BkTab
            v-for="locale in SUPPORTED_LOCALES"
            :id="`project-tab-${locale}`"
            :key="locale"
            :name="locale"
            :aria-controls="`project-panel-${locale}`"
            :data-testid="`project-tab-${locale}`"
            class="admin-project-edit__tab focus-ring"
            :class="{
              'admin-project-edit__tab--active': activeLocale === locale
            }"
          >
            {{ t(`admin.projects.tabs.${locale}`) }}
            <TranslationStatus
              class="admin-project-edit__tab-state"
              :entry="completenessByLocale[locale]"
              :labels="PROJECT_COMPLETENESS_LABELS"
            />
          </BkTab>
        </BkTabs>

        <!--
          One panel bound to the active locale: only the active panel exists in
          the document, so hidden translations cannot become stray tab stops.
        -->
        <BkTabPanels :model-value="activeLocale">
          <BkTabPanel
            :id="`project-panel-${activeLocale}`"
            :key="activeLocale"
            :name="activeLocale"
            :aria-labelledby="`project-tab-${activeLocale}`"
            class="admin-project-edit__panel"
          >
            <BkInput
              v-model="activeTranslation.title"
              :label="t('admin.projects.translation.title')"
              :error="translationError('title')"
              :error-message="
                t('admin.projects.errors.translationTitleRequired')
              "
              data-testid="project-title"
            />

            <BkInput
              v-model="activeTranslation.summary"
              type="textarea"
              autogrow
              :label="t('admin.projects.translation.summary')"
              data-testid="project-summary"
            />

            <BkInput
              v-model="activeTranslation.body"
              type="textarea"
              autogrow
              :label="t('admin.projects.translation.body')"
              :hint="t('admin.projects.translation.bodyHint')"
              data-testid="project-body"
            />
          </BkTabPanel>
        </BkTabPanels>
      </div>

      <!-- ── Actions ─────────────────────────────────────────────────────── -->
      <div class="admin-project-edit__actions">
        <BkButton
          type="submit"
          :label="
            pending === 'save'
              ? t('admin.projects.actions.saving')
              : t('admin.projects.actions.save')
          "
          :loading="pending === 'save'"
          :disable="pending !== null"
          data-testid="project-save"
        />

        <BkButton
          v-if="values.status !== 'published'"
          variant="outline"
          :label="
            pending === 'publish'
              ? t('admin.projects.actions.publishing')
              : t('admin.projects.actions.publish')
          "
          :disable="pending !== null"
          data-testid="project-publish"
          @click="submit('publish')"
        />
        <BkButton
          v-else
          variant="outline"
          :label="
            pending === 'unpublish'
              ? t('admin.projects.actions.unpublishing')
              : t('admin.projects.actions.unpublish')
          "
          :disable="pending !== null"
          data-testid="project-unpublish"
          @click="unpublish"
        />

        <BkButton
          v-if="values.status !== 'archived'"
          variant="flat"
          :label="
            pending === 'archive'
              ? t('admin.projects.actions.archiving')
              : t('admin.projects.actions.archive')
          "
          :disable="pending !== null || isNew"
          data-testid="project-archive"
          @click="archive"
        />

        <BkButton
          v-if="!isNew"
          variant="flat"
          :label="t('admin.projects.actions.preview')"
          :disable="pending !== null"
          data-testid="project-preview"
          @click="openPreview"
        />

        <BkButton
          v-if="!isNew"
          variant="flat"
          :label="
            pending === 'delete'
              ? t('admin.projects.actions.deleting')
              : t('admin.projects.actions.delete')
          "
          :disable="pending !== null"
          data-testid="project-delete"
          @click="openDeleteDialog"
        />
      </div>

      <!--
        Single polite live region for the mutation outcome. It persists in the
        DOM so the first announcement is reliable and the text (never color
        alone) carries the meaning (DESIGN_SYSTEM.md §6).
      -->
      <p
        class="admin-project-edit__status"
        :class="{
          'admin-project-edit__status--error': statusKind === 'error',
          'admin-project-edit__status--success': statusKind === 'success'
        }"
        role="status"
        aria-live="polite"
        data-testid="project-status-message"
      >
        {{ statusMessage }}
      </p>
    </AdminSubmitShell>

    <BkConfirmDialog
      v-model="deleteOpen"
      :title="t('admin.projects.deleteDialog.title')"
      :message="t('admin.projects.deleteDialog.message')"
      :confirm-label="t('admin.projects.deleteDialog.confirm')"
      :cancel-label="t('admin.projects.actions.cancel')"
      danger
      @confirm="confirmDelete"
    />
  </div>
</template>

<script setup lang="ts">
import type { SupabaseClient } from "@supabase/supabase-js";
import { computed, inject, nextTick, onMounted, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";

import AdminSubmitShell from "@/components/admin/AdminSubmitShell.vue";
import ProjectAttachmentsEditor from "@/components/admin/ProjectAttachmentsEditor.vue";
import {
  attachmentFingerprint,
  createAttachmentRow,
  type AttachmentRow
} from "@/components/admin/attachmentRows";
import TranslationStatus from "@/components/admin/TranslationStatus.vue";
import {
  BkBanner,
  BkButton,
  BkCheckbox,
  BkConfirmDialog,
  BkFile,
  BkInput,
  BkSelect,
  BkTab,
  BkTabPanel,
  BkTabPanels,
  BkTabs
} from "@/components/bk";
import type { TabName } from "@/components/bk/tabWiring";
import {
  archiveProject,
  deleteProject,
  fetchAdminProject,
  publishProject,
  saveProject,
  unpublishProject,
  type AdminProject
} from "@/features/admin/projects/api";
import { setProjectAttachments } from "@/features/admin/projects/attachmentsApi";
import { PROJECT_COMPLETENESS_LABELS } from "@/features/admin/projects/completeness";
import type { LocaleCompleteness } from "@/features/admin/shared/completeness";
import {
  emptyProjectForm,
  hasFormErrors,
  translationCompleteness,
  validateProjectForm,
  type ProjectFormErrors,
  type ProjectFormValues
} from "@/features/admin/projects/projectForm";
import { normalizeAttachments } from "@/features/projects/attachmentRules";
import { listProjectAttachments } from "@/features/projects/attachments";
import { SUPABASE_CLIENT_KEY } from "@/features/content/supabaseInjection";
import { PUBLIC_MEDIA_BUCKET } from "@/features/files/buckets";
import { useUpload } from "@/features/files/useUpload";
import {
  DEFAULT_LOCALE,
  isLocale,
  SUPPORTED_LOCALES,
  type Locale
} from "@/features/i18n/locales";
import type { Database } from "@/types/database.types";

/**
 * The editor.
 *
 * Status is a first-class field *and* has explicit lifecycle actions: "Save"
 * persists the selected status (running the publish gate when that status is
 * published), while Publish/Unpublish/Archive are single-purpose transitions.
 * A published project can never be saved without a complete fallback locale —
 * the same rule the public read path relies on.
 */
const props = defineProps<{
  supabase?: SupabaseClient<Database> | null;
}>();

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const injected = inject(SUPABASE_CLIENT_KEY, null);
const client = computed(() => props.supabase ?? injected);

const currentLocale = computed<Locale>(() => {
  const { locale } = route.params as { locale?: unknown };
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});

const projectId = computed<string | null>(() => {
  const { id } = route.params as { id?: unknown };
  return typeof id === "string" && id !== "new" ? id : null;
});

const isNew = computed(() => projectId.value === null);

const values = ref<ProjectFormValues>(emptyProjectForm());
const errors = ref<ProjectFormErrors>(
  validateProjectForm(emptyProjectForm(), { mode: "draft" })
);
const existing = ref<AdminProject | null>(null);
const activeLocale = ref<Locale>(currentLocale.value);
const coverFile = ref<File | null>(null);
// A rejected pick never reaches `coverFile` (QFile enforces `accept` before
// emitting), so the form remembers it to keep the save from silently dropping
// the file the user just chose.
const coverRejected = ref(false);
const deleteOpen = ref(false);

/**
 * The editable attachment set plus the fingerprint of the set as it was
 * READ from the server. A save writes only when the two differ:
 * `set_project_attachments_v1` is an atomic full replacement, so sending an
 * unchanged set is a pointless write — and sending anything at all over an
 * unknown baseline could delete links the admin never saw (hence
 * `attachmentsLoadFailed` also skips the write entirely).
 */
const attachmentRows = ref<AttachmentRow[]>([]);
const attachmentBaseline = ref(attachmentFingerprint([]));
const attachmentsLoadFailed = ref(false);
const attachmentsEditor = ref<InstanceType<
  typeof ProjectAttachmentsEditor
> | null>(null);

/**
 * Shared T-029 upload seam. Cover uploads previously lived in
 * `features/admin/projects/api`; the composable is now the single
 * validate → upload → cleanup implementation for covers, portraits,
 * and documents.
 */
const coverUpload = useUpload({
  supabase: client,
  bucket: PUBLIC_MEDIA_BUCKET,
  folder: "projects",
  accept: "image"
});

const loading = ref(true);
const loadError = ref<"not-found" | "unavailable" | "failed" | null>(null);
const pending = ref<
  "save" | "publish" | "unpublish" | "archive" | "delete" | null
>(null);
const statusMessage = ref("");
const statusKind = ref<"success" | "error" | null>(null);

const listPath = computed(() => `/${currentLocale.value}/admin/projects`);
const previewPath = computed(
  () =>
    `/${currentLocale.value}/admin/projects/${projectId.value ?? ""}/preview`
);

const activeTranslation = computed(
  () => values.value.translations[activeLocale.value]
);

const completeness = computed(() => translationCompleteness(values.value));

/** Shared presentation component expects a locale-keyed map. */
const completenessByLocale = computed(
  () =>
    Object.fromEntries(
      completeness.value.map(entry => [entry.locale, entry])
    ) as Record<Locale, LocaleCompleteness>
);

const statusOptions = computed(() =>
  (["draft", "published", "archived"] as const).map(status => ({
    label: t(`admin.projects.statuses.${status}`),
    value: status
  }))
);

const loadErrorMessage = computed(() => {
  switch (loadError.value) {
    case "not-found":
      return t("admin.projects.errors.notFound");
    case "unavailable":
      return t("admin.projects.errors.unavailable");
    default:
      return t("admin.projects.errors.loadFailed");
  }
});

const slugErrorText = computed(() => {
  switch (errors.value.slug) {
    case "required":
      return t("admin.projects.errors.slugRequired");
    case "format":
      return t("admin.projects.errors.slugFormat");
    case "duplicate":
      return t("admin.projects.errors.slugDuplicate");
    default:
      return "";
  }
});

const coverName = computed(() => coverFile.value?.name ?? "");

function toFormValues(project: AdminProject): ProjectFormValues {
  return {
    slug: project.slug,
    status: project.status,
    featured: project.featured,
    startDate: project.startDate ?? "",
    endDate: project.endDate ?? "",
    coverPath: project.coverPath,
    translations: Object.fromEntries(
      SUPPORTED_LOCALES.map(locale => [
        locale,
        { ...project.translations[locale] }
      ])
    ) as ProjectFormValues["translations"]
  };
}

function translationError(field: "title"): boolean {
  return errors.value.translations[activeLocale.value]?.[field] === "required";
}

function setStatusMessage(message: string, kind: "success" | "error"): void {
  statusMessage.value = message;
  statusKind.value = kind;
}

async function load(): Promise<void> {
  loading.value = true;
  loadError.value = null;

  if (client.value === null) {
    loadError.value = "unavailable";
    loading.value = false;
    return;
  }

  if (isNew.value) {
    values.value = emptyProjectForm();
    coverRejected.value = false;
    await loadAttachments(null);
    loading.value = false;
    return;
  }

  const result = await fetchAdminProject(client.value, projectId.value ?? "");
  if (!result.ok) {
    loadError.value = result.code;
    loading.value = false;
    return;
  }

  existing.value = result.project;
  values.value = toFormValues(result.project);
  coverRejected.value = false;
  await loadAttachments(projectId.value);
  loading.value = false;
}

/**
 * WHY attachments load separately from the project row: the project read is
 * the editor's contract, the attachment set is supplementary. A failed read
 * must not break project editing — it only locks the attachment editor,
 * because replacing an unknown set via the atomic RPC could silently delete
 * links the admin never saw. The admin RLS policy (select_admin) reads draft
 * projects too, so the same public data module serves both surfaces.
 */
async function loadAttachments(id: string | null): Promise<void> {
  if (id === null) {
    attachmentRows.value = [];
    attachmentsLoadFailed.value = false;
    attachmentBaseline.value = attachmentFingerprint([]);
    return;
  }

  const result = await listProjectAttachments(client.value, id);
  if (result.kind === "unavailable") {
    attachmentRows.value = [];
    attachmentsLoadFailed.value = true;
    attachmentBaseline.value = attachmentFingerprint([]);
    return;
  }

  const items = result.kind === "ok" ? result.items : [];
  attachmentRows.value = items.map(item =>
    createAttachmentRow(item.label, item.url)
  );
  attachmentsLoadFailed.value = false;
  attachmentBaseline.value = attachmentFingerprint(attachmentRows.value);
}

function onCoverChange(value: File | FileList | File[] | null): void {
  // QFile's single-file mode emits the `File` itself (not a DOM change event).
  // The union is the wrapper's public model type, so the page narrows here
  // rather than casting; a FileList/array only occurs in multiple mode, which
  // this form never enables. The upload module still receives a real File.
  coverFile.value = value instanceof File ? value : null;
  coverRejected.value = false;
}

/**
 * WHY the rejected event is mapped here: QFile validates `accept` before it
 * emits a model value, so an unsupported pick would otherwise vanish without
 * feedback. The message is the same one the upload seam uses for a non-image,
 * which keeps the user-facing contract identical to the pre-QFile input.
 */
function onCoverRejected(): void {
  coverRejected.value = true;
  setStatusMessage(t("admin.projects.errors.notAnImage"), "error");
}

/**
 * BkTabs reports a generic tab name; the editor only accepts a supported
 * locale, so the guard keeps `activeLocale` inside its domain type instead of
 * casting the seam's wider contract.
 */
function onLocaleSelect(value: TabName): void {
  if (isLocale(value)) activeLocale.value = value;
}

/**
 * Focus a field by its `data-testid`. Quasar owns the native input id, so the
 * stable hook the app and its E2E tests share is the test id (the same one the
 * `BkInput` wrappers forward to the real control).
 */
function focusField(testId: string): void {
  document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus();
}

/** Moves the keyboard to the first problem instead of leaving it on the button. */
function focusFirstError(): void {
  if (errors.value.slug !== null) {
    focusField("project-slug");
    return;
  }
  if (errors.value.startDate !== null) {
    focusField("project-start-date");
    return;
  }
  if (errors.value.endDate !== null) {
    focusField("project-end-date");
    return;
  }

  const locale = SUPPORTED_LOCALES.find(
    candidate => errors.value.translations[candidate]?.title === "required"
  );
  if (locale) {
    activeLocale.value = locale;
    void nextTick(() => {
      focusField("project-title");
    });
  }
}

/**
 * Save or publish. Publishing is deliberately two awaited steps (persist the
 * content, then flip the lifecycle) so a failure between them leaves a valid
 * draft rather than a half-published row — and the user sees exactly which
 * step failed.
 */
async function submit(kind: "save" | "publish"): Promise<void> {
  // A rejected pick is an error the user must resolve; saving around it would
  // persist the project without the cover they just chose.
  if (coverRejected.value) {
    setStatusMessage(t("admin.projects.errors.notAnImage"), "error");
    return;
  }

  setStatusMessage("", "success");
  statusKind.value = null;

  if (client.value === null) {
    setStatusMessage(t("admin.projects.errors.unavailable"), "error");
    return;
  }

  const mode =
    kind === "publish" || values.value.status === "published"
      ? "publish"
      : "draft";

  errors.value = validateProjectForm(values.value, {
    mode,
    currentProjectId: projectId.value
  });

  if (hasFormErrors(errors.value)) {
    setStatusMessage(
      errors.value.publish === "fallback-incomplete"
        ? t("admin.projects.errors.publishFallbackIncomplete")
        : t("admin.projects.errors.saveFailed"),
      "error"
    );
    focusFirstError();
    return;
  }

  // WHY the attachment set is checked BEFORE any write: the shared rule
  // module (attachmentRules) is the only validator — the same code path the
  // RPC enforces — so a row the database would refuse never opens a save
  // that strands half the work. The editor highlights the offending field
  // live; this gate just refuses the submit and moves focus there.
  const attachmentCheck = normalizeAttachments(attachmentRows.value);
  if (!attachmentCheck.ok) {
    setStatusMessage(t("admin.projects.fields.attachmentInvalid"), "error");
    attachmentsEditor.value?.focusFirstInvalid();
    return;
  }

  pending.value = kind;

  try {
    const previousCover = values.value.coverPath;
    let uploadedCover: string | null = null;

    if (coverFile.value !== null) {
      const upload = await coverUpload.upload(coverFile.value);
      if (!upload.ok) {
        setStatusMessage(
          upload.code === "not-an-image"
            ? t("admin.projects.errors.notAnImage")
            : t("admin.projects.errors.uploadFailed"),
          "error"
        );
        return;
      }
      uploadedCover = upload.path;
      values.value.coverPath = upload.path;
    }

    // Publish only after the content write succeeds; keep an already-published
    // row published so a content edit never briefly unpublishes it.
    const saveStatus =
      kind === "publish"
        ? values.value.status === "published"
          ? "published"
          : "draft"
        : values.value.status;

    const saved = await saveProject(
      client.value,
      { ...values.value, status: saveStatus },
      {
        id: projectId.value,
        existingFeaturedRank: existing.value?.featuredRank ?? null,
        existingPublishedAt: existing.value?.publishedAt ?? null
      }
    );

    if (!saved.ok) {
      errors.value = {
        ...errors.value,
        slug: saved.code === "duplicate-slug" ? "duplicate" : errors.value.slug
      };
      setStatusMessage(
        saved.code === "duplicate-slug"
          ? t("admin.projects.errors.slugDuplicate")
          : t("admin.projects.errors.saveFailed"),
        "error"
      );
      if (saved.code === "duplicate-slug") focusFirstError();
      // Never leave a just-uploaded cover orphaned by a failed row write.
      if (uploadedCover !== null) await coverUpload.remove(uploadedCover);
      return;
    }

    // A replaced cover is unreachable once the row points at the new object.
    if (uploadedCover !== null && previousCover !== null) {
      await coverUpload.remove(previousCover);
    }

    // WHY attachments save AFTER the project row: a brand-new project has no
    // id until `saveProject` resolves, and the attachment RPC replaces the
    // set FOR that id — so this ordering is forced by the data model, not a
    // style choice. The write is skipped when the set is unchanged (atomic
    // full replacement of identical rows would be a pointless write), and it
    // runs BEFORE any publish flip so a failed attachment save can never
    // leave a half-intended project public without the links just edited.
    if (
      !attachmentsLoadFailed.value &&
      attachmentFingerprint(attachmentRows.value) !== attachmentBaseline.value
    ) {
      const attached = await setProjectAttachments(
        client.value,
        saved.id,
        attachmentRows.value
      );
      if (!attached.ok) {
        // The project row IS persisted; for a new project the editor must
        // still move onto that id, or the next Save would CREATE A SECOND
        // project instead of retrying this one's attachments.
        if (isNew.value) {
          await router.replace(
            `/${currentLocale.value}/admin/projects/${saved.id}`
          );
        }
        // WHY the form does not show "saved": the attachment half failed, so
        // claiming full success would be a fake state. The committed i18n
        // vocabulary (327017a) carries no attachments-specific save-failure
        // copy, so a rejected payload maps to the field guidance and a
        // transport failure to the closest existing save error — the
        // smallest safe choice, and the retry is harmless because both the
        // project save and the attachment RPC are idempotent replacements.
        setStatusMessage(
          attached.code === "invalid"
            ? t("admin.projects.fields.attachmentInvalid")
            : t("admin.projects.errors.saveFailed"),
          "error"
        );
        return;
      }
    }

    if (kind === "publish") {
      const published = await publishProject(client.value, saved.id);
      if (!published.ok) {
        setStatusMessage(t("admin.projects.errors.saveFailed"), "error");
        return;
      }
    }

    if (isNew.value) {
      await router.replace(
        `/${currentLocale.value}/admin/projects/${saved.id}`
      );
    }

    await load();
    setStatusMessage(
      kind === "publish"
        ? t("admin.projects.messages.published")
        : t("admin.projects.messages.draftSaved"),
      "success"
    );
  } finally {
    pending.value = null;
  }
}

async function unpublish(): Promise<void> {
  if (client.value === null || projectId.value === null) return;
  pending.value = "unpublish";
  try {
    const result = await unpublishProject(client.value, projectId.value);
    if (!result.ok) {
      setStatusMessage(t("admin.projects.errors.saveFailed"), "error");
      return;
    }
    await load();
    setStatusMessage(t("admin.projects.messages.unpublished"), "success");
  } finally {
    pending.value = null;
  }
}

async function archive(): Promise<void> {
  if (client.value === null || projectId.value === null) return;
  pending.value = "archive";
  try {
    const result = await archiveProject(client.value, projectId.value);
    if (!result.ok) {
      setStatusMessage(t("admin.projects.errors.saveFailed"), "error");
      return;
    }
    await load();
    setStatusMessage(t("admin.projects.messages.archived"), "success");
  } finally {
    pending.value = null;
  }
}

/**
 * Opens the confirmation and makes the trigger the focus-return target.
 *
 * Quasar's QBtn does not always take focus on click, so relying on
 * `document.activeElement` would sometimes return focus to `<body>`. Focusing
 * the trigger explicitly makes the restore deterministic (and matches the
 * keyboard flow, where the trigger is already focused).
 */
function openDeleteDialog(): void {
  focusField("project-delete");
  deleteOpen.value = true;
}

async function confirmDelete(): Promise<void> {
  if (client.value === null || projectId.value === null) return;
  pending.value = "delete";
  try {
    const result = await deleteProject(client.value, projectId.value);
    if (!result.ok) {
      setStatusMessage(t("admin.projects.errors.deleteFailed"), "error");
      return;
    }
    await router.push(listPath.value);
  } finally {
    pending.value = null;
  }
}

async function openPreview(): Promise<void> {
  await router.push(previewPath.value);
}

onMounted(load);
</script>

<style scoped>
.admin-project-edit__back {
  margin: 0 0 1rem;
  font-size: var(--font-size-small);
}

.admin-project-edit__back-link {
  color: var(--color-link);
  text-decoration: none;
}

.admin-project-edit__back-link:hover {
  text-decoration: underline;
}

.admin-project-edit__heading {
  margin: 0 0 1.5rem;
  font-size: var(--font-size-h2);
  font-weight: 700;
}

.admin-project-edit__state {
  color: var(--color-text-muted);
}

.admin-project-edit__banner {
  padding: 0.75rem 1rem;
  border: 1px solid var(--color-danger);
  border-radius: 0.375rem;
  background: var(--color-surface-raised);
  color: var(--color-danger);
  font-weight: 600;
}

.admin-project-edit__form {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.admin-project-edit__grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
}

.admin-project-edit__hint {
  margin: 0.25rem 0 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}

/* Separates the attachment editor from the cover block inside the shell's
   extra slot (the slot itself is a plain wrapper with no rhythm of its own). */
.admin-project-edit__attachments {
  margin-block-start: 1rem;
}

.admin-project-edit__section-title {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
  font-weight: 700;
}

.admin-project-edit__tablist {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  border-bottom: 1px solid var(--color-border);
}

.admin-project-edit__tab {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: 0.5rem 0.875rem;
  border: none;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

/* Active tab: a thick underline in addition to the label — never color alone. */
.admin-project-edit__tab--active {
  border-bottom-color: var(--color-accent);
}

.admin-project-edit__tab-state {
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
  font-weight: 400;
}

.admin-project-edit__panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-top: 1.25rem;
  outline: none;
}

.admin-project-edit__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.admin-project-edit__status {
  margin: 0;
  min-height: 1.25em;
  font-weight: 600;
}

.admin-project-edit__status--error {
  color: var(--color-danger);
}

.admin-project-edit__status--success {
  color: var(--color-success);
}
</style>
