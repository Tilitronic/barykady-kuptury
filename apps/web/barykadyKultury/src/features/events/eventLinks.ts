import type { SupabaseClient } from "@supabase/supabase-js";

import {
  fromRows,
  unavailable,
  type ContentResult
} from "@/shared/content/result";
import type { Database } from "@/types/database.types";

/**
 * Public per-event custom links (owner request; consumed by the event card).
 *
 * Design authority:
 *   - docs/architecture.md §4 — an attached link is keyed by the Google event
 *     identity `(calendarId, googleEventId)`, never by title/date. The calendar
 *     feed stays the source of event content; Supabase only adds the links.
 *   - docs/PRODUCT_REQUIREMENTS.md §4-Events — the card shows a registration or
 *     description link when one is provided. `kind` lets the UI pick an icon or
 *     a preset label without parsing the row.
 *   - supabase/migrations/20261027160000_event_links.sql — the table, the
 *     public SELECT policy and the exact same limits validated here. The
 *     database remains the authority; this module only mirrors the rules so the
 *     future UI lane can reject a bad row before a round-trip.
 *
 * Why the read result is `ContentResult` rather than a bare array:
 *   docs/TESTING.md §2 requires an explicit empty state and a distinct backend
 *   failure. `listEventLinks` therefore reports `unavailable` for a missing
 *   client or a failed query (the only failure mode) and `empty` when the event
 *   simply has no attached links — the card must not show an empty section.
 */

/** The preset vocabulary enforced by `event_links_kind_check`. */
export const EVENT_LINK_KINDS = [
  "registration",
  "tickets",
  "livestream",
  "project",
  "custom"
] as const;

export type EventLinkKind = (typeof EVENT_LINK_KINDS)[number];

/**
 * Free-form default. An admin can type any label without choosing a preset, so
 * the schema and the validator both fall back to this bucket.
 */
export const EVENT_LINK_DEFAULT_KIND: EventLinkKind = "custom";

/** Mirrors `set_event_links_v1`: at most 20 links per event. */
export const EVENT_LINK_MAX_ITEMS = 20;
/** Mirrors `event_links_label_check` (Unicode code points, after trim). */
export const EVENT_LINK_LABEL_MAX_LENGTH = 120;
/** Mirrors `event_links_url_check`. */
export const EVENT_LINK_URL_MAX_LENGTH = 2048;

/** One rendered link for a Google Calendar event. */
export interface EventLink {
  readonly id: string;
  readonly calendarId: string;
  readonly googleEventId: string;
  readonly label: string;
  readonly url: string;
  readonly kind: EventLinkKind;
  readonly sortOrder: number;
}

/** One editable link row. `kind` may be omitted (defaults to `custom`). */
export interface EventLinkInput {
  readonly label: string;
  readonly url: string;
  readonly kind?: string;
}

/** The normalized payload the RPC receives (trimmed, array order = position). */
export interface NormalizedEventLink {
  readonly label: string;
  readonly url: string;
  readonly kind: EventLinkKind;
}

export type EventLinkValidationCode =
  | "too-many"
  | "empty-label"
  | "label-too-long"
  | "invalid-url"
  | "invalid-kind"
  | "duplicate";

export interface EventLinkValidationFailure {
  readonly ok: false;
  readonly code: EventLinkValidationCode;
  /** Row index for field-level feedback; absent for set-level failures. */
  readonly index?: number;
}

export type NormalizedEventLinks =
  | { readonly ok: true; readonly items: readonly NormalizedEventLink[] }
  | EventLinkValidationFailure;

type EventLinkRow = Database["public"]["Tables"]["event_links"]["Row"];

const EVENT_LINK_SELECT =
  "id, calendar_id, google_event_id, label, url, kind, sort_order";

/**
 * Postgres `length()` counts Unicode code points; JS `.length` counts UTF-16
 * code units. `Array.from` keeps the client limit identical to the table CHECK
 * for non-BMP text (an emoji in a label), so the two layers cannot disagree.
 */
function codePointLength(value: string): number {
  return Array.from(value).length;
}

/** Narrows a stored `kind` string to the preset union. */
export function isEventLinkKind(value: string): value is EventLinkKind {
  return (EVENT_LINK_KINDS as readonly string[]).includes(value);
}

/**
 * True only for an absolute https URL with a non-empty remainder and no
 * whitespace. `http:`, `javascript:`, `data:` and relative paths fail by
 * construction — exactly the table CHECK plus the RPC predicate.
 */
export function isValidEventLinkUrl(value: string): boolean {
  const url = value.trim();

  return (
    url.length > 0 &&
    codePointLength(url) <= EVENT_LINK_URL_MAX_LENGTH &&
    /^https:\/\/[^\s]+$/i.test(url)
  );
}

/** Missing/blank kind means `custom`; an unknown non-empty value is invalid. */
function normalizeKind(value: string | undefined): EventLinkKind | null {
  if (value === undefined) return EVENT_LINK_DEFAULT_KIND;

  const kind = value.trim();
  if (kind === "") return EVENT_LINK_DEFAULT_KIND;

  return isEventLinkKind(kind) ? kind : null;
}

/**
 * Validates one link row, shared by the admin write model and the future editor
 * UI. Trimmed label and URL limits are the database's, not an approximation.
 */
export function isValidEventLink(link: EventLinkInput): boolean {
  const label = link.label.trim();
  const url = link.url.trim();

  return (
    label.length > 0 &&
    codePointLength(label) <= EVENT_LINK_LABEL_MAX_LENGTH &&
    isValidEventLinkUrl(url) &&
    normalizeKind(link.kind) !== null
  );
}

/**
 * Trims and validates the complete intended set, preserving array order.
 *
 * An empty array is valid: it is the explicit "remove every link" state that
 * makes the event card fall back to no custom links. The first failure is
 * returned with its row index so the editor can focus that field.
 *
 * Duplicate detection is by URL only, matching the table's
 * `(calendar_id, google_event_id, url)` unique key: the URL is the destination,
 * so two rows pointing at it would render the same action twice.
 */
export function normalizeEventLinks(
  links: readonly EventLinkInput[]
): NormalizedEventLinks {
  if (links.length > EVENT_LINK_MAX_ITEMS) {
    return { ok: false, code: "too-many" };
  }

  const items: NormalizedEventLink[] = [];
  const seenUrls = new Set<string>();

  for (const [index, link] of links.entries()) {
    const label = link.label.trim();
    const url = link.url.trim();
    const kind = normalizeKind(link.kind);

    if (label.length === 0) {
      return { ok: false, code: "empty-label", index };
    }

    if (codePointLength(label) > EVENT_LINK_LABEL_MAX_LENGTH) {
      return { ok: false, code: "label-too-long", index };
    }

    if (!isValidEventLinkUrl(url)) {
      return { ok: false, code: "invalid-url", index };
    }

    if (kind === null) {
      return { ok: false, code: "invalid-kind", index };
    }

    if (seenUrls.has(url)) {
      return { ok: false, code: "duplicate", index };
    }
    seenUrls.add(url);

    items.push({ label, url, kind });
  }

  return { ok: true, items };
}

/**
 * Maps a stored row to the render model.
 *
 * Unknown kinds fall back to `custom` instead of throwing: the CHECK constraint
 * is the authority, but an older client bundle may meet a preset added by a
 * later migration. Rendering the link as a generic action is better than
 * dropping a link the admin attached.
 */
export function mapEventLink(row: EventLinkRow): EventLink {
  return {
    id: row.id,
    calendarId: row.calendar_id,
    googleEventId: row.google_event_id,
    label: row.label,
    url: row.url,
    kind: isEventLinkKind(row.kind) ? row.kind : EVENT_LINK_DEFAULT_KIND,
    sortOrder: row.sort_order
  };
}

/**
 * The public links for one Google Calendar event, in display order.
 *
 * The caller joins this to the normalized calendar event by
 * `calendarId` + `googleEventId`; an event with no match still renders (the
 * event's own registration link from the calendar description is untouched).
 * `unavailable` is the only failure mode — a database error is never reported
 * as an empty event.
 */
export async function listEventLinks(
  supabase: SupabaseClient<Database> | null,
  calendarId: string,
  googleEventId: string
): Promise<ContentResult<EventLink>> {
  if (!supabase) return unavailable();

  const { data, error } = await supabase
    .from("event_links")
    .select(EVENT_LINK_SELECT)
    .eq("calendar_id", calendarId)
    .eq("google_event_id", googleEventId)
    .order("sort_order", { ascending: true })
    .overrideTypes<EventLinkRow[], { merge: false }>();

  if (error) return unavailable();

  return fromRows(data ?? [], mapEventLink);
}
