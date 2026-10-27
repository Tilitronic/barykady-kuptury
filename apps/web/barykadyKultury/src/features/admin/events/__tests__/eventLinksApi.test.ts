import { describe, expect, it } from "vitest";

import { setEventLinks } from "@/features/admin/events/eventLinksApi";
import { createFakeSupabase } from "@/test-utils/fakeSupabase";

/**
 * Spec axis: supabase/migrations/20261027160000_event_links.sql.
 *
 * The admin seam validates locally, then sends ONE replace-the-set RPC keyed by
 * the Google event identity; a payload rejection (22023) stays on the form as
 * `invalid`, while transport or authorization failures are `failed`.
 */

const IDENTITY = {
  calendarId: "sample-calendar@example.org",
  googleEventId: "fictional-event-linked-published"
};

const FORM_URL = "https://forms.example.org/register";

describe("setEventLinks", () => {
  it("returns unavailable when the Supabase client is not configured", async () => {
    await expect(setEventLinks(null, IDENTITY, [])).resolves.toEqual({
      ok: false,
      code: "unavailable"
    });
  });

  it("rejects an invalid payload before calling the RPC", async () => {
    const fake = createFakeSupabase();

    const result = await setEventLinks(fake.client, IDENTITY, [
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

    const result = await setEventLinks(fake.client, IDENTITY, [
      { label: "  Registration form  ", url: `  ${FORM_URL}  ` },
      {
        label: "Tickets",
        url: "https://tickets.example.org/event",
        kind: "tickets"
      }
    ]);

    expect(result).toEqual({ ok: true });
    expect(fake.rpcCalls).toEqual([
      {
        name: "set_event_links_v1",
        args: {
          p_calendar_id: IDENTITY.calendarId,
          p_google_event_id: IDENTITY.googleEventId,
          p_links: [
            { label: "Registration form", url: FORM_URL, kind: "custom" },
            {
              label: "Tickets",
              url: "https://tickets.example.org/event",
              kind: "tickets"
            }
          ]
        }
      }
    ]);
  });

  it("sends an empty array as the deliberate clear operation", async () => {
    const fake = createFakeSupabase({ rpc: { data: null } });

    await setEventLinks(fake.client, IDENTITY, []);

    expect(fake.rpcCalls[0]?.args).toEqual({
      p_calendar_id: IDENTITY.calendarId,
      p_google_event_id: IDENTITY.googleEventId,
      p_links: []
    });
  });

  it("maps a database payload rejection (22023) to invalid", async () => {
    const fake = createFakeSupabase({
      rpc: {
        error: {
          message: "event_links_invalid_url: url must be an absolute https URL",
          code: "22023"
        }
      }
    });

    await expect(
      setEventLinks(fake.client, IDENTITY, [{ label: "Form", url: FORM_URL }])
    ).resolves.toEqual({
      ok: false,
      code: "invalid",
      message: "event_links_invalid_url: url must be an absolute https URL"
    });
  });

  it("maps any other database error to failed", async () => {
    const fake = createFakeSupabase({
      rpc: {
        error: {
          message: "admin role or events:write capability required",
          code: "42501"
        }
      }
    });

    await expect(setEventLinks(fake.client, IDENTITY, [])).resolves.toEqual({
      ok: false,
      code: "failed",
      message: "admin role or events:write capability required"
    });
  });
});
