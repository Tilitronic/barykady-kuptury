import { describe, expect, it } from "vitest";

import { googleCalendarLink } from "@/features/events/googleCalendarLink";
import type { NormalizedEvent } from "@/features/events/normalize";

/**
 * Google Calendar template-link builder (T-050 UI lane, ticket req. 5).
 *
 * The contract under test: timed events serialize to UTC
 * `YYYYMMDDTHHMMSSZ` instants (Google reads the Z form unambiguously in the
 * viewer's own timezone), all-day events to `YYYYMMDD/YYYYMMDD` with the
 * RFC 5545 exclusive end preserved, and every untrusted text field is URL
 * encoded with nothing injected. The builder is pure and returns `null` when
 * the event has no usable start instant — the card then omits the link.
 */

function eventView(overrides: Partial<NormalizedEvent> = {}): NormalizedEvent {
  return {
    id: "evt-1",
    title: "Community Workshop",
    start: "2030-05-14T16:00:00+02:00",
    end: "2030-05-14T18:00:00+02:00",
    allDay: false,
    timezone: "Europe/Warsaw",
    location: "Klub Kultury, Poznań",
    description: "Warsztat dla wszystkich.",
    registrationUrl: null,
    ...overrides
  };
}

/** Extracts one decoded parameter value from the built URL. */
function param(url: string, name: string): string | null {
  return new URL(url).searchParams.get(name);
}

describe("googleCalendarLink", () => {
  it("builds a TEMPLATE url with the encoded title, UTC dates, details and location", () => {
    const url = googleCalendarLink(eventView());

    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.origin + parsed.pathname).toBe(
      "https://calendar.google.com/calendar/render"
    );
    expect(parsed.searchParams.get("action")).toBe("TEMPLATE");
    expect(param(url!, "text")).toBe("Community Workshop");
    // 16:00 + 02:00 and 18:00 + 02:00 are 14:00Z and 16:00Z.
    expect(param(url!, "dates")).toBe("20300514T140000Z/20300514T160000Z");
    expect(param(url!, "details")).toBe("Warsztat dla wszystkich.");
    expect(param(url!, "location")).toBe("Klub Kultury, Poznań");
  });

  it("converts a non-UTC offset to the same UTC instant", () => {
    const url = googleCalendarLink(
      eventView({
        start: "2030-11-05T09:30:00-05:00",
        end: "2030-11-05T11:00:00-05:00"
      })
    );

    expect(param(url!, "dates")).toBe("20301105T143000Z/20301105T160000Z");
  });

  it("defaults a timed event without an end to a one-hour duration", () => {
    const url = googleCalendarLink(eventView({ end: null }));

    expect(param(url!, "dates")).toBe("20300514T140000Z/20300514T150000Z");
  });

  it("uses YYYYMMDD/YYYYMMDD for all-day events and keeps the exclusive end", () => {
    const url = googleCalendarLink(
      eventView({ allDay: true, start: "2030-06-01", end: "2030-06-04" })
    );

    expect(param(url!, "dates")).toBe("20300601/20300604");
  });

  it("ends an all-day event without a range on the next day (single day)", () => {
    const url = googleCalendarLink(
      eventView({ allDay: true, start: "2030-06-01", end: null })
    );

    expect(param(url!, "dates")).toBe("20300601/20300602");
  });

  it("omits details and location parameters when the fields are empty", () => {
    const url = googleCalendarLink(
      eventView({ description: null, location: null })
    );

    const parsed = new URL(url!);
    expect(parsed.searchParams.has("details")).toBe(false);
    expect(parsed.searchParams.has("location")).toBe(false);
  });

  it("truncates a long description in the details parameter", () => {
    const long = "Słowo ".repeat(500).trim();
    const url = googleCalendarLink(eventView({ description: long }));
    const details = param(url!, "details")!;

    expect(details.length).toBeLessThanOrEqual(500);
    expect(details.endsWith("…")).toBe(true);
  });

  it("never lets untrusted text break out of the query", () => {
    const url = googleCalendarLink(
      eventView({
        title: "Evil & co <script>alert(1)</script>",
        location: "?hack#tag",
        description: "a&b=c"
      })
    );

    expect(url).not.toContain("<");
    expect(url).not.toContain(">");
    // The encoding round-trips back to the exact authored text.
    expect(param(url!, "text")).toBe("Evil & co <script>alert(1)</script>");
    expect(param(url!, "location")).toBe("?hack#tag");
    expect(param(url!, "details")).toBe("a&b=c");
  });

  it("returns null when the start instant is unparseable", () => {
    expect(googleCalendarLink(eventView({ start: "not-a-date" }))).toBeNull();
  });

  it("ignores an end that is not after the start", () => {
    const url = googleCalendarLink(
      eventView({
        start: "2030-05-14T16:00:00+02:00",
        end: "2030-05-14T15:00:00+02:00"
      })
    );

    expect(param(url!, "dates")).toBe("20300514T140000Z/20300514T150000Z");
  });
});
