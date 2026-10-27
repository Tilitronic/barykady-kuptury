<template>
  <!--
    About — one consolidated page (T-039, D-25): Mission / History / Values /
    Aims parsed from the authored body, plus inline Team and Documents
    sections, all navigable through the sticky PageToc. The old `/about/team`
    and `/about/documents` list routes redirect to `#team` / `#documents`;
    the reader route stays canonical.

    Section id contract: positional ids from `shared/content/sections.ts`
    (1st `## ` → mission, 2nd → history, 3rd → values, 4th → aims, overflow
    → section-<n>), stable across locales because the body is localized and
    the ORDER is the shared contract. Headings render as plain-text h2s —
    authored inline markup inside a heading degrades to text by design.
  -->
  <div class="about-page">
    <!--
      The rail geometry lives in AreaRailLayout (shared with Projects), so
      the two area pages cannot drift: full-bleed [rail][column][mirror] at
      ≥1024 px, in-flow disclosure below, one anchor offset contract.
    -->
    <AreaRailLayout column-class="about-page__column">
      <template #toc>
        <PageToc
          class="about-page__rail"
          :items="tocItems"
          :ariaLabel="t('toc.onThisPage')"
        />
      </template>

      <h1 class="about-page__title">{{ pageTitle }}</h1>

      <div class="about-page__content">
        <div
          v-if="result.kind === 'loading'"
          class="about-page__state"
          role="status"
        >
          {{ t("content.loading") }}
        </div>
        <div v-else-if="result.kind === 'empty'" class="about-page__state">
          {{ t("content.empty") }}
        </div>
        <div
          v-else-if="result.kind === 'unavailable'"
          class="about-page__state"
        >
          {{ t("content.unavailable") }}
        </div>
        <!--
          T-028: the same body component the admin preview renders. The page
          keeps the title/TOC; the component owns the sanitized body and the
          fallback note so preview and public can never drift.
        -->
        <SitePageBody
          v-else-if="page"
          :body="page.body ?? ''"
          :locale="currentLocale"
          :is-fallback="page.isFallback"
        />

        <!-- Independent sections: a team/documents failure never blanks
           the body, and vice versa (T-039 page structure). -->
        <TeamSection :locale="currentLocale" />
        <DocumentsSection :locale="currentLocale" />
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
import DocumentsSection from "@/components/documents/DocumentsSection.vue";
import TeamSection from "@/components/team/TeamSection.vue";
import SitePageBody from "@/components/content/SitePageBody.vue";
import { useSitePage } from "@/features/content/useSitePage";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/features/i18n/locales";
import { watchDeepLink } from "@/shared/content/deepLink";
import { splitRichTextSections } from "@/shared/content/sections";

/**
 * About landing (T-016 → consolidated by T-039). Content is sourced from
 * `site_pages` + translations; missing translations fall back to English
 * with a visible note (PRODUCT_REQUIREMENTS §2, DESIGN_SYSTEM §6).
 * PublicLayout provides the shell — do NOT add AppShell.
 */
const { t } = useI18n();
const route = useRoute();

const currentLocale = computed<Locale>(() => {
  const { locale } = route.params as { locale?: unknown };
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});

const { result } = useSitePage("about", currentLocale);

const page = computed(() =>
  result.value.kind === "ok" ? result.value.items[0] : null
);

const pageTitle = computed(() => page.value?.title ?? t("about.title"));

/** Parsed once per body change; ids are positional (see the header comment). */
const parsed = computed(() => splitRichTextSections(page.value?.body ?? ""));

const sections = computed(() => parsed.value.sections);

/**
 * TOC = authored body sections (when loaded) + Team + Documents. Team and
 * Documents are ALWAYS listed: their headings render even while their own
 * data loads, so every TOC anchor target exists.
 */
const tocItems = computed<readonly TocItem[]>(() => [
  ...sections.value.map(section => ({
    id: section.id,
    label: section.title
  })),
  { id: "team", label: t("aboutTeam.title") },
  { id: "documents", label: t("aboutDocuments.title") }
]);

// Deep links (#mission … #documents) scroll + focus once the body has
// settled; the anchored headings exist before that for team/documents.
watchDeepLink({
  hash: () => route.hash,
  isReady: () => result.value.kind !== "loading"
});
</script>

<style scoped>
.about-page__title {
  max-width: 65ch;
  margin: 0 0 1.5rem;
}

.about-page__content {
  min-width: 0;
}

.about-page__section + .about-page__section,
.about-page__content > :deep(section) {
  margin-block-start: 0;
}

.about-page__section {
  margin-block-end: 3rem;
}

.about-page__section-title {
  margin: 0 0 0.75rem;
  font-size: var(--font-size-h2);
}

.about-page__state {
  max-width: 65ch;
  margin: 0 0 2rem;
  color: var(--color-text-muted);
}

.about-page__fallback {
  max-width: 65ch;
  margin: 0 0 1.5rem;
  padding: 0.75rem 1rem;
  border-inline-start: 3px solid var(--color-accent);
  background-color: var(--color-surface);
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}
</style>
