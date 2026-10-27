<template>
  <div class="home">
    <!-- Above the fold: the identity heading and configured CTA render
         immediately from catalogues/config — no section's remote data can
         block or blank them (PRODUCT_REQUIREMENTS.md §5, T-025 AC). -->
    <h1 class="home__title">{{ t("home.title") }}</h1>
    <!-- M3: the localized description (already in every catalogue) as a
         muted lede — no invented copy. -->
    <p class="home__lede">{{ t("home.description") }}</p>

    <SectionShell
      id="mission"
      class="home-mission"
      :title="t('home.sections.mission')"
    >
      <div
        v-if="missionResult.kind === 'loading'"
        class="home__state"
        role="status"
      >
        {{ t("content.loading") }}
      </div>
      <!-- M2 (T-025 review): the generic "page not available" copy is wrong
           here — the page IS available, only the story is pending. -->
      <div v-else-if="missionResult.kind === 'empty'" class="home__state">
        {{ t("home.missionEmpty") }}
      </div>
      <div v-else-if="missionResult.kind === 'unavailable'" class="home__state">
        {{ t("content.unavailable") }}
      </div>
      <template v-else-if="page">
        <p v-if="page.isFallback" class="home__fallback" role="note">
          {{
            t("content.fallbackNote", {
              language: t("content.fallbackLanguage")
            })
          }}
        </p>
        <LocalizedRichText
          :content="page.body ?? ''"
          :lang="page.isFallback ? 'en' : currentLocale"
          :new-tab-label="t('content.opensInNewTab')"
          :label-lang="currentLocale"
          :heading-offset="1"
        />
      </template>

      <!-- Primary next step: rendered only while a destination is actually
           configured (AGENTS.md rule 6 — never invented). -->
      <RouterLink
        v-if="cta && !ctaIsExternal(cta.href)"
        class="home__cta home__cta--primary focus-ring"
        :to="ctaInternalPath(cta.href, currentLocale)"
      >
        {{ t(cta.labelKey) }}
      </RouterLink>
      <a
        v-else-if="cta"
        class="home__cta home__cta--primary focus-ring"
        :href="cta.href"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ t(cta.labelKey) }}
        <span class="sr-only">{{ t("content.opensInNewTab") }}</span>
      </a>
    </SectionShell>

    <!--
      T-050 UI lane: the section is NOT rendered at all when the calendar has
      no upcoming events — the empty state displaced a whole section frame,
      heading and view-all link for zero content. The heading/anchor only
      exists when there is something under it. Loading and unavailable are
      deliberately kept (they are states, not absences: a failed calendar
      must still be announced, and the "All events" route must stay
      reachable — docs/architecture.md §4 failure isolation).
    -->
    <SectionShell
      v-if="eventsResult.kind !== 'empty'"
      id="upcoming"
      class="home-events"
      :title="t('home.sections.events')"
      :view-all-to="`/${currentLocale}/events`"
      :view-all-label="t('home.allEvents')"
    >
      <div
        v-if="eventsResult.kind === 'loading'"
        class="home__loading"
        role="status"
      >
        <span class="sr-only">{{ t("content.loading") }}</span>
        <!-- m1: same card-shaped skeleton as the Events page (title, date,
             location, description, action), SKELETON_ROWS rows. -->
        <div aria-hidden="true">
          <div v-for="n in SKELETON_ROWS" :key="n" class="home__skeleton-card">
            <BkSkeleton height="1.75rem" width="min(24rem, 80%)" />
            <BkSkeleton height="1.25rem" width="min(16rem, 60%)" />
            <BkSkeleton height="1rem" width="min(12rem, 50%)" />
            <BkSkeleton height="5rem" width="min(36rem, 100%)" />
            <BkSkeleton height="2.75rem" width="10rem" />
          </div>
        </div>
      </div>
      <!-- Compact failure message; the section's "All events" link stays the
           onward route. The full retry control lives on the Events page. -->
      <p
        v-else-if="eventsResult.kind === 'unavailable'"
        class="home__state home-events__state"
      >
        {{ t("events.calendarUnavailable") }}
      </p>
      <CardCarousel
        v-else
        :items="upcomingEvents"
        :key-of="idKey"
        :label="t('home.sections.events')"
      >
        <template #default="{ item: event }">
          <EventCard
            :event="event"
            :locale="currentLocale"
            :project-href="eventProjectPath(event.project, currentLocale)"
            :heading-level="3"
          />
        </template>
      </CardCarousel>
    </SectionShell>

    <SectionShell
      id="featured"
      class="home-projects"
      :title="t('home.sections.projects')"
      :view-all-to="`/${currentLocale}/projects`"
      :view-all-label="t('home.allProjects')"
    >
      <div
        v-if="projectsResult.kind === 'loading'"
        class="home__loading"
        role="status"
      >
        <span class="sr-only">{{ t("content.loading") }}</span>
        <!-- The real cards now sit in a five-slot rail; the skeleton mirrors
             the rail's widths (same formula as CardCarousel, kept in sync
             there) so the swap to content shifts nothing, and reserves the
             16:9 cover box exactly like ProjectCard. -->
        <ul class="home__skeleton-rail" aria-hidden="true">
          <li
            v-for="n in HOME_SLOTS"
            :key="n"
            class="home__skeleton-card home__skeleton-card--slot"
          >
            <BkSkeleton class="home__skeleton-cover" />
            <BkSkeleton height="1.75rem" width="min(20rem, 80%)" />
            <BkSkeleton height="2.5rem" width="min(30rem, 100%)" />
          </li>
        </ul>
      </div>
      <p
        v-else-if="projectsResult.kind === 'empty'"
        class="home__state home-projects__state"
      >
        {{ t("projects.empty") }}
      </p>
      <p
        v-else-if="projectsResult.kind === 'unavailable'"
        class="home__state home-projects__state"
      >
        {{ t("content.unavailable") }}
      </p>
      <CardCarousel
        v-else
        :items="featured"
        :key-of="idKey"
        :label="t('home.sections.projects')"
      >
        <template #default="{ item: project }">
          <ProjectCard
            :project="project"
            :href="projectPath(project)"
            :locale="currentLocale"
            :heading-level="3"
          />
        </template>
      </CardCarousel>
    </SectionShell>

    <SectionShell
      id="explore"
      class="home-explore"
      :title="t('home.sections.explore')"
    >
      <ul class="home-explore__list" role="list">
        <li v-for="item in exploreItems" :key="item.routeName">
          <!--
            m3: while no CTA is configured, the Support route is the page's
            only way to reach support, so it takes the filled-accent primary
            treatment once. Once `homeCta` carries a destination, the CTA is
            that single scarlet surface and every explore link stays quiet.
          -->
          <RouterLink
            :to="`/${currentLocale}/${item.path}`"
            class="home-explore__link focus-ring"
            :class="{
              'home-explore__link--primary':
                !cta && item.routeName === 'support'
            }"
          >
            {{ t(`nav.${item.labelKey}`) }}
          </RouterLink>
        </li>
      </ul>
    </SectionShell>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { BkSkeleton } from "@/components/bk";
import { useI18n } from "vue-i18n";

import EventCard from "@/components/events/EventCard.vue";
import LocalizedRichText from "@/components/content/LocalizedRichText.vue";
import ProjectCard from "@/components/projects/ProjectCard.vue";
import CardCarousel from "@/components/common/CardCarousel.vue";
import SectionShell from "@/components/home/SectionShell.vue";
import { watchDeepLink } from "@/shared/content/deepLink";
import { mainNavItems } from "@/config/navigation";
import { ctaInternalPath, ctaIsExternal, homeCta } from "@/config/cta";
import { useSitePage } from "@/features/content/useSitePage";
import { eventProjectPath } from "@/features/events/projectLink";
import { useEvents } from "@/features/events/useEvents";
import {
  useProjects,
  type ProjectSummaryView
} from "@/features/projects/useProjects";
import { pinnedThenRecent } from "@/features/projects/ordering";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/features/i18n/locales";

/**
 * Homepage composition (T-025).
 *
 * Four independently-fetched sections (mission, events, projects, explore)
 * framed by `SectionShell`; every section maps its own `ContentResult` state
 * to markup, so one failure — a calendar 502, an unpublished page — can
 * never blank the others (PRODUCT_REQUIREMENTS.md §5). Ordering rules are
 * NOT re-implemented here: the five-slot project order is the listing's
 * `pinnedThenRecent()` (T-050 coordination — one selection for both views),
 * and the nearest-upcoming sort belongs to the events hook. The events
 * section frame itself is dropped when there are no upcoming events (T-050:
 * an empty calendar is not content worth a heading), while loading and
 * unavailable keep their announced states. Project links use the canonical
 * slug under the rendering text's owning
 * locale prefix (English for fallback rows). PublicLayout provides the shell —
 * do NOT add AppShell here.
 */
const { t } = useI18n();
const route = useRoute();

// T-039 review (C1): search results and shared hashes land on the homepage
// sections. The section ids exist from the first render (each SectionShell
// renders its own data state immediately), so readiness is immediate — the
// watcher only needs the hash. One deliberate exception (T-050): `#upcoming`
// is absent when the calendar has no upcoming events; `applyDeepLink` treats
// a missing section as "wait, then give up silently", never an error.
watchDeepLink({ hash: () => route.hash, isReady: () => true });

/**
 * Homepage carousel slots (T-050 UI lane). The rail shows five cards at
 * ≥1280 px, three at 768–1279, and a peeked 1.15 below that; the SELECTION
 * fills all five slots (CardCarousel only decides how many are visible).
 * `SKELETON_ROWS` stays a short stacked placeholder list — the loading block
 * is a column, not a rail, and five stacked event skeletons would push the
 * fold away before content replaces them.
 */
const HOME_SLOTS = 5;
const SKELETON_ROWS = 3;

const currentLocale = computed<Locale>(() => {
  const { locale } = route.params as { locale?: unknown };
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});

const { result: missionResult } = useSitePage("home", currentLocale);
const { result: eventsResult } = useEvents(currentLocale);
const { projectsResult } = useProjects(currentLocale);

const page = computed(() =>
  missionResult.value.kind === "ok" ? missionResult.value.items[0] : null
);

// The CTA is static configuration, not reactive data — no computed wrapper.
const cta = homeCta;

const upcomingEvents = computed(() =>
  eventsResult.value.kind === "ok"
    ? eventsResult.value.items.slice(0, HOME_SLOTS)
    : []
);

// The homepage rail and the projects listing share ONE selection (T-050
// coordination): `pinnedThenRecent` — published-only, pinned by
// `featured_rank` first, the rest newest-first by `start_date`
// (fallback `published_at`), undated last, id-stable; duplicates are
// structurally impossible (disjoint rank/null sets). Slicing here just caps
// the five carousel slots.
const featured = computed<readonly ProjectSummaryView[]>(() =>
  projectsResult.value.kind === "ok"
    ? pinnedThenRecent(projectsResult.value.items).slice(0, HOME_SLOTS)
    : []
);

// Explore destinations come from the navigation model (no hard-coded route
// list). m3: About is reachable from the header, and Projects/Events already
// have their own homepage sections with view-all links — repeating them here
// would dilute the section routes, so Explore carries Contact and Support only.
const exploreItems = computed(() =>
  mainNavItems.filter(
    item => !["about", "projects", "events"].includes(item.routeName)
  )
);

/**
 * Stable carousel key for both rail item types (`EventView` and
 * `ProjectSummaryView` carry a non-null unique `id`). Passed explicitly so
 * CardCarousel never falls back to index-keying a reshuffled catalogue.
 */
function idKey(item: { readonly id: string }): string {
  return item.id;
}

function projectPath(project: ProjectSummaryView): string {
  // Owning-locale rule: the slug is canonical (never localized), but strict
  // detail resolution 404s a requested locale with no translation. A card
  // rendering English fallback text therefore links under /en; only a card
  // whose text is in the active locale keeps the active prefix.
  const owningLocale = project.isFallback
    ? DEFAULT_LOCALE
    : currentLocale.value;
  return `/${owningLocale}/projects/${project.slug}`;
}
</script>

<style scoped>
/*
 * Anchor landing offset below the 3.75rem sticky header (WCAG 2.4.11);
 * matches the area pages' 5rem contract.
 */
.home :deep(section[id]) {
  scroll-margin-top: 5rem;
}
/*
 * M3 (T-025 review): the h1 joins the type scale — the same display tokens
 * `.text-display` uses (typography.css) — instead of ad-hoc clamp/leading,
 * and the margin matches the sibling listing pages.
 */
.home__title {
  max-width: 65ch;
  margin: 0 0 0.5rem;
  font-size: var(--font-size-display);
  font-weight: var(--font-weight-display);
  line-height: var(--line-height-display);
}

.home__lede {
  max-width: 65ch;
  margin: 0 0 1.5rem;
  color: var(--color-text-muted);
  font-size: var(--font-size-h4);
  line-height: var(--line-height-body);
}

.home__state {
  max-width: 65ch;
  margin: 0;
  color: var(--color-text-muted);
}

.home__fallback {
  max-width: 65ch;
  margin: 0 0 1rem;
  padding: 0.75rem 1rem;
  border-inline-start: 3px solid var(--color-accent);
  background-color: var(--color-surface);
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}

.home__loading {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.home__skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin-bottom: 1.5rem;
}

/* In the rail the row gap provides the separation; the event skeleton's
   stacked-card margin would otherwise add height to each row. */
.home__skeleton-rail .home__skeleton-card {
  margin-bottom: 0;
}

/*
 * The card cover is width: 100% + aspect-ratio 16/9 (ProjectCard.vue); the
 * skeleton repeats the same box and 0.5rem radius so the reservation is an
 * exact match in both the stacked and the grid layouts.
 */
.home__skeleton-cover {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 0.5rem;
}

/*
 * D6 wiring from the Events page, kept consistent here: the project's
 * skeleton tokens replace Quasar's hard-coded grays in both themes.
 */
.home :deep(.q-skeleton) {
  background-color: var(--color-skeleton);
}

.home :deep(.q-skeleton--anim-wave::after) {
  background: linear-gradient(
    90deg,
    transparent,
    var(--color-skeleton-shine),
    transparent
  );
}

/*
 * Five-slot skeleton rail for the projects section. The slot widths mirror
 * CardCarousel's own breakpoint math (5/3/1.15 at 1280/768/0) because the
 * placeholder must measure like the content that replaces it — if these two
 * ever drift, the loading swap jumps. Keep them in sync deliberately.
 */
.home__skeleton-rail {
  --home-skeleton-gap: 1rem;
  --home-skeleton-slots: 1.15;

  display: flex;
  gap: var(--home-skeleton-gap);
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: hidden;
}

@media (min-width: 768px) {
  .home__skeleton-rail {
    --home-skeleton-slots: 3;
    --home-skeleton-gap: 1.25rem;
  }
}

@media (min-width: 1280px) {
  .home__skeleton-rail {
    --home-skeleton-slots: 5;
    --home-skeleton-gap: 1.5rem;
  }
}

.home__skeleton-card--slot {
  flex: 0 0
    calc(
      (100% - (var(--home-skeleton-slots) - 1) * var(--home-skeleton-gap)) /
        var(--home-skeleton-slots)
    );
}

.home__cta--primary {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  min-height: 2.75rem;
  padding: 0.625rem 1.5rem;
  border: 1px solid var(--color-accent);
  border-radius: 0.375rem;
  background-color: var(--color-accent);
  color: var(--color-accent-text);
  font-weight: 600;
  text-decoration: none;
  overflow-wrap: break-word;
}

.home__cta--primary:hover {
  text-decoration: underline;
}

.home-explore__list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

/*
 * m4: one pill system — the quiet About-subnav treatment (muted text,
 * neutral border, color shift on hover) instead of a competing bordered-
 * link style. m3: while the CTA is unconfigured, Support carries the
 * filled-accent primary look (the page's single scarlet surface).
 */
.home-explore__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  padding: 0.375rem 0.875rem;
  border: 1px solid var(--color-border);
  border-radius: 0.375rem;
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
  text-decoration: none;
  overflow-wrap: break-word;
  transition:
    color var(--motion-duration),
    border-color var(--motion-duration);
}

.home-explore__link:hover,
.home-explore__link:focus-visible {
  color: var(--color-link);
  border-color: var(--color-link);
  text-decoration: underline;
}

.home-explore__link--primary {
  background-color: var(--color-accent);
  border-color: var(--color-accent);
  color: var(--color-accent-text);
  font-weight: 600;
  text-decoration: none;
}

.home-explore__link--primary:hover,
.home-explore__link--primary:focus-visible {
  color: var(--color-accent-text);
  /* Keep the accent border: a light border on the filled surface would paint
     a ring the events-page primary never shows. */
  border-color: var(--color-accent);
  text-decoration: underline;
}
</style>
