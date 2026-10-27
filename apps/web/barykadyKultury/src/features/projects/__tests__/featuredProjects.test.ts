import { describe, expect, it } from "vitest";

import {
  featuredProjects,
  pinnedThenRecent,
  recentProjects
} from "@/features/projects/ordering";

/**
 * Spec axis: docs/PRODUCT_REQUIREMENTS.md §5 ("featured projects in configured
 * order; when no projects are featured, recent published projects are shown")
 * and docs/TESTING.md §2 ("project sorting/featured-project fallback").
 *
 * Both helpers are pure, so ordering and draft exclusion are proven without a
 * client. The `ProjectSummary` domain model satisfies `OrderableProject`
 * structurally, so the same functions consume real query results in T-025.
 */
interface Fixture {
  id: string;
  status: "draft" | "published" | "archived";
  featuredRank: number | null;
  updatedAt: string;
}

function project(overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: "project",
    status: "published",
    featuredRank: null,
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides
  };
}

describe("featuredProjects", () => {
  it("orders featured projects by their configured rank", () => {
    const result = featuredProjects([
      project({ id: "second", featuredRank: 2 }),
      project({ id: "first", featuredRank: 1 })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["first", "second"]);
  });

  it("falls back to most-recently-updated published when nothing is featured", () => {
    const result = featuredProjects([
      project({ id: "old", updatedAt: "2026-01-01T00:00:00Z" }),
      project({ id: "new", updatedAt: "2026-03-01T00:00:00Z" })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["new", "old"]);
  });

  it("excludes drafts, even when a draft carries a featured rank", () => {
    const result = featuredProjects([
      project({ id: "draft", status: "draft", featuredRank: 1 }),
      project({ id: "featured", featuredRank: 2 })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["featured"]);
  });

  it("returns an empty list when nothing is published", () => {
    expect(
      featuredProjects([
        project({ id: "draft", status: "draft" }),
        project({ id: "archived", status: "archived" })
      ])
    ).toEqual([]);
  });
});

describe("recentProjects", () => {
  it("returns published projects newest-updated first", () => {
    const result = recentProjects([
      project({ id: "a", updatedAt: "2026-01-01T00:00:00Z" }),
      project({ id: "b", updatedAt: "2026-02-01T00:00:00Z" })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["b", "a"]);
  });

  it("excludes drafts and archived rows", () => {
    const result = recentProjects([
      project({ id: "draft", status: "draft" }),
      project({ id: "archived", status: "archived" }),
      project({ id: "published" })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["published"]);
  });
});

/**
 * Owner model (2026-10-27): the projects page is one flat list — pinned rows
 * first in rank order, then everything else newest-first by start_date, with
 * published_at as the fallback when a project has no start date.
 */
describe("pinnedThenRecent", () => {
  interface DatedFixture extends Fixture {
    startDate: string | null;
    publishedAt: string | null;
  }

  function dated(overrides: Partial<DatedFixture> = {}): DatedFixture {
    return {
      ...project(),
      startDate: null,
      publishedAt: null,
      ...overrides
    };
  }

  it("puts pinned rows first in rank order, then the rest newest-first", () => {
    const result = pinnedThenRecent([
      dated({ id: "old", startDate: "2026-01-01" }),
      dated({ id: "pinned-2", featuredRank: 2, startDate: "2026-06-01" }),
      dated({ id: "new", startDate: "2026-05-01" }),
      dated({ id: "pinned-1", featuredRank: 1, startDate: "2026-02-01" })
    ]);

    // Rank wins over date for pinned rows; the unpinned tail is newest-first.
    expect(result.map(entry => entry.id)).toEqual([
      "pinned-1",
      "pinned-2",
      "new",
      "old"
    ]);
  });

  it("falls back to published_at when a project has no start date", () => {
    const result = pinnedThenRecent([
      dated({ id: "dated", startDate: "2026-03-01" }),
      dated({
        id: "published-only",
        publishedAt: "2026-06-01T00:00:00Z"
      })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["published-only", "dated"]);
  });

  it("sorts undated rows last with a stable id tie-break", () => {
    const result = pinnedThenRecent([
      dated({ id: "b" }),
      dated({ id: "a" }),
      dated({ id: "dated", startDate: "2026-01-01" })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["dated", "a", "b"]);
  });

  it("excludes drafts and archived rows", () => {
    const result = pinnedThenRecent([
      dated({ id: "draft", status: "draft", featuredRank: 1 }),
      dated({ id: "archived", status: "archived" }),
      dated({ id: "published", featuredRank: 2 })
    ]);

    expect(result.map(entry => entry.id)).toEqual(["published"]);
  });
});
