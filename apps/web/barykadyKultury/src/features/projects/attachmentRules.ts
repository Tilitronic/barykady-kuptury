/**
 * Pure attachment rules shared by the public project module, the admin editor
 * and the future UI lane.
 *
 * Design authority:
 *   - Owner request: "admin must be able to add links to Google Drive document
 *     attachments"; the UI hides the section when the set is empty.
 *   - supabase/migrations/20261027120000_project_attachments.sql — the database
 *     is the authority for the same limits (1–120 label, https ≤2048, ≤20
 *     items, unique label/url pairs). Keeping the client rules identical means
 *     the editor can reject a bad row before the RPC round-trip without ever
 *     accepting something the database would refuse.
 *   - src/i18n/{en,pl,uk} `admin.projects.attachmentInvalid` — the UI lane maps
 *     these stable codes to localized messages; no raw text is rendered.
 *
 * Why a discriminated result instead of throwing: the editor renders a field
 * error beside the offending row, and the admin API maps the failure to its own
 * `invalid` code. A thrown exception would force every caller to know the rule
 * vocabulary.
 */

export const ATTACHMENT_MAX_ITEMS = 20;
export const ATTACHMENT_LABEL_MAX_LENGTH = 120;
export const ATTACHMENT_URL_MAX_LENGTH = 2048;

/** One editable attachment row. `sortOrder` is accepted but never trusted. */
export interface ProjectAttachmentInput {
  readonly label: string;
  readonly url: string;
  /**
   * Accepted for forward compatibility only. The RPC derives `sort_order` from
   * the array index so a renumbering call is deterministic; a caller-supplied
   * value is deliberately ignored here and on the server.
   */
  readonly sortOrder?: number;
}

/** The normalized payload the RPC receives (trimmed, ordered by array index). */
export interface NormalizedAttachment {
  readonly label: string;
  readonly url: string;
}

export type AttachmentValidationCode =
  | "too-many"
  | "empty-label"
  | "label-too-long"
  | "invalid-url"
  | "duplicate";

export interface AttachmentValidationFailure {
  readonly ok: false;
  readonly code: AttachmentValidationCode;
  /** Row index for field-level feedback; absent for set-level failures. */
  readonly index?: number;
}

export type NormalizedAttachments =
  | { readonly ok: true; readonly items: readonly NormalizedAttachment[] }
  | AttachmentValidationFailure;

/**
 * Postgres `length()` counts Unicode code points; JS `.length` counts UTF-16
 * code units. Using `Array.from` keeps the client limit identical to the table
 * CHECK for non-BMP text (emoji in a label), so the two layers cannot disagree.
 */
function codePointLength(value: string): number {
  return Array.from(value).length;
}

/**
 * True only for an absolute https URL with a non-empty remainder and no
 * whitespace. `http:`, `javascript:`, `data:` and relative paths fail by
 * construction, which is exactly the table CHECK plus the RPC predicate.
 */
export function isValidAttachmentUrl(value: string): boolean {
  const url = value.trim();

  return (
    url.length > 0 &&
    codePointLength(url) <= ATTACHMENT_URL_MAX_LENGTH &&
    /^https:\/\/[^\s]+$/i.test(url)
  );
}

/**
 * Trims and validates the complete intended set, preserving array order.
 *
 * An empty array is valid: it is the explicit "remove every attachment" state
 * that makes the public section disappear (owner requirement). The first
 * failure is returned with its row index so the editor can focus that field.
 */
export function normalizeAttachments(
  attachments: readonly ProjectAttachmentInput[]
): NormalizedAttachments {
  if (attachments.length > ATTACHMENT_MAX_ITEMS) {
    return { ok: false, code: "too-many" };
  }

  const items: NormalizedAttachment[] = [];
  const seen = new Set<string>();

  for (const [index, attachment] of attachments.entries()) {
    const label = attachment.label.trim();
    const url = attachment.url.trim();

    if (label.length === 0) {
      return { ok: false, code: "empty-label", index };
    }

    if (codePointLength(label) > ATTACHMENT_LABEL_MAX_LENGTH) {
      return { ok: false, code: "label-too-long", index };
    }

    if (!isValidAttachmentUrl(url)) {
      return { ok: false, code: "invalid-url", index };
    }

    // A NUL separator cannot appear in a Postgres text value, so the key is
    // unambiguous for any label/url pair the database would accept.
    const key = `${label}\u0000${url}`;
    if (seen.has(key)) {
      return { ok: false, code: "duplicate", index };
    }
    seen.add(key);

    items.push({ label, url });
  }

  return { ok: true, items };
}
