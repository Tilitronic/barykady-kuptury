<template>
  <!--
    AreaRailLayout — the single rail contract for area pages (owner
    consistency pass, 2026-10-27).

    WHY this component exists: About and Projects must look and behave the
    same. Before the extraction each page owned its own bleed grid, so a
    breakpoint or sticky fix on one silently drifted from the other. The
    grid, the docked rail, the symmetric mirror column, the 1024/1440
    breakpoints and the anchor offset now live here exactly once.

    The page supplies the two things that legitimately differ:
      #toc    — its PageToc (the same component on every area page)
      default — the centered content column (h1 + body/cards)
  -->
  <div class="area-rail">
    <div class="area-rail__bleed">
      <div class="area-rail__rail">
        <slot name="toc" />
      </div>

      <div class="area-rail__column" :class="columnClass">
        <slot />
      </div>

      <!-- Symmetric spacer: keeps the content column viewport-centered
           while the rail is docked at the left edge (≥1440 px only). -->
      <div class="area-rail__mirror" aria-hidden="true" />
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    /**
     * Optional page-owned class on the content column. Existing page-scoped
     * selectors and E2E locators keep addressing the same element after the
     * extraction; the layout still owns the grid geometry.
     */
    columnClass?: string;
  }>(),
  { columnClass: "" }
);
</script>

<style scoped lang="scss">
.area-rail {
  min-width: 0;
}

/*
 * Vue-docs rail grid. Bands (owner screenshot pass):
 *  - < 1024 px: single column; PageToc renders its details disclosure above
 *    the content — 320 px safe.
 *  - ≥ 1024 px: the wrapper bleeds to the viewport and the
 *    [rail][column][mirror] grid docks the rail at the LEFT EDGE while the
 *    column stays centered at the shell's max width. The mirror column keeps
 *    the centering honest.
 *
 * `align-items` deliberately stays at its default `stretch` (NOT `start`):
 * the rail wrapper must be as tall as the grid row so PageToc's own sticky
 * contract has travel. With `start` the wrapper would collapse to the TOC
 * height and the rail could never stick.
 */
.area-rail__bleed {
  display: grid;
  gap: 2.5rem;
}

/*
 * Long TOCs (the projects page can carry 15–20 names) scroll INSIDE the rail
 * instead of stretching the sticky panel past the viewport. PageToc owns the
 * `max-height` + `overflow-y: auto` rule; this layout owns the full-height
 * rail wrapper that gives the sticky panel room to travel. The scroll region
 * needs no extra tab stop: every entry is a focusable link, and tabbing to
 * one scrolls the region to reveal it (WCAG 2.1.1 keyboard operation).
 */
.area-rail__rail,
.area-rail__column {
  min-width: 0;
}

.area-rail__mirror {
  display: none;
}

@media (min-width: 1024px) {
  .area-rail__bleed {
    grid-template-columns: minmax(0, 13rem) minmax(0, 72rem) minmax(0, 13rem);
    justify-content: center;
    column-gap: 1.5rem;
    margin-inline: calc(50% - 50vw);
    /* Panel edge sits 1rem off the viewport — reads as docked, leaves room
       for the 3 px focus ring. */
    padding-inline: 1rem;
  }

  .area-rail__mirror {
    display: block;
  }

  /*
   * Theme-adaptive rail panel: surface-raised + border + shadow in BOTH
   * themes (tokens flip with data-theme; nothing hardcoded). The link states
   * (light tint hover, red-text active) are the shared PageToc contract.
   */
  .area-rail__rail :deep(.page-toc) {
    padding: 1rem 0.625rem 1.25rem;
    border: 1px solid var(--color-border);
    border-radius: 0.5rem;
    background: var(--color-surface-raised);
    box-shadow: var(--shadow-sm);
  }
}

/* Roomier rail once the viewport can afford it without squeezing prose. */
@media (min-width: 1440px) {
  .area-rail__bleed {
    grid-template-columns: minmax(0, 14rem) minmax(0, 72rem) minmax(0, 14rem);
  }
}

/*
 * Anchor landings (TOC clicks, deep links, native #hash) must clear the
 * 3.75rem sticky header — WCAG 2.4.11 focus-not-obscured. Any id'd target in
 * the column (authored sections, team/documents, project cards) gets the
 * offset, so a new anchor can never forget it.
 */
.area-rail__column :deep([id]) {
  scroll-margin-top: 5rem;
}

/*
 * Full-bleed guard. At ≥ 1024 px the grid overshoots the scrollport by the
 * scrollbar width on classic-scrollbar platforms. Clip the root horizontally
 * ONLY while an area rail is mounted; `clip` (not `hidden`) so it does not
 * create a scroll container and therefore keeps the sticky header and sticky
 * rail working (DESIGN_SYSTEM.md §6).
 */
:global(html:has(.area-rail)) {
  overflow-x: clip;
}
</style>
