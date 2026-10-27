import type { SupabaseClient } from "@supabase/supabase-js";

import {
  fromRows,
  unavailable,
  type ContentResult
} from "@/shared/content/result";
import type { Database } from "@/types/database.types";

/**
 * Project attachments data access (owner request).
 *
 * Design authority:
 *   - docs/architecture.md §3 — feature data access stays in a feature module;
 *     pages receive domain models, never raw PostgREST rows.
 *   - docs/architecture.md §6 — RLS is the authorization boundary. The public
 *     policy returns rows only while the parent project is published, so this
 *     query needs no status filter (and cannot accidentally widen it).
 *   - Owner requirement: the section is hidden when the set is empty, so an
 *     empty result is a first-class `empty` state, not an error.
 *
 * Failure contract: `unavailable` is the single failure mode. The PostgREST
 * error is deliberately not propagated (no message, code or details), so a
 * component cannot render database internals to a visitor.
 */

type ProjectAttachmentRow =
  Database["public"]["Tables"]["project_attachments"]["Row"];

/** Locale-independent link shown on the project detail page. */
export interface ProjectAttachment {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly sortOrder: number;
}

const ATTACHMENT_SELECT = "id, label, url, sort_order";

/** Maps a row to the domain model, dropping database column naming. */
export function mapProjectAttachment(
  row: Pick<ProjectAttachmentRow, "id" | "label" | "url" | "sort_order">
): ProjectAttachment {
  return {
    id: row.id,
    label: row.label,
    url: row.url,
    sortOrder: row.sort_order
  };
}

/**
 * One project's attachments in display order.
 *
 * `sort_order` is the primary key of the order and `created_at` breaks a tie
 * (the RPC always writes a dense order, but a direct admin insert may not).
 * RLS already hides rows of a draft project from anonymous callers; the app
 * layer does not re-filter because there is no status column to filter on and
 * duplicating the parent lookup would add a request without adding a boundary.
 */
export async function listProjectAttachments(
  supabase: SupabaseClient<Database> | null,
  projectId: string
): Promise<ContentResult<ProjectAttachment>> {
  if (!supabase) return unavailable();

  const { data, error } = await supabase
    .from("project_attachments")
    .select(ATTACHMENT_SELECT)
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .overrideTypes<ProjectAttachmentRow[], { merge: false }>();

  if (error) return unavailable();

  return fromRows(data ?? [], mapProjectAttachment);
}
