import { describe, expect, it } from "vitest";

import {
  pinnedThenRecent,
  type DatedProject
} from "@/features/projects/ordering";

/**
 * Homepage carousel selection (T-050 UI lane).
 *
 * The ticket's fill rule — "featured projects by `featured_rank` first, then
 * recent published projects until 5 spots, fewer only if the site has fewer
 * published projects" — is exactly `pinnedThenRecent()` (owner model,
 * 456c119) sliced to the slot count. There is deliberately NO second
 * selection helper: the homepage and the projects listing share one ordering
 * so a pinned project can never be ranked differently between the two views.
 * Disjointness (no duplicates) is structural — pinned is the
 * `featuredRank !== null` set, the fill is `=== null`.
 *
 * These tests pin the composition (`pinnedThenRecent(...).slice(0, 5)`), the
 * contract the homepage section implements.
 */

const HOME_SLOTS = 5;

/** The homepage selection, mirroring `src/pages/[locale]/index.vue`. */
function homeCarouselSlots(projects: readonly DatedProject[]): DatedProject[] {
  return pinnedThenRecent(projects).slice(0, HOME_SLOTS);
}

interface Fixture extends DatedProject {
  id: string;
  status: "draft" | "published" | "archived";
  featuredRank: number | null;
  updatedAt: string;
  startDate: string | null;
  publishedAt: string | null;
}

function project(overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: "project",
    status: "published",
    featuredRank: null,
    updatedAt: "2026-01-01T00:00:00Z",
    startDate: null,
    publishedAt: "2026-01-01T00:00:00Z",
    ...overrides
  };
}

describe("home carousel slot selection", () => {
  it("returns nothing for an empty catalogue", () => {
    expect(homeCarouselSlots([])).toEqual([]);
  });

  it("takes all five pinned projects and nothing else when 5+ are pinned", () => {
    const items = [3, 1, 5, 2, 4, 6].map(rank =>
      project({
        id: `f${rank}`,
        featuredRank: rank,
        startDate: `2026-0${rank}-01`
      })
    );

    const result = homeCarouselSlots(items);

    // Ascending rank order, capped at the slot count — the sixth pinned
    // project never enters.
    expect(result.map(entry => entry.id)).toEqual([
      "f1",
      "f2",
      "f3",
      "f4",
      "f5"
    ]);
  });

  it("fills the five spots with recent published projects after only two pinned", () => {
    const items = [
      project({ id: "p2", featuredRank: 2, startDate: "2026-01-10" }),
      project({ id: "p1", featuredRank: 1, startDate: "2026-02-10" }),
      project({ id: "r1", startDate: "2026-03-01" }),
      project({ id: "r2", startDate: "2026-02-01" }),
      project({ id: "r3", startDate: "2026-01-01" }),
      project({ id: "r4", startDate: "2025-12-01" })
    ];

    const result = homeCarouselSlots(items);

    // Pinned keep priority even when older than the fillers; the fill is
    // newest-first by start_date and stops at the fifth slot.
    expect(result.map(entry => entry.id)).toEqual([
      "p1",
      "p2",
      "r1",
      "r2",
      "r3"
    ]);
  });

  it("falls back to published_at when a recent project has no start date, and sorts undated rows last", () => {
    const items = [
      project({ id: "dated", startDate: "2026-05-01" }),
      project({
        id: "published-only",
        startDate: null,
        publishedAt: "2026-06-01"
      }),
      project({ id: "undated", startDate: null, publishedAt: null })
    ];

    const result = homeCarouselSlots(items);

    expect(result.map(entry => entry.id)).toEqual([
      "published-only",
      "dated",
      "undated"
    ]);
  });

  it("shows fewer than five only when the site has fewer published projects", () => {
    const result = homeCarouselSlots([
      project({ id: "p1", featuredRank: 1 }),
      project({ id: "r1" })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["p1", "r1"]);
  });

  it("excludes drafts and archived rows even when pinned or freshly dated", () => {
    const result = homeCarouselSlots([
      project({
        id: "draft-pinned",
        status: "draft",
        featuredRank: 1,
        startDate: "2026-09-01"
      }),
      project({
        id: "archived",
        status: "archived",
        startDate: "2026-08-01"
      }),
      project({ id: "ok", featuredRank: 2, startDate: "2026-01-01" })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["ok"]);
  });

  it("never repeats a pinned project in the recent fill (duplicate exclusion)", () => {
    // Both pinned and unfilled rows are published; the pinned pass consumes
    // them, so the fill only ever sees featuredRank === null rows.
    const items = [
      project({ id: "p1", featuredRank: 1, startDate: "2026-01-01" }),
      project({ id: "p2", featuredRank: 2, startDate: "2026-02-01" }),
      project({ id: "r1", startDate: "2026-03-01" })
    ];

    const result = homeCarouselSlots(items);

    const ids = result.map(entry => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["p1", "p2", "r1"]);
  });
});
