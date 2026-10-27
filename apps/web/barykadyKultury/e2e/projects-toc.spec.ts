import { expect, type Page } from "@playwright/test";

import { mockSupabaseRest } from "./support/mocks";
import { test } from "./support/network-guard";

/**
 * Projects TOC + shared rail (owner model, 2026-10-27).
 *
 * Contract under test:
 *  - the projects page uses the SAME AreaRailLayout as About: the TOC docks
 *    at the viewport edge and the content column stays centered;
 *  - the TOC is a FLAT list of every project, in card order, with one stable
 *    `#project-<slug>` anchor per card (no section headings, no nesting);
 *  - clicking a TOC entry scrolls to the card and focuses its heading;
 *  - with 20 projects the rail scrolls internally (keyboard-accessible links,
 *    no clipped last item) and stays sticky under the header;
 *  - the legacy #featured/#all deep links still land on the list.
 */

interface FixtureOptions {
  id: string;
  slug: string;
  title: string;
  featuredRank: number | null;
  startDate: string | null;
  publishedAt: string | null;
}

function projectRow(options: FixtureOptions) {
  return {
    id: options.id,
    slug: options.slug,
    status: "published",
    featured_rank: options.featuredRank,
    cover_path: null,
    start_date: options.startDate,
    end_date: null,
    published_at: options.publishedAt,
    updated_at: "2026-01-01T00:00:00Z",
    project_translations: [
      {
        locale: "en",
        title: options.title,
        summary: `Fixture summary for ${options.title}.`
      }
    ]
  };
}

/**
 * Three pinned rows (ranks 1–3) plus seventeen dated rows. "Project 17" has
 * no start_date and therefore exercises the published_at fallback; it is the
 * newest regular row. The remaining rows descend from 2026-01-16 to
 * 2026-01-01, so the expected order is deterministic.
 */
const PINNED = [
  projectRow({
    id: "00000000-0000-4000-8000-000000000301",
    slug: "pinned-first",
    title: "Pinned First",
    featuredRank: 1,
    startDate: null,
    publishedAt: "2025-01-01T00:00:00Z"
  }),
  projectRow({
    id: "00000000-0000-4000-8000-000000000302",
    slug: "pinned-second",
    title: "Pinned Second",
    featuredRank: 2,
    startDate: null,
    publishedAt: "2025-01-02T00:00:00Z"
  }),
  projectRow({
    id: "00000000-0000-4000-8000-000000000303",
    slug: "pinned-third",
    title: "Pinned Third",
    featuredRank: 3,
    startDate: null,
    publishedAt: "2025-01-03T00:00:00Z"
  })
];

const REGULAR = Array.from({ length: 17 }, (_, index) => {
  const day = 17 - index;
  const padded = String(day).padStart(2, "0");
  return projectRow({
    id: `00000000-0000-4000-8000-0000000004${padded}`,
    slug: `project-${padded}`,
    title: `Project ${padded}`,
    featuredRank: null,
    startDate: day === 17 ? null : `2026-01-${padded}`,
    publishedAt: day === 17 ? "2026-02-01T00:00:00Z" : null
  });
});

const PROJECTS = [...PINNED, ...REGULAR];

const EXPECTED_TITLES = [
  "Pinned First",
  "Pinned Second",
  "Pinned Third",
  ...Array.from({ length: 17 }, (_, index) => {
    const day = 17 - index;
    return `Project ${String(day).padStart(2, "0")}`;
  })
];

const EXPECTED_SLUGS = [
  "pinned-first",
  "pinned-second",
  "pinned-third",
  ...Array.from({ length: 17 }, (_, index) => {
    const day = 17 - index;
    return `project-${String(day).padStart(2, "0")}`;
  })
];

async function gotoProjects(page: Page): Promise<void> {
  await mockSupabaseRest(page, { responses: { projects: PROJECTS } });
  await page.goto("/en/projects");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Projects");
}

test.describe("projects TOC — flat rail", () => {
  test.use({ viewport: { width: 1440, height: 720 } });

  test("lists every project in card order as one flat TOC", async ({
    page
  }) => {
    await gotoProjects(page);

    const links = page.locator(".page-toc__desktop a");
    await expect(links).toHaveCount(PROJECTS.length);
    await expect(links).toHaveText(EXPECTED_TITLES);

    const hrefs = await links.evaluateAll(nodes =>
      nodes.map(node => node.getAttribute("href"))
    );
    expect(hrefs).toEqual(EXPECTED_SLUGS.map(slug => `#project-${slug}`));

    // Flat: exactly one list level; no nested outline and no section rows.
    await expect(page.locator(".page-toc__desktop ul")).toHaveCount(1);
  });

  test("orders pinned rows first, then the rest newest-first", async ({
    page
  }) => {
    await gotoProjects(page);

    await expect(page.locator(".project-card__title")).toHaveText(
      EXPECTED_TITLES
    );

    // Only the three pinned cards carry the visible marker.
    await expect(page.locator(".project-card__pinned")).toHaveCount(3);
    await expect(
      page.locator(".project-card").nth(0).locator(".project-card__pinned")
    ).toHaveText("Pinned");
    await expect(
      page.locator(".project-card").nth(3).locator(".project-card__pinned")
    ).toHaveCount(0);
  });

  test("a TOC click scrolls to the card and focuses its heading", async ({
    page
  }) => {
    await gotoProjects(page);

    // A row deep in the list: the rail must scroll it into view, then the
    // page must move focus to the card heading (WCAG focus-not-obscured).
    const index = 15;
    const title = EXPECTED_TITLES[index]!;
    const slug = EXPECTED_SLUGS[index]!;

    await page.locator(".page-toc__desktop a", { hasText: title }).click();

    await expect(page.locator(`#project-${slug} h2`)).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`#project-${slug}$`));
  });

  test("the rail scrolls internally and never clips the last item", async ({
    page
  }) => {
    await gotoProjects(page);

    const nav = page.getByRole("navigation", { name: "On this page" });
    const metrics = await nav.evaluate(element => ({
      overflowY: getComputedStyle(element).overflowY,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight
    }));

    // The rail is its own scroll region because 20 entries cannot fit under
    // the sticky header. Its links are the keyboard path: tabbing to a link
    // scrolls the region (WCAG 2.1.1), so no extra tab stop is needed.
    expect(metrics.overflowY).toBe("auto");
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);

    await nav.evaluate(element => {
      element.scrollTop = element.scrollHeight;
    });

    const navBox = await nav.boundingBox();
    const lastBox = await page
      .locator(".page-toc__desktop a")
      .last()
      .boundingBox();

    expect(navBox).not.toBeNull();
    expect(lastBox).not.toBeNull();
    expect(lastBox!.y).toBeGreaterThanOrEqual(navBox!.y - 1);
    expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(
      navBox!.y + navBox!.height + 1
    );

    // Sticky under the 3.75rem header after the page itself scrolls. Keep
    // the scroll modest: the nav is 624 px tall at this viewport, so a very
    // large scroll would reach the wrapper's bottom and (correctly) stop
    // sticking — that is the containment rule, not a layout bug.
    await page.evaluate(() => window.scrollTo(0, 200));
    const stickyBox = await nav.boundingBox();
    expect(stickyBox!.y).toBeGreaterThanOrEqual(60);
    expect(stickyBox!.y).toBeLessThanOrEqual(88);
  });

  test("legacy #featured and #all deep links still land on the list", async ({
    page
  }) => {
    await gotoProjects(page);

    await page.goto("/en/projects#featured");
    await expect(page.locator("#project-pinned-first h2")).toBeFocused();

    await page.goto("/en/projects#all");
    await expect(page.locator("#project-pinned-first h2")).toBeFocused();
  });

  test("uses the shared About rail: docked TOC, centered column, no overflow", async ({
    page
  }) => {
    await gotoProjects(page);

    const navBox = await page
      .getByRole("navigation", { name: "On this page" })
      .boundingBox();
    const columnBox = await page
      .locator(".projects-page__column")
      .boundingBox();

    expect(navBox).not.toBeNull();
    expect(columnBox).not.toBeNull();
    expect(navBox!.x).toBeLessThanOrEqual(20);
    expect(navBox!.x + navBox!.width).toBeLessThan(columnBox!.x);

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      ),
      "no horizontal overflow at 1440 px"
    ).toBe(false);
  });
});
