import { expect, type Page } from "@playwright/test";

import { checkA11y } from "./support/a11y";
import {
  CALENDAR_EVENTS_FIXTURE,
  type CalendarEvent
} from "./fixtures/calendar-events";
import { mockCalendarEvents, mockSupabaseRest } from "./support/mocks";
import { test } from "./support/network-guard";

/**
 * T-025 — Homepage composition journeys.
 *
 * The homepage consumes the same mocked seams as the listing pages:
 * `mockCalendarEvents` for the adapter and `mockSupabaseRest` for
 * `site_pages` / `projects` / `calendar_event_links` (docs/TESTING.md §2:
 * deterministic fixtures, no live services). The fixtures deliberately
 * include the worst cases — a draft project and a fourth upcoming event —
 * so the ordering, the cap and the published-only rule are proven in the
 * browser, not only in component tests.
 */

const MISSION_BODY = "HOME-INTRO body rendered from site_pages.";
const FIRST_FEATURED = "First Featured Project (Fictional)";
const SECOND_FEATURED = "Second Featured Project (Fictional)";
const DRAFT_TITLE = "Draft Project Must Not Leak";

const HOME_PAGE_FIXTURE = [
  {
    id: "00000000-0000-4000-8000-000000000100",
    page_key: "home",
    status: "published",
    updated_at: "2026-02-01T00:00:00Z",
    site_page_translations: [
      {
        locale: "en",
        title: "Barykady Kultury",
        body: `## Who we are\n\n${MISSION_BODY}`,
        meta_description: null,
        needs_review: false
      }
    ]
  }
];

const FEATURED_PROJECTS_FIXTURE = [
  {
    id: "00000000-0000-4000-8000-000000000202",
    slug: "second-featured-project",
    status: "published",
    featured_rank: 2,
    cover_path: null,
    start_date: null,
    end_date: null,
    updated_at: "2026-02-02T00:00:00Z",
    project_translations: [
      {
        locale: "en",
        title: SECOND_FEATURED,
        summary: "Second in the configured order.",
        body: "B."
      }
    ]
  },
  {
    id: "00000000-0000-4000-8000-000000000201",
    slug: "first-featured-project",
    status: "published",
    featured_rank: 1,
    cover_path: null,
    start_date: null,
    end_date: null,
    updated_at: "2026-02-01T00:00:00Z",
    project_translations: [
      {
        locale: "en",
        title: FIRST_FEATURED,
        summary: "First in the configured order.",
        body: "A."
      }
    ]
  },
  {
    id: "00000000-0000-4000-8000-000000000203",
    slug: "not-featured-project",
    status: "published",
    featured_rank: null,
    cover_path: null,
    start_date: null,
    end_date: null,
    updated_at: "2026-02-03T00:00:00Z",
    project_translations: [
      {
        locale: "en",
        title: "Not Featured Project",
        summary: "Newest but not featured.",
        body: "C."
      }
    ]
  },
  {
    id: "00000000-0000-4000-8000-000000000299",
    slug: "draft-project-leak",
    status: "draft",
    featured_rank: 0,
    cover_path: null,
    start_date: null,
    end_date: null,
    updated_at: "2026-02-04T00:00:00Z",
    project_translations: [
      {
        locale: "en",
        title: DRAFT_TITLE,
        summary: "Draft summary must not leak.",
        body: "DRAFT BODY"
      }
    ]
  }
];

const UNFEATURED_PROJECTS_FIXTURE = [
  {
    ...FEATURED_PROJECTS_FIXTURE[2]!,
    updated_at: "2026-01-01T00:00:00Z"
  },
  {
    ...FEATURED_PROJECTS_FIXTURE[1]!,
    featured_rank: null,
    updated_at: "2026-03-01T00:00:00Z"
  },
  {
    ...FEATURED_PROJECTS_FIXTURE[0]!,
    featured_rank: null,
    updated_at: "2026-02-15T00:00:00Z"
  },
  FEATURED_PROJECTS_FIXTURE[3]!
];

// A third event beyond the shared fixture pair, so the "nearest three" cap
// and the soonest-first order are both observable.
const THIRD_EVENT: CalendarEvent = {
  id: "fixture-event-third",
  title: "Sample third event",
  start: "2030-07-01T09:00:00+02:00",
  end: null,
  allDay: false,
  timezone: "Europe/Warsaw",
  location: null,
  description: null,
  registrationUrl: null
};

async function gotoHome(
  page: Page,
  options: {
    sitePages?: unknown[];
    projects?: unknown[];
    calendarStatus?: number;
    events?: CalendarEvent[];
  } = {}
): Promise<void> {
  await mockSupabaseRest(page, {
    responses: {
      site_pages: options.sitePages ?? HOME_PAGE_FIXTURE,
      projects: options.projects ?? FEATURED_PROJECTS_FIXTURE,
      calendar_event_links: []
    }
  });
  await mockCalendarEvents(page, {
    events: options.events ?? [THIRD_EVENT, ...CALENDAR_EVENTS_FIXTURE],
    status: options.calendarStatus ?? 200
  });
  await page.goto("/en");
}

/** Fails on serious findings too, beyond the helper's critical-only default. */
async function expectNoSeriousViolations(page: Page): Promise<void> {
  const results = await checkA11y(page);
  const serious = results.violations.filter(
    violation => violation.impact === "serious"
  );

  expect(
    serious,
    `axe found ${serious.length} serious violation(s): ${serious
      .map(violation => violation.id)
      .join(", ")}`
  ).toHaveLength(0);
}

test.describe("homepage", () => {
  test("composes mission, nearest events and featured projects in order", async ({
    page
  }) => {
    await gotoHome(page);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Barykady Kultury"
    );

    // M1 (T-025 review): assert the outline explicitly so axe's MODERATE
    // heading-order finding can never hide a regression. One h1, exactly the
    // four section h2s, card/authored headings at h3.
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "Our mission",
      "Upcoming events",
      "Featured projects",
      "Explore"
    ]);
    await expect(
      page.getByRole("heading", { level: 3, name: "Who we are" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 3, name: "Sample timed event" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 3, name: FIRST_FEATURED })
    ).toBeVisible();

    await expect(page.getByText(MISSION_BODY)).toBeVisible();

    // Nearest three, soonest-first: the 2030-05 timed event, the 2030-06
    // all-day event, the 2030-07 event; nothing else.
    const eventCards = page.locator(".event-card");
    await expect(eventCards).toHaveCount(3);
    await expect(eventCards.nth(0)).toContainText("Sample timed event");
    await expect(eventCards.nth(1)).toContainText("Sample all-day event");
    await expect(eventCards.nth(2)).toContainText("Sample third event");

    // Featured order honoured (rank 1 before rank 2) and the rail FILLS its
    // five slots with the remaining published project (T-050: one
    // `pinnedThenRecent` selection shared with the listing page). The draft
    // never appears. Three published rows exist, so the rail shows three.
    const projectCards = page.locator(".project-card");
    await expect(projectCards).toHaveCount(3);
    await expect(projectCards.nth(0)).toContainText(FIRST_FEATURED);
    await expect(projectCards.nth(1)).toContainText(SECOND_FEATURED);
    await expect(projectCards.nth(2)).toContainText("Not Featured Project");
    await expect(page.locator("body")).not.toContainText(DRAFT_TITLE);

    // Explore routes and the section view-all links exist.
    await expect(
      page.getByRole("link", { name: "All events" })
    ).toHaveAttribute("href", /\/en\/events$/);
    await expect(
      page.getByRole("link", { name: "All projects" })
    ).toHaveAttribute("href", /\/en\/projects$/);

    // The CTA is unconfigured in this build: nothing is invented.
    await expect(page.locator(".home__cta")).toHaveCount(0);

    await expectNoSeriousViolations(page);
  });

  test("renders the localized lede directly under the h1", async ({ page }) => {
    await gotoHome(page);

    const lede = page.locator(".home__lede");
    await expect(lede).toBeVisible();
    // M3 (T-025 review): the description already present in every catalogue
    // is the homepage lede — no invented copy. The key stays under i18n.
    await expect(lede).toHaveText(
      "Official website of the Barykady Kultury association."
    );
  });

  test("an empty mission shows the pending copy and keeps every other section", async ({
    page
  }) => {
    await gotoHome(page, { sitePages: [] });

    const mission = page.locator(".home-mission");
    // M2: "This page is not available." is wrong here — the page exists, the
    // story is pending. The mission section owns its own empty state.
    await expect(mission.locator(".home__state")).toHaveText(
      "Our story is being prepared — check back soon."
    );
    await expect(mission).not.toContainText("This page is not available.");
    await expect(mission).not.toContainText(MISSION_BODY);

    // The remaining independent sections are unaffected (rail fills to the
    // three published rows the fixture carries).
    await expect(page.locator(".project-card")).toHaveCount(3);
    await expect(page.locator(".event-card")).toHaveCount(3);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Barykady Kultury"
    );

    await expectNoSeriousViolations(page);
  });

  test("fills the rail with the shared pinned-then-recent selection when nothing is pinned", async ({
    page
  }) => {
    await gotoHome(page, {
      projects: UNFEATURED_PROJECTS_FIXTURE,
      events: []
    });

    // No row carries a rank or a start date: the recent pass sorts by
    // published_at (absent on this fixture) and the id tie-break makes the
    // order stable — the same selection the projects listing page shows.
    const projectCards = page.locator(".project-card");
    await expect(projectCards).toHaveCount(3);
    await expect(projectCards.nth(0)).toContainText(FIRST_FEATURED); // id 201
    await expect(projectCards.nth(1)).toContainText(SECOND_FEATURED); // id 202
    await expect(projectCards.nth(2)).toContainText("Not Featured Project"); // id 203
    await expect(page.locator("body")).not.toContainText(DRAFT_TITLE);

    // T-050 AC4: with no upcoming events the whole section disappears — no
    // heading, no anchor, no "view all" link, not just its body.
    await expect(page.locator("#upcoming")).toHaveCount(0);
    await expect(page.locator(".home-events")).toHaveCount(0);
  });

  test("a calendar 502 leaves mission and projects intact with a compact error", async ({
    page
  }) => {
    await gotoHome(page, { calendarStatus: 502 });

    await expect(page.getByText(MISSION_BODY)).toBeVisible();
    await expect(page.locator(".project-card")).toHaveCount(3);
    await expect(page.locator(".home-events__state")).toContainText(
      "The event calendar is temporarily unavailable."
    );
    await expect(
      page.locator(".home-events .section-shell__view-all")
    ).toBeVisible();

    await expectNoSeriousViolations(page);
  });

  test("renders at 320 px without horizontal overflow", async ({ page }) => {
    await gotoHome(page);
    await page.setViewportSize({ width: 320, height: 640 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
  });

  // T-050 UI lane — carousel mechanics.
  test.describe("carousels", () => {
    /** Six published rows: more than the rail can ever show. */
    const RAIL_PROJECTS = [
      ...FEATURED_PROJECTS_FIXTURE,
      {
        ...FEATURED_PROJECTS_FIXTURE[0]!,
        id: "00000000-0000-4000-8000-000000000204",
        slug: "fourth-project",
        featured_rank: null,
        start_date: "2026-04-01",
        project_translations: [
          { locale: "en", title: "Fourth Project", summary: "s", body: "b" }
        ]
      },
      {
        ...FEATURED_PROJECTS_FIXTURE[0]!,
        id: "00000000-0000-4000-8000-000000000205",
        slug: "fifth-project",
        featured_rank: null,
        start_date: "2026-05-01",
        project_translations: [
          { locale: "en", title: "Fifth Project", summary: "s", body: "b" }
        ]
      },
      {
        ...FEATURED_PROJECTS_FIXTURE[0]!,
        id: "00000000-0000-4000-8000-000000000206",
        slug: "sixth-project",
        featured_rank: null,
        start_date: "2026-06-01",
        project_translations: [
          { locale: "en", title: "Sixth Project", summary: "s", body: "b" }
        ]
      }
    ];

    test("shows exactly five slots and hides the sixth project at 1440 px", async ({
      page
    }) => {
      await gotoHome(page, { projects: RAIL_PROJECTS });
      await page.setViewportSize({ width: 1440, height: 900 });

      // Six published rows: 2 pinned + 4 fillers. The fillers are dated
      // 2026-04/05/06 while "Not Featured Project" (id 203) carries no
      // dates — `pinnedThenRecent` sorts undated rows last, so exactly it
      // misses the five slots.
      const cards = page.locator(".home-projects .project-card");
      await expect(cards).toHaveCount(5);
      await expect(cards.nth(0)).toContainText(FIRST_FEATURED);
      await expect(cards.nth(1)).toContainText(SECOND_FEATURED);
      await expect(cards.nth(2)).toContainText("Sixth Project"); // 2026-06
      await expect(cards.nth(3)).toContainText("Fifth Project"); // 2026-05
      await expect(cards.nth(4)).toContainText("Fourth Project"); // 2026-04
      await expect(page.locator("body")).not.toContainText(
        "Not Featured Project"
      );

      // Five selected rows are all visible without scrolling the rail: the
      // fifth card's right edge sits inside the viewport.
      const fifthBox = await cards.nth(4).boundingBox();
      expect(fifthBox).not.toBeNull();
      const fits =
        fifthBox!.x + fifthBox!.width <=
        (await page.evaluate(() => window.innerWidth));
      expect(fits, "the fifth slot is not fully visible at 1440 px").toBe(true);

      // Everything fits: both ends are reached, both buttons disabled.
      // (The controls are siblings of the rail inside `.card-carousel`.)
      const carousel = page.locator(".home-projects .card-carousel");
      await expect(
        carousel.getByRole("button", { name: "Previous item" })
      ).toBeDisabled();
      await expect(
        carousel.getByRole("button", { name: "Next item" })
      ).toBeDisabled();
    });

    test("the rail scrolls with prev/next: start edge disabled, next moves, end edge disables back", async ({
      page
    }) => {
      await gotoHome(page, { projects: RAIL_PROJECTS });
      await page.setViewportSize({ width: 768, height: 900 });

      const rail = page.locator(".home-projects .card-carousel__rail");
      await expect(rail).toHaveCount(1);
      await expect(rail).toBeVisible();

      const carousel = page.locator(".home-projects .card-carousel");
      const previous = carousel.getByRole("button", {
        name: "Previous item"
      });
      const next = carousel.getByRole("button", { name: "Next item" });
      await expect(previous).toBeDisabled();
      await expect(next).toBeEnabled();

      await next.click();
      await expect
        .poll(() => rail.evaluate(element => element.scrollLeft))
        .toBeGreaterThan(0);
      await expect(previous).toBeEnabled();

      // Reach the end edge: three clicks at 3 visible slots (6 rows) puts
      // the last card in view.
      await next.click();
      await next.click();
      await expect
        .poll(() =>
          rail.evaluate(
            element =>
              element.scrollLeft + element.clientWidth >=
              element.scrollWidth - 2
          )
        )
        .toBe(true);
      await expect(next).toBeDisabled();

      await expectNoSeriousViolations(page);
    });

    test("the events rail caps at five cards and every card offers add-to-calendar", async ({
      page
    }) => {
      // Seven upcoming events: the two shared fixtures (May timed, June
      // all-day), the third (July) and four extras — only the soonest five
      // may enter the rail.
      const extras: CalendarEvent[] = [4, 5, 6, 7].map(day => ({
        id: `fixture-event-extra-${day}`,
        title: `Extra event ${day}`,
        start: `2030-06-0${day}T09:00:00+02:00`,
        end: null,
        allDay: false,
        timezone: "Europe/Warsaw",
        location: null,
        description: null,
        registrationUrl: null
      }));
      await gotoHome(page, {
        events: [...extras, THIRD_EVENT, ...CALENDAR_EVENTS_FIXTURE]
      });

      const cards = page.locator(".home-events .event-card");
      await expect(cards).toHaveCount(5);
      // Soonest-first: May timed, June all-day, June extras 4–6; the July
      // third event and extra 7 are past the five slots.
      await expect(cards.nth(0)).toContainText("Sample timed event");
      await expect(cards.nth(4)).toContainText("Extra event 6");
      await expect(page.locator("body")).not.toContainText("Extra event 7");
      await expect(page.locator("body")).not.toContainText(
        "Sample third event"
      );

      // The rail region carries its accessible name, and every card links
      // to a prefilled Google Calendar entry.
      await expect(
        page.locator(".home-events [role='region']")
      ).toHaveAccessibleName("Upcoming events");
      await expect(
        page.locator(".home-events .event-card__calendar")
      ).toHaveCount(5);
    });
  });
});
