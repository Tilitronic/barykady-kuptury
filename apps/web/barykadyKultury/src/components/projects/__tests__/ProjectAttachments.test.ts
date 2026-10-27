import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import ProjectAttachments from "@/components/projects/ProjectAttachments.vue";
import {
  listProjectAttachments,
  type ProjectAttachment
} from "@/features/projects/attachments";
import type { ContentResult } from "@/shared/content/result";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * Spec axis: UI LANE "project attachments" (owner request on top of c6da501).
 *
 * WHY the data module is mocked here: the component's contract is what it
 * DOES with a resolved ContentResult (render / hide), while the query shape
 * and row mapping are already proven in `features/projects/__tests__`
 * (c6da501). Controlling the promise directly is what lets the stale-switch
 * race below be deterministic instead of timing-luck.
 *
 * The section is supplementary content: it renders ONLY when at least one
 * attachment exists, and a failed query hides it instead of showing an error
 * block (a visitor cannot retry or fix a database read; the project body
 * remains the story). Links carry the safe-window contract: target=_blank
 * with rel="noopener noreferrer", an icon affordance (never colour alone)
 * and an SR-only "opens in a new tab" suffix (docs/DESIGN_SYSTEM.md §6).
 */

vi.mock("@/features/projects/attachments", async importOriginal => {
  const actual =
    await importOriginal<typeof import("@/features/projects/attachments")>();
  return { ...actual, listProjectAttachments: vi.fn() };
});

const mockedList = vi.mocked(listProjectAttachments);

const PROJECT_ID = "00000000-0000-4000-8000-000000000201";

/** Success envelope in the domain shape the data module actually returns. */
function ok(
  items: readonly ProjectAttachment[]
): ContentResult<ProjectAttachment> {
  return { kind: "ok", items };
}

async function mountAttachments(projectId = PROJECT_ID) {
  const wrapper = await mountWithPlugins(ProjectAttachments, {
    props: { projectId },
    supabase: null
  });
  await flushPromises();
  return wrapper;
}

describe("ProjectAttachments (public)", () => {
  it("renders nothing at all when the project has no attachments", async () => {
    mockedList.mockResolvedValue({ kind: "empty" });
    const wrapper = await mountAttachments();

    expect(wrapper.find(".project-attachments").exists()).toBe(false);
    expect(wrapper.text()).toBe("");
  });

  it("renders nothing — not an error block — when the query fails", async () => {
    // Supplementary content never surfaces a database failure or a raw
    // message to a visitor (the data module's `unavailable` contract).
    mockedList.mockResolvedValue({ kind: "unavailable" });
    const wrapper = await mountAttachments();

    expect(wrapper.find(".project-attachments").exists()).toBe(false);
    expect(wrapper.text()).toBe("");
  });

  it("renders the ordered links with the safe-window contract", async () => {
    mockedList.mockResolvedValue(
      ok([
        {
          id: "a1",
          label: "Project report",
          url: "https://drive.google.com/file/d/report-1",
          sortOrder: 1
        },
        {
          id: "a2",
          label: "Photo gallery",
          url: "https://drive.google.com/drive/folders/gallery-1",
          sortOrder: 2
        }
      ])
    );
    const wrapper = await mountAttachments();

    const links = wrapper.findAll(".project-attachments__link");
    expect(links).toHaveLength(2);
    // Display order comes from the data module (sort_order, created_at) and
    // must not be reshuffled here.
    expect(links[0]!.attributes("href")).toBe(
      "https://drive.google.com/file/d/report-1"
    );
    expect(links[1]!.text()).toContain("Photo gallery");

    for (const link of links) {
      expect(link.attributes("target")).toBe("_blank");
      expect(link.attributes("rel")).toBe("noopener noreferrer");
      // Keyboard focus visibility uses the site focus-ring hook.
      expect(link.classes()).toContain("focus-ring");
      // The "new tab" promise is announced, not just implied by colour.
      expect(link.find("span.sr-only").text()).toBe("opens in a new tab");
      // …plus a decorative icon so the affordance is not text-only either.
      expect(link.find("svg").attributes("aria-hidden")).toBe("true");
    }
  });

  it("titles the section as an h2 wired by aria-labelledby", async () => {
    mockedList.mockResolvedValue(
      ok([
        {
          id: "a1",
          label: "Report",
          url: "https://drive.google.com/file/d/x",
          sortOrder: 1
        }
      ])
    );
    const wrapper = await mountAttachments();

    const heading = wrapper.get(".project-attachments__title");
    expect(heading.element.tagName).toBe("H2");
    expect(heading.text()).toBe("Attachments");
    expect(
      wrapper.get(".project-attachments").attributes("aria-labelledby")
    ).toBe(heading.attributes("id"));
  });

  it("keeps only the newest response when project ids switch mid-flight", async () => {
    // WHY this seam: the detail page reuses the component while the route
    // param changes, so a slow first response must never overwrite the
    // newer project's (empty) set.
    mockedList
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            setTimeout(
              () =>
                resolve(
                  ok([
                    {
                      id: "old",
                      label: "Old project link",
                      url: "https://a.test/",
                      sortOrder: 1
                    }
                  ])
                ),
              20
            );
          })
      )
      .mockImplementationOnce(async () => ({ kind: "empty" }));

    const wrapper = await mountAttachments("project-a");
    await wrapper.setProps({ projectId: "project-b" });
    await flushPromises();
    expect(wrapper.find(".project-attachments").exists()).toBe(false);

    // The slow response for the FIRST project lands after the switch; the
    // stale token must drop it.
    await new Promise(resolve => setTimeout(resolve, 30));
    await flushPromises();
    expect(wrapper.find(".project-attachments").exists()).toBe(false);
    expect(mockedList).toHaveBeenCalledTimes(2);
  });
});
