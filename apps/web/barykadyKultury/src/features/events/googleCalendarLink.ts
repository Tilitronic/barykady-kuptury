/**
 * Google Calendar "add to calendar" template links (T-050 UI lane).
 *
 * Why a dedicated pure module instead of an inline template in `EventCard`:
 * the URL is the one place calendar data leaves our UI and re-enters a third
 * party, so the encoding rules are worth unit-testing without a component.
 * The builder reads only the normalized event (descriptions and locations
 * are already reduced to plain text by `normalize.ts`), percent-encodes every
 * value with `URLSearchParams`, and never emits HTML.
 *
 * Date rules (Google's TEMPLATE `dates` parameter):
 * - timed events serialize both instants in UTC as `YYYYMMDDTHHMMSSZ`, so
 *   the viewer's own timezone renders the wall-clock time and a Warsaw
 *   summer event cannot shift for a London reader;
 * - a timed event without a usable end gets the convention Google Calendar
 *   itself applies to an open-ended entry: one hour;
 * - all-day events use the RFC 5545 date-only form `YYYYMMDD/YYYYMMDD`.
 *   Google's wire end is already exclusive (see formatEvent.ts), so the
 *   values are passed through untouched; a single-day event gets start+1d.
 */

import type { NormalizedEvent } from "./normalize";

const TEMPLATE_BASE = "https://calendar.google.com/calendar/render";

/** The default Google Calendar event length for open-ended entries. */
const DEFAULT_DURATION_MS = 60 * 60 * 1000;

/** Day length for the all-day single-day fallback (UTC arithmetic). */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Details cap for the prefilled description — a URL parameter, not a page. */
const DETAILS_MAX_LENGTH = 500;

/** `2030-05-14T14:00:00.000Z` → `20300514T140000Z` (Google UTC stamp). */
function utcStamp(instantMs: number): string {
  return new Date(instantMs)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** `2030-06-01` → `20300601` (Google all-day stamp). */
function dayStamp(dateOnly: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return null;
  return dateOnly.replace(/-/g, "");
}

/** Collapses whitespace and cuts at a word boundary — URLs hate both. */
function truncate(text: string, maxLength: number): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed;

  const window = collapsed.slice(0, maxLength + 1);
  const boundary = window.lastIndexOf(" ");
  const cut =
    boundary > 0 ? window.slice(0, boundary) : window.slice(0, maxLength);

  return `${cut.trimEnd()}…`;
}

/**
 * Builds the prefilled Google Calendar URL for one normalized event, or
 * `null` when the event has no start that can be serialized (the same
 * unparseable-date guard `sortEvents` applies — an unusable instant never
 * reaches a card, and never reaches a link either).
 */
export function googleCalendarLink(
  event: Pick<
    NormalizedEvent,
    "title" | "start" | "end" | "allDay" | "description" | "location"
  >
): string | null {
  const dates = event.allDay
    ? allDayDates(event.start, event.end)
    : timedDates(event.start, event.end);
  if (dates === null) return null;

  const params = new URLSearchParams();
  params.set("action", "TEMPLATE");
  params.set("text", event.title);
  params.set("dates", dates);
  if (event.description) {
    params.set("details", truncate(event.description, DETAILS_MAX_LENGTH));
  }
  if (event.location) {
    params.set("location", event.location);
  }

  return `${TEMPLATE_BASE}?${params.toString()}`;
}

function timedDates(start: string, end: string | null): string | null {
  const startMs = Date.parse(start);
  if (Number.isNaN(startMs)) return null;

  const endMs = end === null ? Number.NaN : Date.parse(end);
  const validEnd =
    !Number.isNaN(endMs) && endMs > startMs
      ? endMs
      : startMs + DEFAULT_DURATION_MS;

  return `${utcStamp(startMs)}/${utcStamp(validEnd)}`;
}

function allDayDates(start: string, end: string | null): string | null {
  const startStamp = dayStamp(start);
  if (startStamp === null) return null;

  // The wire end is already exclusive; only a missing end is synthesized as
  // start + 1 day, computed in UTC so DST can never produce a 23/25-hour day.
  const endStamp = dayStamp(end ?? "") ?? dayStampShiftedUtc(start, 1);
  return `${startStamp}/${endStamp ?? startStamp}`;
}

function dayStampShiftedUtc(dateOnly: string, days: number): string | null {
  const instant = Date.parse(`${dateOnly}T00:00:00Z`);
  if (Number.isNaN(instant)) return null;
  return new Date(instant + days * DAY_MS)
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, "");
}
