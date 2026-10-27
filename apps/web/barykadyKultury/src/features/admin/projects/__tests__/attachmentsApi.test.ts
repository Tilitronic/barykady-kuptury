import { describe, expect, it } from "vitest";

import { setProjectAttachments } from "@/features/admin/projects/attachmentsApi";
import { createFakeSupabase } from "@/test-utils/fakeSupabase";

/**
 * Spec axis: supabase/migrations/20261027120000_project_attachments.sql.
 * The admin seam validates locally, then sends ONE replace-the-set RPC; a
 * payload rejection (22023) stays on the form as `invalid`, while transport or
 * authorization failures are `failed`.
 */

const PROJECT_ID = "00000000-0000-4000-8000-000000000401";

const DRIVE_URL =
  "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing";

describe("setProjectAttachments", () => {
  it("returns unavailable when the Supabase client is not configured", async () => {
    await expect(setProjectAttachments(null, PROJECT_ID, [])).resolves.toEqual({
      ok: false,
      code: "unavailable"
    });
  });

  it("rejects an invalid payload before calling the RPC", async () => {
    const fake = createFakeSupabase();

    const result = await setProjectAttachments(fake.client, PROJECT_ID, [
      { label: "Script", url: "javascript:alert(1)" }
    ]);

    expect(result).toEqual({
      ok: false,
      code: "invalid",
      message: "invalid-url"
    });
    expect(fake.rpcCalls).toHaveLength(0);
  });

  it("sends the normalized complete set in one RPC call", async () => {
    const fake = createFakeSupabase({ rpc: { data: null } });

    const result = await setProjectAttachments(fake.client, PROJECT_ID, [
      { label: "  Budget 2026  ", url: `  ${DRIVE_URL}  ` },
      {
        label: "Report",
        url: "https://drive.google.com/file/d/second/view",
        sortOrder: 99
      }
    ]);

    expect(result).toEqual({ ok: true });
    expect(fake.rpcCalls).toEqual([
      {
        name: "set_project_attachments_v1",
        args: {
          p_project_id: PROJECT_ID,
          p_attachments: [
            { label: "Budget 2026", url: DRIVE_URL },
            {
              label: "Report",
              url: "https://drive.google.com/file/d/second/view"
            }
          ]
        }
      }
    ]);
  });

  it("sends an empty array as the deliberate clear operation", async () => {
    const fake = createFakeSupabase({ rpc: { data: null } });

    await setProjectAttachments(fake.client, PROJECT_ID, []);

    expect(fake.rpcCalls[0]?.args).toEqual({
      p_project_id: PROJECT_ID,
      p_attachments: []
    });
  });

  it("maps a database payload rejection (22023) to invalid", async () => {
    const fake = createFakeSupabase({
      rpc: {
        error: {
          message:
            "project_attachments_invalid_url: url must be an absolute https URL",
          code: "22023"
        }
      }
    });

    await expect(
      setProjectAttachments(fake.client, PROJECT_ID, [
        { label: "Budget", url: DRIVE_URL }
      ])
    ).resolves.toEqual({
      ok: false,
      code: "invalid",
      message:
        "project_attachments_invalid_url: url must be an absolute https URL"
    });
  });

  it("maps any other database error to failed", async () => {
    const fake = createFakeSupabase({
      rpc: {
        error: {
          message: "admin role or projects:write capability required",
          code: "42501"
        }
      }
    });

    await expect(
      setProjectAttachments(fake.client, PROJECT_ID, [])
    ).resolves.toEqual({
      ok: false,
      code: "failed",
      message: "admin role or projects:write capability required"
    });
  });
});
