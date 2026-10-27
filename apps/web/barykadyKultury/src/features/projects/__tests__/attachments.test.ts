import { describe, expect, it } from "vitest";

import { listProjectAttachments } from "@/features/projects/attachments";
import { createFakeSupabase } from "@/test-utils/fakeSupabase";

/**
 * Spec axis: supabase/migrations/20261027120000_project_attachments.sql.
 * The public read must return the ordered domain list, collapse an empty set
 * to `empty` (so the UI hides the section) and expose exactly one failure mode
 * without leaking PostgREST internals.
 */

const PROJECT_ID = "00000000-0000-4000-8000-000000000401";

const ROWS = [
  {
    id: "00000000-0000-4000-8000-000000000501",
    label: "Budget 2026",
    url: "https://drive.google.com/file/d/budget/view",
    sort_order: 0
  },
  {
    id: "00000000-0000-4000-8000-000000000502",
    label: "Report",
    url: "https://drive.google.com/file/d/report/view",
    sort_order: 1
  }
];

function callsOf(
  fake: ReturnType<typeof createFakeSupabase>,
  method: string
): readonly { readonly args: readonly unknown[] }[] {
  return fake.calls.filter(call => call.method === method);
}

describe("listProjectAttachments", () => {
  it("returns unavailable when the Supabase client is not configured", async () => {
    await expect(listProjectAttachments(null, PROJECT_ID)).resolves.toEqual({
      kind: "unavailable"
    });
  });

  it("queries one project's attachments in display order", async () => {
    const fake = createFakeSupabase({
      tables: { project_attachments: ROWS }
    });

    await listProjectAttachments(fake.client, PROJECT_ID);

    expect(fake.calls[0]).toMatchObject({
      table: "project_attachments",
      method: "select",
      args: ["id, label, url, sort_order"]
    });
    expect(callsOf(fake, "eq")[0]?.args).toEqual(["project_id", PROJECT_ID]);
    expect(callsOf(fake, "order")).toEqual([
      {
        table: "project_attachments",
        method: "order",
        args: ["sort_order", { ascending: true }]
      },
      {
        table: "project_attachments",
        method: "order",
        args: ["created_at", { ascending: true }]
      }
    ]);
  });

  it("maps rows to the domain model without database column names", async () => {
    const fake = createFakeSupabase({
      tables: { project_attachments: ROWS }
    });

    const result = await listProjectAttachments(fake.client, PROJECT_ID);

    expect(result).toEqual({
      kind: "ok",
      items: [
        {
          id: ROWS[0]!.id,
          label: "Budget 2026",
          url: ROWS[0]!.url,
          sortOrder: 0
        },
        {
          id: ROWS[1]!.id,
          label: "Report",
          url: ROWS[1]!.url,
          sortOrder: 1
        }
      ]
    });
  });

  it("collapses an empty set to the explicit empty state", async () => {
    const fake = createFakeSupabase({
      tables: { project_attachments: [] }
    });

    await expect(
      listProjectAttachments(fake.client, PROJECT_ID)
    ).resolves.toEqual({ kind: "empty" });
  });

  it("returns unavailable without leaking the PostgREST error", async () => {
    const fake = createFakeSupabase({
      tables: { project_attachments: ROWS },
      error: {
        message: 'relation "project_attachments" does not exist',
        code: "42P01"
      }
    });

    const result = await listProjectAttachments(fake.client, PROJECT_ID);

    expect(result).toEqual({ kind: "unavailable" });
    expect(result).not.toHaveProperty("message");
    expect(result).not.toHaveProperty("error");
  });
});
