import { describe, expect, it } from "vitest";
import { nextTick } from "vue";

import AreaRailLayout from "@/components/layout/AreaRailLayout.vue";
import ProjectsPage from "@/pages/[locale]/projects.vue";
import { createFakeSupabase } from "@/test-utils/fakeSupabase";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * Owner model (2026-10-27): the projects page is ONE flat list.
 *
 * Pinned projects (`featured_rank`) come first in rank order and carry a
 * visible "Pinned" marker; every other published project follows newest-first
 * by `start_date`, falling back to `published_at` when the start date is
 * absent. The TOC mirrors that flat list with one project anchor per card.
 * The old #featured/#all sections are gone; #all survives as the list anchor
 * and #featured resolves to the first pinned card for existing deep links.
 */

const CANONICAL_SLUG = "sample-community-workshop";

const EN_TRANSLATION = {
  locale: "en",
  title: "Sample Community Workshop (EN)",
  summary: "Summary (EN)",
  body: "Body (EN)"
};

const PL_TRANSLATION = {
  locale: "pl",
  title: "Przykładowy warsztat społeczny (PL)",
  summary: "Podsumowanie (PL)",
  body: "Treść (PL)"
};

function publishedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "00000000-0000-4000-8000-000000000201",
    slug: CANONICAL_SLUG,
    status: "published",
    featured_rank: 1,
    cover_path: "fixtures/projects/sample-cover.webp",
    start_date: "2026-01-10",
    end_date: "2026-03-20",
    published_at: "2026-01-05T12:00:00Z",
    updated_at: "2026-02-01T00:00:00Z",
    project_translations: [EN_TRANSLATION, PL_TRANSLATION],
    ...overrides
  };
}

function rowFor(options: {
  id: string;
  slug: string;
  title: string;
  featuredRank?: number | null;
  startDate?: string | null;
  publishedAt?: string | null;
}) {
  return {
    ...publishedRow(),
    id: options.id,
    slug: options.slug,
    featured_rank: options.featuredRank ?? null,
    start_date: options.startDate ?? null,
    published_at: options.publishedAt ?? null,
    project_translations: [{ ...EN_TRANSLATION, title: options.title }]
  };
}

function draftRow() {
  return {
    ...publishedRow(),
    id: "00000000-0000-4000-8000-000000000202",
    slug: "sample-draft-project",
    status: "draft",
    featured_rank: null,
    project_translations: [{ ...EN_TRANSLATION, title: "DRAFT LEAK" }]
  };
}

async function mountListing(
  supabase: ReturnType<typeof createFakeSupabase>["client"] | null,
  locale: "en" | "pl" | "uk" = "en",
  options: { initialRoute?: string; attachTo?: Element } = {}
) {
  const wrapper = await mountWithPlugins(ProjectsPage, {
    locale,
    supabase,
    initialRoute: options.initialRoute ?? `/${locale}/projects`,
    ...(options.attachTo ? { attachTo: options.attachTo } : {}),
    routes: [
      {
        path: "/:locale(en|pl|uk)/projects",
        name: "projects",
        component: ProjectsPage
      }
    ]
  });

  await flushPromises();
  return wrapper;
}

async function flushPromises() {
  await nextTick();
  await new Promise(resolve => setTimeout(resolve, 0));
  await nextTick();
}

describe("projects listing — flat model", () => {
  it("shows the translated empty state and fabricates nothing", async () => {
    const fake = createFakeSupabase({ tables: { projects: [] } });
    const wrapper = await mountListing(fake.client, "pl");

    expect(wrapper.text()).toContain("Brak dostępnych projektów.");
    expect(wrapper.find(".project-card").exists()).toBe(false);
  });

  it("renders one card per published project and never a leaked draft", async () => {
    const fake = createFakeSupabase({
      tables: { projects: [publishedRow(), draftRow()] }
    });
    const wrapper = await mountListing(fake.client, "pl");

    // One flat list: a ranked project appears ONCE (not once per section).
    expect(wrapper.findAll(".project-card")).toHaveLength(1);
    expect(wrapper.text()).toContain("Przykładowy warsztat społeczny (PL)");
    expect(wrapper.text()).not.toContain("DRAFT LEAK");
  });

  it("orders pinned projects by rank first, then the rest newest-first", async () => {
    const fake = createFakeSupabase({
      tables: {
        projects: [
          rowFor({
            id: "00000000-0000-4000-8000-000000000211",
            slug: "regular-old",
            title: "Regular Old",
            startDate: "2026-01-01"
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000212",
            slug: "pinned-two",
            title: "Pinned Two",
            featuredRank: 2,
            startDate: "2026-04-01"
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000213",
            slug: "regular-new",
            title: "Regular New",
            startDate: "2026-05-01"
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000214",
            slug: "pinned-one",
            title: "Pinned One",
            featuredRank: 1,
            startDate: "2026-03-01"
          })
        ]
      }
    });
    const wrapper = await mountListing(fake.client);

    const titles = wrapper
      .findAll(".project-card__title")
      .map(title => title.text());
    expect(titles).toEqual([
      "Pinned One",
      "Pinned Two",
      "Regular New",
      "Regular Old"
    ]);
  });

  it("falls back to published_at when a project has no start date", async () => {
    const fake = createFakeSupabase({
      tables: {
        projects: [
          rowFor({
            id: "00000000-0000-4000-8000-000000000221",
            slug: "dated",
            title: "Dated",
            startDate: "2026-03-01"
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000222",
            slug: "published-only",
            title: "Published Only",
            startDate: null,
            publishedAt: "2026-06-01T00:00:00Z"
          })
        ]
      }
    });
    const wrapper = await mountListing(fake.client);

    const titles = wrapper
      .findAll(".project-card__title")
      .map(title => title.text());
    expect(titles).toEqual(["Published Only", "Dated"]);
  });

  it("marks pinned cards and leaves the rest unmarked", async () => {
    const fake = createFakeSupabase({
      tables: {
        projects: [
          rowFor({
            id: "00000000-0000-4000-8000-000000000231",
            slug: "pinned",
            title: "Pinned",
            featuredRank: 1
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000232",
            slug: "plain",
            title: "Plain"
          })
        ]
      }
    });
    const wrapper = await mountListing(fake.client);

    const cards = wrapper.findAll(".project-card");
    expect(cards[0]!.get(".project-card__pinned").text()).toBe("Pinned");
    expect(cards[1]!.find(".project-card__pinned").exists()).toBe(false);
  });

  it("renders the flat TOC in card order with one project anchor per card", async () => {
    const fake = createFakeSupabase({
      tables: {
        projects: [
          rowFor({
            id: "00000000-0000-4000-8000-000000000241",
            slug: "pinned",
            title: "Pinned",
            featuredRank: 1
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000242",
            slug: "newer",
            title: "Newer",
            startDate: "2026-05-01"
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000243",
            slug: "older",
            title: "Older",
            startDate: "2026-01-01"
          })
        ]
      }
    });
    const wrapper = await mountListing(fake.client);

    const links = wrapper.findAll(".page-toc__desktop a");
    expect(links.map(link => link.attributes("href"))).toEqual([
      "#project-pinned",
      "#project-newer",
      "#project-older"
    ]);
    expect(links.map(link => link.text())).toEqual([
      "Pinned",
      "Newer",
      "Older"
    ]);

    // Flat: exactly one list level — no section headings, no nested outline.
    expect(wrapper.get(".page-toc__desktop").findAll("ul")).toHaveLength(1);
  });

  it("gives every card the same stable project anchor the TOC points at", async () => {
    const fake = createFakeSupabase({
      tables: { projects: [publishedRow()] }
    });
    const wrapper = await mountListing(fake.client);

    expect(wrapper.find(`li#project-${CANONICAL_SLUG}`).exists()).toBe(true);
    expect(wrapper.get(".page-toc__desktop a").attributes("href")).toBe(
      `#project-${CANONICAL_SLUG}`
    );
  });

  it("keeps one h1 and steps card titles to h2 (no section headings)", async () => {
    const fake = createFakeSupabase({
      tables: { projects: [publishedRow()] }
    });
    const wrapper = await mountListing(fake.client);

    expect(wrapper.findAll("h1")).toHaveLength(1);
    expect(wrapper.findAll("h2").map(heading => heading.text())).toEqual([
      "Sample Community Workshop (EN)"
    ]);
    expect(wrapper.get(".project-card__title").element.tagName).toBe("H2");
  });

  it("uses the shared About rail layout", async () => {
    const fake = createFakeSupabase({
      tables: { projects: [publishedRow()] }
    });
    const wrapper = await mountListing(fake.client);

    expect(wrapper.findComponent(AreaRailLayout).exists()).toBe(true);
    expect(wrapper.find(".area-rail__bleed").exists()).toBe(true);
    expect(wrapper.get(".area-rail__column").classes()).toContain(
      "projects-page__column"
    );
    expect(wrapper.find(".area-rail__mirror").exists()).toBe(true);
  });

  it("links a same-locale card with the canonical slug under the requested locale", async () => {
    const fake = createFakeSupabase({ tables: { projects: [publishedRow()] } });
    const wrapper = await mountListing(fake.client, "pl");

    expect(wrapper.get(".project-card__link").attributes("href")).toBe(
      `/pl/projects/${CANONICAL_SLUG}`
    );
  });

  it("links an English-stand-in card under the English owning locale", async () => {
    // Strict detail resolution requires a requested-locale translation, so a
    // card rendering English fallback text must link under /en; the slug stays
    // canonical and the fallback note still explains the substitution.
    const fake = createFakeSupabase({
      tables: {
        projects: [
          { ...publishedRow(), project_translations: [EN_TRANSLATION] }
        ]
      }
    });
    const wrapper = await mountListing(fake.client, "uk");

    expect(wrapper.get(".project-card__link").attributes("href")).toBe(
      `/en/projects/${CANONICAL_SLUG}`
    );
    expect(wrapper.get(".project-card__fallback").text()).toContain(
      "англійською"
    );
  });

  it("resolves the cover URL in the feature layer and passes it as data", async () => {
    const fake = createFakeSupabase({ tables: { projects: [publishedRow()] } });
    const wrapper = await mountListing(fake.client, "en");

    const img = wrapper.get(".project-card__cover");
    expect(img.attributes("src")).toContain(
      "public-media/fixtures/projects/sample-cover.webp"
    );
    expect(img.attributes("alt")).toBe("");
  });

  it("shows the unavailable state without a client", async () => {
    const wrapper = await mountListing(null, "en");

    expect(wrapper.text()).toContain("temporarily unavailable");
  });
});

describe("projects listing — legacy deep links", () => {
  function pinnedAndPlain() {
    return createFakeSupabase({
      tables: {
        projects: [
          rowFor({
            id: "00000000-0000-4000-8000-000000000251",
            slug: "pinned-first",
            title: "Pinned First",
            featuredRank: 1
          }),
          rowFor({
            id: "00000000-0000-4000-8000-000000000252",
            slug: "plain",
            title: "Plain",
            startDate: "2026-01-01"
          })
        ]
      }
    });
  }

  it("resolves #featured to the first pinned card", async () => {
    const fake = pinnedAndPlain();
    const wrapper = await mountListing(fake.client, "en", {
      initialRoute: "/en/projects#featured",
      attachTo: document.body
    });

    expect(document.activeElement).toBe(
      wrapper.get("#project-pinned-first h2").element
    );
    wrapper.unmount();
  });

  it("keeps #all landing on the list's first card", async () => {
    const fake = pinnedAndPlain();
    const wrapper = await mountListing(fake.client, "en", {
      initialRoute: "/en/projects#all",
      attachTo: document.body
    });

    expect(wrapper.find("ul#all").exists()).toBe(true);
    expect(document.activeElement).toBe(
      wrapper.get("#project-pinned-first h2").element
    );
    wrapper.unmount();
  });
});
