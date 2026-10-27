import { describe, expect, it } from "vitest";

import {
  EVENT_LINK_KINDS,
  EVENT_LINK_LABEL_MAX_LENGTH,
  EVENT_LINK_MAX_ITEMS,
  EVENT_LINK_URL_MAX_LENGTH,
  isValidEventLink,
  isValidEventLinkUrl,
  listEventLinks,
  normalizeEventLinks
} from "@/features/events/eventLinks";
import { createFakeSupabase } from "@/test-utils/fakeSupabase";

/**
 * Spec axis: supabase/migrations/20261027160000_event_links.sql.
 *
 * The pure validator mirrors the table CHECKs and the RPC rules exactly, so the
 * future editor can reject a row before the round-trip; the read model must
 * distinguish "no links" from "backend unavailable" and preserve display order.
 */

const CALENDAR_ID = "sample-calendar@example.org";
const EVENT_ID = "fictional-event-linked-published";
const FORM_URL = "https://forms.example.org/register";

const ROW = {
  id: "00000000-0000-4000-8000-000000000601",
  calendar_id: CALENDAR_ID,
  google_event_id: EVENT_ID,
  label: "Registration form",
  url: FORM_URL,
  kind: "registration",
  sort_order: 0
};

describe("isValidEventLinkUrl", () => {
  it("accepts an absolute https URL with a path or query", () => {
    expect(isValidEventLinkUrl(FORM_URL)).toBe(true);
    expect(
      isValidEventLinkUrl("https://tickets.example.org/event?ref=site")
    ).toBe(true);
  });

  it.each([
    "http://forms.example.org/register",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/register",
    "forms.example.org/register",
    " https:// ",
    ""
  ])("rejects %s", url => {
    expect(isValidEventLinkUrl(url)).toBe(false);
  });

  it("rejects a URL longer than the database limit", () => {
    const url = `https://forms.example.org/${"a".repeat(EVENT_LINK_URL_MAX_LENGTH)}`;

    expect(isValidEventLinkUrl(url)).toBe(false);
  });
});

describe("isValidEventLink", () => {
  it("accepts a valid link with an omitted kind (defaults to custom)", () => {
    expect(isValidEventLink({ label: "Register", url: FORM_URL })).toBe(true);
  });

  it("accepts every preset kind", () => {
    for (const kind of EVENT_LINK_KINDS) {
      expect(isValidEventLink({ label: "Link", url: FORM_URL, kind })).toBe(
        true
      );
    }
  });

  it("rejects an unknown non-empty kind", () => {
    expect(
      isValidEventLink({ label: "Link", url: FORM_URL, kind: "giveaway" })
    ).toBe(false);
  });

  it("rejects a blank or over-long label", () => {
    expect(isValidEventLink({ label: "   ", url: FORM_URL })).toBe(false);
    expect(
      isValidEventLink({
        label: "a".repeat(EVENT_LINK_LABEL_MAX_LENGTH + 1),
        url: FORM_URL
      })
    ).toBe(false);
  });

  it("counts label length in Unicode code points, not UTF-16 units", () => {
    // 120 emoji are 240 UTF-16 units but exactly 120 Postgres characters.
    const label = "🎟".repeat(EVENT_LINK_LABEL_MAX_LENGTH);

    expect(isValidEventLink({ label, url: FORM_URL })).toBe(true);
  });
});

describe("normalizeEventLinks", () => {
  it("trims, defaults the kind and preserves array order", () => {
    expect(
      normalizeEventLinks([
        { label: "  Registration form  ", url: `  ${FORM_URL}  ` },
        {
          label: "Tickets",
          url: "https://tickets.example.org/event",
          kind: "tickets"
        }
      ])
    ).toEqual({
      ok: true,
      items: [
        { label: "Registration form", url: FORM_URL, kind: "custom" },
        {
          label: "Tickets",
          url: "https://tickets.example.org/event",
          kind: "tickets"
        }
      ]
    });
  });

  it("accepts an empty array as the deliberate clear", () => {
    expect(normalizeEventLinks([])).toEqual({ ok: true, items: [] });
  });

  it("rejects more than the database maximum with a set-level code", () => {
    const links = Array.from(
      { length: EVENT_LINK_MAX_ITEMS + 1 },
      (_, index) => ({
        label: `Link ${index}`,
        url: `https://forms.example.org/${index}`
      })
    );

    expect(normalizeEventLinks(links)).toEqual({ ok: false, code: "too-many" });
  });

  it("reports the offending row index for field-level failures", () => {
    const links = [
      { label: "Valid", url: FORM_URL },
      { label: "  ", url: "https://forms.example.org/blank" }
    ];

    expect(normalizeEventLinks(links)).toEqual({
      ok: false,
      code: "empty-label",
      index: 1
    });
  });

  it("rejects a duplicate URL even when the labels differ", () => {
    // The unique key is (calendar_id, google_event_id, url); the label does not
    // make a second row to the same destination legitimate.
    const links = [
      { label: "Register", url: FORM_URL },
      { label: "Register again", url: FORM_URL }
    ];

    expect(normalizeEventLinks(links)).toEqual({
      ok: false,
      code: "duplicate",
      index: 1
    });
  });

  it("rejects an unknown kind with its row index", () => {
    expect(
      normalizeEventLinks([
        { label: "Giveaway", url: FORM_URL, kind: "giveaway" }
      ])
    ).toEqual({ ok: false, code: "invalid-kind", index: 0 });
  });
});

describe("listEventLinks", () => {
  it("maps rows and queries one event in display order", async () => {
    const fake = createFakeSupabase({
      tables: {
        event_links: [
          ROW,
          {
            ...ROW,
            id: "00000000-0000-4000-8000-000000000602",
            label: "Tickets",
            url: "https://tickets.example.org/event",
            kind: "tickets",
            sort_order: 1
          }
        ]
      }
    });

    const result = await listEventLinks(fake.client, CALENDAR_ID, EVENT_ID);

    expect(result).toEqual({
      kind: "ok",
      items: [
        {
          id: ROW.id,
          calendarId: CALENDAR_ID,
          googleEventId: EVENT_ID,
          label: "Registration form",
          url: FORM_URL,
          kind: "registration",
          sortOrder: 0
        },
        {
          id: "00000000-0000-4000-8000-000000000602",
          calendarId: CALENDAR_ID,
          googleEventId: EVENT_ID,
          label: "Tickets",
          url: "https://tickets.example.org/event",
          kind: "tickets",
          sortOrder: 1
        }
      ]
    });

    expect(fake.calls).toEqual(
      expect.arrayContaining([
        {
          table: "event_links",
          method: "eq",
          args: ["calendar_id", CALENDAR_ID]
        },
        {
          table: "event_links",
          method: "eq",
          args: ["google_event_id", EVENT_ID]
        },
        {
          table: "event_links",
          method: "order",
          args: ["sort_order", { ascending: true }]
        }
      ])
    );
  });

  it("falls back to custom for a kind added by a newer migration", async () => {
    const fake = createFakeSupabase({
      tables: { event_links: [{ ...ROW, kind: "giveaway" }] }
    });

    const result = await listEventLinks(fake.client, CALENDAR_ID, EVENT_ID);

    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.items[0]?.kind).toBe("custom");
  });

  it("reports empty, never an empty success, when the event has no links", async () => {
    const fake = createFakeSupabase();

    await expect(
      listEventLinks(fake.client, CALENDAR_ID, EVENT_ID)
    ).resolves.toEqual({ kind: "empty" });
  });

  it("reports unavailable when the client is not configured", async () => {
    await expect(listEventLinks(null, CALENDAR_ID, EVENT_ID)).resolves.toEqual({
      kind: "unavailable"
    });
  });

  it("reports unavailable instead of empty when the query fails", async () => {
    const fake = createFakeSupabase({
      tableErrors: { event_links: "permission denied" }
    });

    await expect(
      listEventLinks(fake.client, CALENDAR_ID, EVENT_ID)
    ).resolves.toEqual({ kind: "unavailable" });
  });
});
