<template>
  <div class="card-carousel">
    <div
      ref="railEl"
      class="card-carousel__rail focus-ring"
      role="region"
      tabindex="0"
      :aria-label="label"
      @scroll.passive="measure"
    >
      <!--
        NO wrapper element around the slot: ProjectCard and EventCard ARE
        `<li>` roots, and an `<li>`-in-`<li>` would break the list semantics
        for the exact content the rail exists to carry. The keyed `<template>`
        puts each card directly into the `<ul>`, and slot sizing lives on the
        `:slotted()` rule below — the rail sizes the items without owning
        their markup.
      -->
      <ul class="card-carousel__list" role="list">
        <template v-for="(item, index) in items" :key="slotKey(item, index)">
          <slot :item="item" :index="index" />
        </template>
      </ul>
    </div>

    <!--
      Controls live BELOW the rail, trailing-aligned (design decision):
      overlaying arrows on the cards steals cover-image space and sits on top
      of interactive content, and the source order is rail-then-controls so a
      screen reader hears the five cards first and the affordance to move
      through them second — the reading order matches the visual one.
    -->
    <div class="card-carousel__controls">
      <BkButton
        class="card-carousel__control card-carousel__control--prev"
        variant="flat"
        icon="chevron_left"
        :aria-label="t('carousel.previous')"
        :disable="!canScrollBack"
        @click="scrollBySlot(-1)"
      >
        <span class="sr-only">{{ t("carousel.previous") }}</span>
      </BkButton>
      <BkButton
        class="card-carousel__control card-carousel__control--next"
        variant="flat"
        icon="chevron_right"
        :aria-label="t('carousel.next')"
        :disable="!canScrollForward"
        @click="scrollBySlot(1)"
      >
        <span class="sr-only">{{ t("carousel.next") }}</span>
      </BkButton>
    </div>
  </div>
</template>

<script setup lang="ts" generic="T">
import {
  computed,
  nextTick,
  onMounted,
  onBeforeUnmount,
  ref,
  watch
} from "vue";
import { useI18n } from "vue-i18n";

import { BkButton } from "@/components/bk";

/**
 * CardCarousel — one slot-based rail for the homepage project and event
 * sections (T-050 UI lane).
 *
 * WHY slot-based: the two sections render different cards with different
 * props (ProjectCard needs the owning-locale href resolution, EventCard the
 * project join), so the caller supplies the card markup per item and the
 * carousel owns only the shared mechanics: the focusable scroll region, the
 * prev/next controls, the end-state disabling and the 5/3/~1.15 slot grid.
 *
 * Accessibility contract (DESIGN_SYSTEM.md §6, WCAG 2.1.1/2.3.3/2.4.7):
 * - the rail is a `role="region"` with `aria-label` and `tabindex="0"`, so
 *   arrow/Page/Home/End scroll it natively — no custom key handler to get
 *   wrong, and focus stays visible through the global QBtn/ring rules;
 * - the controls are real buttons with translated `aria-label`s from
 *   `carousel.previous|next`; their text lives in an `sr-only` span and the
 *   chevron is Quasar's mapped inline SVG (the Material webfont was removed
 *   by T-044, so icon names must exist in `config/quasarIconMap`);
 * - no autoplay anywhere, and button-driven scrolling honours
 *   `prefers-reduced-motion` by jumping instead of animating.
 *
 * Layout is SCSS + tokens only (stylingPolicy gate).
 */
const props = defineProps<{
  /** The items rendered into the rail, in caller order. */
  items: readonly T[];
  /** Accessible name of the scroll region (the section title). */
  label: string;
  /**
   * Stable identity per item. Optional but explicit: the fallback to
   * `item.id`/index below is a safety net, not an invitation — homepage
   * callers pass their own key function so a catalogue reshuffle can never
   * silently remount a card mid-transition.
   */
  keyOf?: (item: T, index: number) => string;
}>();

/** Resolves the `keyOf` prop, falling back to `id`, then the index. */
function slotKey(item: T, index: number): string {
  if (props.keyOf) return props.keyOf(item, index);
  const id = (item as { id?: unknown }).id;
  return typeof id === "string" ? id : String(index);
}

const { t } = useI18n();

const railEl = ref<HTMLElement | null>(null);
const scrollLeft = ref(0);
const scrollWidth = ref(0);
const clientWidth = ref(0);

/** Fractional layout widths must not fake an end edge. */
const EDGE_TOLERANCE_PX = 2;

const hasOverflow = computed(
  () => scrollWidth.value > clientWidth.value + EDGE_TOLERANCE_PX
);

const canScrollBack = computed(
  () => hasOverflow.value && scrollLeft.value > EDGE_TOLERANCE_PX
);

const canScrollForward = computed(
  () =>
    hasOverflow.value &&
    scrollLeft.value + clientWidth.value < scrollWidth.value - EDGE_TOLERANCE_PX
);

/** Re-reads the rail geometry; the single source for every end-state edge. */
function measure(): void {
  const rail = railEl.value;
  if (!rail) return;
  scrollLeft.value = rail.scrollLeft;
  scrollWidth.value = rail.scrollWidth;
  clientWidth.value = rail.clientWidth;
}

/**
 * One slot per click (not a full page): a 5-wide rail paging by a viewport
 * would hide the "how much is left" feel, and single-slot steps keep every
 * snap point reachable from both ends. The step is measured, not assumed —
 * the 1.15 slot below 768 is fractional, so a hard-coded percentage would
 * drift off the snap points.
 */
function scrollBySlot(direction: -1 | 1): void {
  const rail = railEl.value;
  if (!rail) return;

  const list = rail.querySelector(".card-carousel__list");
  const slot = rail.querySelector<HTMLElement>(".card-carousel__list > li");
  const gapRaw = list ? getComputedStyle(list).columnGap : "";
  const gap = Number.parseFloat(gapRaw);
  const slotWidth = slot?.getBoundingClientRect().width ?? 0;
  const step =
    slotWidth > 0
      ? slotWidth + (Number.isNaN(gap) ? 0 : gap)
      : rail.clientWidth;

  rail.scrollBy({
    left: direction * step,
    behavior: prefersReducedMotion() ? "auto" : "smooth"
  });
}

/** The same WCAG 2.3.3 guard `deepLink.ts` uses for programmatic scrolls. */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

onMounted(() => {
  measure();
  window.addEventListener("resize", measure);
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", measure);
});

// Homepage sections fill asynchronously; when the rail's content (and so its
// scroll width) changes, the end-state edges must be re-evaluated. The tick
// wait lets the new `<li>` rows exist before measuring.
watch(
  () => props.items.length,
  async () => {
    await nextTick();
    measure();
  }
);
</script>

<style scoped lang="scss">
/*
 * ── Breakpoint grid ──────────────────────────────────────────────────────
 * `--card-carousel-slots` drives the slot width. 5 slots only from 1280:
 * the content shell is 72rem, and a fifth card needs
 * (1152 − 4 · 1.5rem gap) / 5 ≈ 206 px — the narrowest width at which a
 * project card with a 16:9 cover and a localized title still reads. The
 * 3-slot band covers 768–1279 (the drawer band), and below 768 the
 * fractional 1.15 leaves a deliberately cut-off next card as the swipe
 * affordance — the one pattern that works without hover (DESIGN_SYSTEM §4).
 */
.card-carousel {
  --card-carousel-gap: 1rem;
  --card-carousel-slots: 1.15;

  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}

@media (min-width: 768px) {
  .card-carousel {
    --card-carousel-slots: 3;
    --card-carousel-gap: 1.25rem;
  }
}

@media (min-width: 1280px) {
  .card-carousel {
    --card-carousel-slots: 5;
    --card-carousel-gap: 1.5rem;
  }
}

/*
 * ── The scrollable region ────────────────────────────────────────────────
 * `overscroll-behavior-x: contain` stops a finished rail swipe from
 * hijacking the page's scroll chain on touch devices. Animation is applied
 * per click in JS — never here — so `prefers-reduced-motion` switches it off
 * without a media query (WCAG 2.3.3). The scrollbar is hidden (buttons +
 * peek carry the affordance) while the region stays keyboard-scrollable.
 *
 * `scroll-padding-inline` MUST equal the phone-band padding below: the snap
 * area then starts where the first card starts, so `scrollLeft = 0` is a
 * legal rest position. Without it the initial snap lands the rail at
 * `scrollLeft = padding` and the "Previous" button is enabled at what is
 * really the start edge (caught by the E2E end-state test).
 */
.card-carousel__rail {
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scroll-padding-inline: var(--card-carousel-bleed, 0px);
  scrollbar-width: none;
  min-width: 0;

  &::-webkit-scrollbar {
    display: none;
  }
}

/*
 * Phone-band bleed (< 768): the rail bleeds into the content column's own
 * side padding (PublicLayout: 1.25rem, 1rem below 480) so the 1.15-slot's
 * cut-off next card is real content at the screen edge rather than empty
 * margin — the peek is the swipe affordance. The bleed MUST equal the
 * active shell padding exactly: wider would push the rail's own box past
 * the viewport and re-introduce document-level horizontal scroll (caught by
 * the 360 px reflow gate at the first 1.25rem/1rem mismatch). Desktop bands
 * keep the rail inside the section column: with 3–5 whole cards visible, a
 * bleed would only misalign the grid.
 */
@media (max-width: 767.98px) {
  .card-carousel {
    --card-carousel-bleed: 1.25rem;
  }

  .card-carousel__rail {
    margin-inline: calc(var(--card-carousel-bleed) * -1);
    padding-inline: var(--card-carousel-bleed);
  }
}

@media (max-width: 480px) {
  .card-carousel {
    --card-carousel-bleed: 1rem;
  }
}

.card-carousel__list {
  display: flex;
  gap: var(--card-carousel-gap);
  margin: 0;
  padding: 0;
  list-style: none;
}

/*
 * Slot sizing (design decision): the rail sizes the caller's card without
 * owning its markup. Each `:slotted()` item keeps an exact share of the rail
 * (`flex: 0 0 <width>` — grow AND shrink zero). The zero shrink is the whole
 * anti-squish contract: a long unbroken word cannot push a sibling narrower,
 * because the card itself breaks text with `overflow-wrap` (ProjectCard/
 * EventCard CSS), and anything wider than the share scrolls. The rail does
 * the scrolling; the cards never compress.
 *
 * `position: relative` is the containment contract, not decoration: cards
 * hide their screen-reader extras (`.event-card__sr`) with `position:
 * absolute`. Without a positioned ancestor inside the rail, the containing
 * block is `.q-layout` — OUTSIDE the scroll container — so an off-screen
 * card's sr-only box never scrolls or clips with the rail: it sits at its
 * static x far beyond the viewport and widens the whole document (the 360 px
 * reflow gate measured exactly that: a 1 px span at x=617 → scrollWidth 618).
 * Making the slot its own containing block keeps every absolute descendant
 * inside the rail's scroll area, where it is clipped.
 */
.card-carousel__list > :slotted(li) {
  position: relative;
  flex: 0 0
    calc(
      (100% - (var(--card-carousel-slots) - 1) * var(--card-carousel-gap)) /
        var(--card-carousel-slots)
    );
  scroll-snap-align: start;
}

/* ── Controls ───────────────────────────────────────────────────────────── */
.card-carousel__controls {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

/* 44 × 44 px surfaces: the QBtn flat hit area at its default padding lands
   near 40 px, under the touch-target floor for the swipe-heavy phone band. */
.card-carousel__control {
  min-width: 2.75rem;
  min-height: 2.75rem;
}
</style>
