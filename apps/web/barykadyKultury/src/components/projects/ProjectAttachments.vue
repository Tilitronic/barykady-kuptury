<template>
  <!--
    WHY the whole section disappears on failure (requirement 1, deliberate
    design decision): attachments are SUPPLEMENTARY project material. The
    data module's only failure mode is `unavailable` (a database the visitor
    cannot reach or retry), and an error block below a perfectly readable
    project would turn a non-problem into an alarming one. Hiding the section
    keeps the page honest: nothing is promised, nothing is broken. The same
    "render nothing when empty" rule removes any placeholder heading.
  -->
  <section
    v-if="attachments.length > 0"
    class="project-attachments"
    :aria-labelledby="titleId"
  >
    <h2 :id="titleId" class="project-attachments__title">
      {{ t("projects.attachments.title") }}
    </h2>

    <ul class="project-attachments__list">
      <li
        v-for="attachment in attachments"
        :key="attachment.id"
        class="project-attachments__item"
      >
        <a
          class="project-attachments__link focus-ring"
          :href="attachment.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          <!--
            The external-link glyph is the visible affordance; it repeats
            nothing (aria-hidden) because the accessible name is the label
            plus the SR-only "opens in a new tab" suffix — the new-tab
            promise is never carried by colour or icon alone.
          -->
          <svg
            class="project-attachments__icon"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path
              d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"
            />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
          </svg>

          <span class="project-attachments__label">{{ attachment.label }}</span>

          <span class="project-attachments__new-tab sr-only">
            {{ t("content.opensInNewTab") }}
          </span>
        </a>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { inject, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";

import { SUPABASE_CLIENT_KEY } from "@/features/content/supabaseInjection";
import {
  listProjectAttachments,
  type ProjectAttachment
} from "@/features/projects/attachments";

/**
 * Public attachments section for one project (UI LANE, owner request).
 *
 * The component owns its own read so the "hide when empty" and "hide on
 * failure" rules live in exactly one place instead of being re-derived by
 * every host (detail page today; the admin preview can mount the same
 * component unchanged). `listProjectAttachments` is the ONLY data access —
 * rows arrive already ordered by `sort_order`/`created_at`, so nothing here
 * re-sorts, re-validates or re-filters (docs/architecture.md §3).
 */
const props = defineProps<{
  projectId: string;
}>();

const { t } = useI18n();
const titleId = `${useId()}-project-attachments-title`;

const supabase = inject(SUPABASE_CLIENT_KEY, null);
const attachments = ref<readonly ProjectAttachment[]>([]);

/**
 * Stale-response token: the detail page reuses this component when the route
 * switches to another project, and a slow first response must never land
 * after the newer one and show project A's links under project B.
 */
let requestToken = 0;

watch(
  () => props.projectId,
  async projectId => {
    const token = (requestToken += 1);
    // Reset first: switching projects must not flash the previous set.
    attachments.value = [];

    const result = await listProjectAttachments(supabase, projectId);
    // `unavailable`, `empty` and `loading` all keep the section hidden —
    // see the template note for WHY failures are silent here.
    if (token === requestToken) {
      attachments.value = result.kind === "ok" ? result.items : [];
    }
  },
  { immediate: true }
);
</script>

<style scoped lang="scss">
/*
  Tokens only (DESIGN_SYSTEM §5); no Quasar utility classes (T-049 §2). The
  list is deliberately plain — the links themselves are the content.
*/
.project-attachments {
  margin-block: 2.5rem 0;
}

.project-attachments__title {
  margin: 0 0 0.75rem;
  color: var(--color-text);
  font-size: var(--font-size-h3);
  font-weight: 700;
}

.project-attachments__list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.project-attachments__item {
  // Long Drive labels/URLs must wrap rather than push a horizontal scrollbar
  // at 320 px (WCAG 1.4.10).
  min-width: 0;
}

.project-attachments__link {
  display: inline-flex;
  align-items: baseline;
  gap: 0.5rem;
  min-width: 0;
  max-width: 100%;
  // 2.25rem square-target metric, the same ≥24 px minimum as the social
  // links and search controls (WCAG 2.5.8) — generous hit area without a
  // visible box around a text link.
  min-height: 2.25rem;
  padding-block: 0.375rem;
  padding-inline: 0.25rem;
  border-radius: 0.25rem;
  color: var(--color-link);
  text-decoration: underline;

  &:hover {
    text-decoration: none;
  }
}

.project-attachments__icon {
  // Self-align to the text line; the link box may be taller than the line.
  flex: 0 0 auto;
  align-self: center;
}

.project-attachments__label {
  min-width: 0;
  overflow-wrap: break-word;
}

.project-attachments__new-tab {
  flex: 0 0 auto;
}
</style>
