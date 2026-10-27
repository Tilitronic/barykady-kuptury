/**
 * Attachment editor row helpers (UI LANE).
 *
 * A tiny module instead of exports from the SFC: the row model is shared by
 * the editor, the edit page and their tests, and plain `.ts` keeps those
 * imports legible to every tool in the chain (vue-tsc AND oxlint resolve
 * `.vue` named exports differently).
 *
 * Design authority: docs/architecture.md §3 — presentation components keep
 * no business state; the dirty-check identity below is data, not markup.
 */

/** One editable attachment row. `key` is a DOM identity for `v-for` only. */
export interface AttachmentRow {
  readonly key: string;
  readonly label: string;
  readonly url: string;
}

let attachmentKeySequence = 0;

/**
 * Deterministic counter keys instead of `crypto.randomUUID`: identical in
 * every environment (jsdom included), so tests and server renders agree.
 */
export function createAttachmentRow(label = "", url = ""): AttachmentRow {
  attachmentKeySequence += 1;
  return { key: `attachment-row-${attachmentKeySequence}`, label, url };
}

/**
 * Snapshot of the intended pairs (trimmed, order-sensitive) for the page's
 * dirty check: an atomic full-replacement RPC must not fire for a set the
 * admin never touched, and the comparison is exactly what the RPC receives.
 */
export function attachmentFingerprint(rows: readonly AttachmentRow[]): string {
  return JSON.stringify(
    rows.map(({ label, url }) => [label.trim(), url.trim()])
  );
}
