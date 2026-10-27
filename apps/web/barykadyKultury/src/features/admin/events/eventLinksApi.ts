import type { SupabaseClient } from "@supabase/supabase-js";

import type { AdminEventIdentity } from "@/features/admin/events/api";
import {
  normalizeEventLinks,
  type EventLinkInput
} from "@/features/events/eventLinks";
import type { Database, Json } from "@/types/database.types";

/**
 * Admin write path for per-event custom links (owner request).
 *
 * Design authority:
 *   - docs/architecture.md §3 — mutations live in a feature module, never in a
 *     component. The editor awaits the result and re-reads the public model.
 *   - docs/architecture.md §6.1 / D-42 — `events:write` owns event metadata in
 *     Supabase; the RPC re-checks `is_admin() or has_capability('events:write')`
 *     and the table policies are the second, independent boundary.
 *   - supabase/migrations/20261027160000_event_links.sql — the RPC owns the
 *     atomic replace, 0–20 items, https-only URLs, the preset kind list and
 *     duplicate rejection.
 *
 * The client normalizes first so the editor gets an immediate field error; the
 * database repeats every rule because a direct RPC call must not bypass it.
 * `AdminEventIdentity` is reused deliberately: the editor already carries that
 * shape from the mapping module, and both write paths must agree on the Google
 * event identity.
 */

export type EventLinksMutationFailureCode =
  | "unavailable"
  | "invalid"
  | "failed";

export interface EventLinksMutationFailure {
  readonly ok: false;
  readonly code: EventLinksMutationFailureCode;
  /** Stable diagnostic only — never rendered raw to the user. */
  readonly message?: string;
}

export type EventLinksMutationResult =
  | { readonly ok: true }
  | EventLinksMutationFailure;

const SET_EVENT_LINKS_RPC = "set_event_links_v1" as const;

/** SQLSTATE raised by every payload rejection in the RPC. */
const INVALID_PARAMETER_VALUE = "22023";

function failure(
  code: EventLinksMutationFailureCode,
  message?: string
): EventLinksMutationFailure {
  return message === undefined
    ? { ok: false, code }
    : { ok: false, code, message };
}

/**
 * Replaces the complete link set of one Google Calendar event in one
 * transaction.
 *
 * An empty array is the deliberate "remove every link" operation. The array
 * order becomes `sort_order`, so the editor must not reorder rows client-side
 * after this call without re-reading.
 */
export async function setEventLinks(
  supabase: SupabaseClient<Database> | null,
  identity: AdminEventIdentity,
  links: readonly EventLinkInput[]
): Promise<EventLinksMutationResult> {
  if (!supabase) return failure("unavailable");

  const normalized = normalizeEventLinks(links);
  if (!normalized.ok) {
    // The code is a stable vocabulary token, not user-facing prose; the editor
    // maps it to a localized message (AGENTS.md rule 9).
    return failure("invalid", normalized.code);
  }

  const args: Database["public"]["Functions"]["set_event_links_v1"]["Args"] = {
    p_calendar_id: identity.calendarId,
    p_google_event_id: identity.googleEventId,
    p_links: normalized.items as unknown as Json
  };

  const { error } = await supabase.rpc(SET_EVENT_LINKS_RPC, args);

  if (!error) return { ok: true };

  // 22023 means the database rejected a payload the client should have caught
  // (for example a rule added server-side first). Mapping it to `invalid` keeps
  // the user on the form instead of showing a generic failure. The same code
  // covers a blank event identity, which is a caller bug rather than a
  // recoverable transport problem.
  if (error.code === INVALID_PARAMETER_VALUE) {
    return failure("invalid", error.message);
  }

  return failure("failed", error.message);
}
