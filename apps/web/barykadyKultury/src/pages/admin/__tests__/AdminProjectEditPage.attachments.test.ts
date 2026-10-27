import { flushPromises } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import AdminProjectEditPage from "@/pages/admin/AdminProjectEditPage.vue";
import { createFakeSupabase } from "@/test-utils/fakeSupabase";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * Spec axis: UI LANE "project attachments" requirement 2 — the save ORDER.
 *
 * Why attachments save AFTER the project: a brand-new project has no id
 * until `save_project_v1` resolves, and `set_project_attachments_v1` replaces
 * the set FOR that id. The same ordering also means a failed attachment write
 * can never undo or shadow a successful project row — but it must stop the
 * success message, or the form would claim "saved" for a half-finished save.
 *
 * The fake Supabase serves per-call RPC envelopes in order
 * (`rpcResults`), so these tests assert the exact RPC sequence without a
 * network (docs/TESTING.md §2).
 */

const PROJECT_ID = "00000000-0000-4000-8000-000000000901";

function projectRow() {
  return {
    id: PROJECT_ID,
    slug: "attachments-project",
    status: "draft" as const,
    featured_rank: null,
    cover_path: null,
    start_date: null,
    end_date: null,
    published_at: null,
    updated_at: "2026-06-01T12:00:00.000Z",
    project_translations: [
      {
        project_id: PROJECT_ID,
        locale: "en" as const,
        title: "Attachments project",
        summary: "Summary.",
        body: "Body."
      }
    ]
  };
}

function attachmentRow(
  id: string,
  label: string,
  url: string,
  sort_order: number
) {
  return {
    id,
    label,
    url,
    sort_order,
    project_id: PROJECT_ID,
    created_at: "2026-06-01T12:00:00.000Z"
  };
}

async function mountEdit(
  fake: ReturnType<typeof createFakeSupabase>,
  route: string
) {
  const wrapper = await mountWithPlugins(AdminProjectEditPage, {
    initialRoute: route,
    supabase: fake.client,
    routes: [
      {
        path: "/:locale(en|pl|uk)/admin/projects/new",
        component: AdminProjectEditPage
      },
      {
        path: "/:locale(en|pl|uk)/admin/projects/:id",
        component: AdminProjectEditPage
      }
    ]
  });
  await flushPromises();
  return wrapper;
}

async function addAttachmentRow(
  wrapper: Awaited<ReturnType<typeof mountEdit>>,
  label: string,
  url: string
) {
  await wrapper.get("[data-testid='attachment-add']").trigger("click");
  await flushPromises();
  const count = wrapper.findAll("[data-testid='attachment-url']").length;
  await wrapper
    .findAll("[data-testid='attachment-label']")
    [count - 1]!.setValue(label);
  await wrapper
    .findAll("[data-testid='attachment-url']")
    [count - 1]!.setValue(url);
  await flushPromises();
}

describe("AdminProjectEditPage attachments", () => {
  it("lists the stored attachments as editable rows on load", async () => {
    const fake = createFakeSupabase({
      tables: {
        projects: [projectRow()],
        project_attachments: [
          attachmentRow(
            "a1",
            "Report",
            "https://drive.google.com/file/d/one",
            1
          ),
          attachmentRow(
            "a2",
            "Gallery",
            "https://drive.google.com/drive/folders/two",
            2
          )
        ]
      }
    });
    const wrapper = await mountEdit(fake, `/en/admin/projects/${PROJECT_ID}`);

    const labels = wrapper.findAll("[data-testid='attachment-label']");
    expect(labels).toHaveLength(2);
    expect((labels[0]!.element as HTMLInputElement).value).toBe("Report");
    expect(
      (
        wrapper.findAll("[data-testid='attachment-url']")[1]!
          .element as HTMLInputElement
      ).value
    ).toBe("https://drive.google.com/drive/folders/two");
  });

  it("saves the project FIRST, then replaces the attachments for its id", async () => {
    // WHY two-step: a new project has no id before `save_project_v1`
    // resolves; the attachment RPC is keyed by that id. The projects table
    // stays EMPTY for the slug pre-check (the fake ignores `eq`), so this
    // journey asserts the RPC sequence itself, not the post-save chrome.
    const fake = createFakeSupabase({
      tables: { projects: [], project_attachments: [] },
      rpc: { data: PROJECT_ID }
    });
    const wrapper = await mountEdit(fake, "/en/admin/projects/new");

    await wrapper.get("[data-testid='project-slug']").setValue("my-project");
    await wrapper.get("[data-testid='project-title']").setValue("Title");
    await wrapper.get("[data-testid='project-summary']").setValue("Summary.");
    await addAttachmentRow(
      wrapper,
      "Regulamin",
      "https://drive.google.com/file/d/rules"
    );

    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(fake.rpcCalls.map(call => call.name)).toEqual([
      "save_project_v1",
      "set_project_attachments_v1"
    ]);
    // The attachment write uses the id the SAVE returned, not the route.
    const attachmentsCall = fake.rpcCalls[1]!;
    expect(attachmentsCall.args).toMatchObject({
      p_project_id: PROJECT_ID,
      p_attachments: [
        { label: "Regulamin", url: "https://drive.google.com/file/d/rules" }
      ]
    });
  });

  it("skips the attachment RPC when the editor was left untouched", async () => {
    // WHY: `set_project_attachments_v1` is an atomic FULL replacement.
    // Sending an unchanged set is a pointless write; sending a stale set
    // after a failed load would DELETE links the admin never saw.
    const fake = createFakeSupabase({
      tables: {
        projects: [projectRow()],
        project_attachments: [
          attachmentRow("a1", "Report", "https://a.test/", 1)
        ]
      },
      rpc: { data: PROJECT_ID }
    });
    const wrapper = await mountEdit(fake, `/en/admin/projects/${PROJECT_ID}`);

    await wrapper.get("[data-testid='project-title']").setValue("Edited");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(fake.rpcCalls.map(call => call.name)).toEqual(["save_project_v1"]);
  });

  it("an attachment write failure after the project save surfaces an error, never 'saved'", async () => {
    // The project row IS persisted; the message must not claim full success
    // either. Vocabulary note: the committed i18n set has no
    // attachments-specific SAVE-failure message (only field-level
    // `attachmentInvalid`), so transport failures reuse the closest
    // existing error string rather than inventing copy (AGENTS.md rule 6).
    const fake = createFakeSupabase({
      tables: { projects: [projectRow()], project_attachments: [] },
      rpcResults: [
        { data: PROJECT_ID }, // save_project_v1
        {
          error: { message: "permission denied", code: "42501" }
        } // set_project_attachments_v1
      ]
    });
    const wrapper = await mountEdit(fake, `/en/admin/projects/${PROJECT_ID}`);

    await addAttachmentRow(wrapper, "Report", "https://a.test/");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(fake.rpcCalls.map(call => call.name)).toEqual([
      "save_project_v1",
      "set_project_attachments_v1"
    ]);
    const status = wrapper.get("[data-testid='project-status-message']");
    expect(status.text()).toBe("The project could not be saved. Try again.");
    expect(wrapper.html()).not.toContain("Draft saved.");
  });

  it("maps the RPC rejection 22023 to the localized field guidance", async () => {
    const fake = createFakeSupabase({
      tables: { projects: [projectRow()], project_attachments: [] },
      rpcResults: [
        { data: PROJECT_ID },
        {
          error: {
            message: "attachment url must be https",
            code: "22023"
          }
        }
      ]
    });
    const wrapper = await mountEdit(fake, `/en/admin/projects/${PROJECT_ID}`);

    await addAttachmentRow(wrapper, "Bad", "https://b.test/");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(wrapper.get("[data-testid='project-status-message']").text()).toBe(
      "Enter a valid https link."
    );
  });

  it("blocks every write when a row fails the shared rule client-side", async () => {
    // WHY block before any RPC: the DB write is all-or-nothing; starting a
    // project save that is guaranteed to strand the attachment half proves
    // nothing the inline error has not already said. The save is refused
    // with the field error shown instead.
    const fake = createFakeSupabase({
      tables: { projects: [projectRow()], project_attachments: [] },
      rpc: { data: PROJECT_ID }
    });
    const wrapper = await mountEdit(fake, `/en/admin/projects/${PROJECT_ID}`);

    await addAttachmentRow(wrapper, "Report", "http://insecure.test/");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(fake.rpcCalls).toHaveLength(0);
    expect(wrapper.get("[data-testid='project-status-message']").text()).toBe(
      "Enter a valid https link."
    );
    const urlFields = wrapper.findAll("[data-testid='attachment-url']");
    expect(urlFields[0]!.attributes("aria-invalid")).toBe("true");
  });
});
