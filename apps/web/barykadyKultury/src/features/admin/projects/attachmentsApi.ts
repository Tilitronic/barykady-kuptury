import type { SupabaseClient } from "@supabase/supabase-js";

import {
  normalizeAttachments,
  type ProjectAttachmentInput
} from "@/features/projects/attachmentRules";
import type { Database, Json } from "@/types/database.types";

/**
 * Project attachments write path (owner request).
 *
 * Design authority:
 *   - docs/architecture.md §3 — mutations live in a feature module, never in a
 *     component. The editor awaits the result and re-reads.
 *   - docs/architecture.md §6.1 — the RPC re-checks
 *     `is_admin() or has_capability('projects:write')`; the route guard is only
 *     navigation UX. The table policies are the second, independent boundary.
 *   - supabase/migrations/20261027120000_project_attachments.sql — the RPC owns
 *     atomic replacement, 0–20 items, https-only URLs and duplicate rejection.
 *
 * The client normalizes first so the editor gets an immediate field error; the
 * database repeats every rule because a direct RPC call must not bypass it.
 */

export type AttachmentMutationFailureCode =
  | "unavailable"
  | "invalid"
  | "failed";

export interface AttachmentMutationFailure {
  readonly ok: false;
  readonly code: AttachmentMutationFailureCode;
  /** Stable diagnostic only — never rendered raw to the user. */
  readonly message?: string;
}

export type AttachmentMutationResult =
  | { readonly ok: true }
  | AttachmentMutationFailure;

const SET_PROJECT_ATTACHMENTS_RPC = "set_project_attachments_v1" as const;

/** SQLSTATE raised by every payload rejection in the RPC. */
const INVALID_PARAMETER_VALUE = "22023";

function failure(
  code: AttachmentMutationFailureCode,
  message?: string
): AttachmentMutationFailure {
  return message === undefined
    ? { ok: false, code }
    : { ok: false, code, message };
}

/**
 * Replaces the complete attachment set in one transaction.
 *
 * An empty array is the deliberate "remove every attachment" operation. The
 * array order becomes `sort_order`, so the editor must not reorder the rows
 * client-side after this call without re-reading.
 */
export async function setProjectAttachments(
  supabase: SupabaseClient<Database> | null,
  projectId: string,
  attachments: readonly ProjectAttachmentInput[]
): Promise<AttachmentMutationResult> {
  if (!supabase) return failure("unavailable");

  const normalized = normalizeAttachments(attachments);
  if (!normalized.ok) {
    // The code is a stable vocabulary token, not user-facing prose; the editor
    // maps it to a localized message (AGENTS.md rule 9).
    return failure("invalid", normalized.code);
  }

  const args: Database["public"]["Functions"]["set_project_attachments_v1"]["Args"] =
    {
      p_project_id: projectId,
      p_attachments: normalized.items as unknown as Json
    };

  const { error } = await supabase.rpc(SET_PROJECT_ATTACHMENTS_RPC, args);

  if (!error) return { ok: true };

  // 22023 means the database rejected a payload the client should have caught
  // (for example a rule added server-side first). Map it to the same `invalid`
  // outcome so the editor keeps the user on the form instead of showing a
  // generic failure.
  if (error.code === INVALID_PARAMETER_VALUE) {
    return failure("invalid", error.message);
  }

  return failure("failed", error.message);
}
