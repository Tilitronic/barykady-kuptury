<template>
  <div class="projects-page">
    <!--
      One rail contract with About (AreaRailLayout): the TOC docks at the
      viewport edge, the content column stays centered at the shell's width.
    -->
    <AreaRailLayout column-class="projects-page__column">
      <template #toc>
        <!-- Loading keeps PageToc's skeleton so the rail reserves its
             column; empty/unavailable have nothing to list, so no TOC. -->
        <PageToc
          v-if="showToc"
          class="projects-page__rail"
          :items="tocItems"
          :ariaLabel="t('toc.onThisPage')"
        />
      </template>

      <h1 class="projects-page__title">{{ t("projects.title") }}</h1>

      <div
        v-if="projectsResult.kind === 'loading'"
        class="projects-page__state"
        role="status"
      >
        {{ t("content.loading") }}
      </div>
      <div
        v-else-if="projectsResult.kind === 'empty'"
        class="projects-page__state"
      >
        {{ t("projects.empty") }}
      </div>
      <div
        v-else-if="projectsResult.kind === 'unavailable'"
        class="projects-page__state"
      >
        {{ t("content.unavailable") }}
      </div>
      <!--
        One flat list (owner model, 2026-10-27): pinned projects first, each
        marked "Pinned", then every other published project newest-first. The
        former #featured/#all sections are gone; their anchors survive as
        compatibility targets (see `deepLinkHash`).
      -->
      <div v-else class="projects-page__content">
        <ul id="all" class="projects-grid" data-testid="projects-list">
          <ProjectCard
            v-for="project in orderedProjects"
            :id="projectAnchorId(project)"
            :key="project.id"
            :project="project"
            :href="detailPath(project)"
            :locale="currentLocale"
            :pinned="project.featuredRank !== null"
          />
        </ul>
      </div>
    </AreaRailLayout>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";

import AreaRailLayout from "@/components/layout/AreaRailLayout.vue";
import PageToc from "@/components/navigation/PageToc.vue";
import type { TocItem } from "@/components/navigation/PageToc.vue";
import ProjectCard from "@/components/projects/ProjectCard.vue";
import {
  useProjects,
  type ProjectSummaryView
} from "@/features/projects/useProjects";
import { pinnedThenRecent } from "@/features/projects/ordering";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/features/i18n/locales";
import { watchDeepLink } from "@/shared/content/deepLink";

/**
 * Projects listing (T-019; flat model by the owner's 2026-10-27 pass).
 *
 * Published projects only, drafts excluded by RLS and again by the data-access
 * mapping (docs/PRODUCT_REQUIREMENTS.md §8). Cards link with the canonical
 * slug under the rendering text's owning locale prefix (D-24): strict detail
 * resolution only resolves a locale that has a translation, so English
 * fallback rows link under /en while same-locale rows stay on the active
 * prefix. PublicLayout provides the shell.
 */
const { t } = useI18n();
const route = useRoute();

const currentLocale = computed<Locale>(() => {
  const { locale } = route.params as { locale?: unknown };
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});

const { projectsResult } = useProjects(currentLocale);

const projects = computed<readonly ProjectSummaryView[]>(() =>
  projectsResult.value.kind === "ok" ? projectsResult.value.items : []
);

/**
 * Owner ordering: pinned projects first (featured_rank ascending — the admin's
 * explicit order), then every other published project newest-first. "Newest"
 * means the project's real-world start date; when it has none, published_at
 * is the only meaningful fallback (updated_at tracks edits, not publication).
 * The pure rule lives in `pinnedThenRecent` so it is testable without a page.
 */
const orderedProjects = computed(() => pinnedThenRecent(projects.value));

/**
 * Flat TOC: one entry per project, in the same order as the cards. No section
 * headings and no `level` — PageToc keeps its flat area-page rendering.
 */
const tocItems = computed<readonly TocItem[]>(() =>
  orderedProjects.value.map(project => ({
    id: projectAnchorId(project),
    label: project.title
  }))
);

/**
 * Loading shows PageToc's skeleton (the rail reserves its column); an empty
 * or unavailable listing has no anchors, so the TOC is omitted rather than
 * leaving a permanent skeleton that reads as "still loading".
 */
const showToc = computed(
  () => projectsResult.value.kind === "loading" || tocItems.value.length > 0
);

/**
 * One stable anchor per card. The slug is canonical across locales (D-24),
 * so the id survives a language switch. A project appears exactly once on the
 * flat list, so a single prefix is enough — unlike the old sectioned page,
 * where the same slug appeared under both #featured and #all.
 */
function projectAnchorId(project: ProjectSummaryView): string {
  return `project-${project.slug}`;
}

/**
 * Backwards-compatible section deep links. The old page exposed `#featured`
 * and `#all`; header search still links to both. `#all` is the list itself
 * (every project lives there), and `#featured` resolves to the first pinned
 * card so the "featured projects" result lands on pinned work instead of the
 * page top. New TOC links use the project anchors above.
 */
const deepLinkHash = computed(() => {
  if (route.hash === "#featured") {
    const firstPinned = orderedProjects.value.find(
      project => project.featuredRank !== null
    );
    return firstPinned ? `#${projectAnchorId(firstPinned)}` : "#all";
  }
  return route.hash;
});

watchDeepLink({
  hash: () => deepLinkHash.value,
  isReady: () => projectsResult.value.kind !== "loading"
});

function detailPath(project: ProjectSummaryView): string {
  // Owning-locale rule: the slug stays canonical, but the prefix follows the
  // language whose text is actually rendered. Without this an English fallback
  // card on /pl would link to a /pl detail that strict resolution 404s.
  const owningLocale = project.isFallback
    ? DEFAULT_LOCALE
    : currentLocale.value;
  return `/${owningLocale}/projects/${project.slug}`;
}
</script>

<style scoped>
.projects-page__title {
  max-width: 65ch;
  margin: 0 0 1.5rem;
}

.projects-page__state {
  max-width: 65ch;
  margin: 0;
  color: var(--color-text-muted);
}

.projects-page__content {
  min-width: 0;
}

/**
 * Fluid grid: one column on a 320 px phone (the `min(100%, 20rem)` floor
 * prevents horizontal overflow), two to three columns on wider containers.
 */
.projects-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
  gap: 2rem 1.5rem;
  max-width: 75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
