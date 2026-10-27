import { describe, expect, it } from "vitest";

import {
  ATTACHMENT_LABEL_MAX_LENGTH,
  ATTACHMENT_MAX_ITEMS,
  ATTACHMENT_URL_MAX_LENGTH,
  isValidAttachmentUrl,
  normalizeAttachments
} from "@/features/projects/attachmentRules";

/**
 * Spec axis: supabase/migrations/20261027120000_project_attachments.sql and the
 * owner request ("links to Google Drive document attachments"). These tests
 * pin the client mirror of the database rules so the editor can reject a row
 * before the RPC without accepting anything the server would refuse.
 */

const DRIVE_URL =
  "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing";

describe("isValidAttachmentUrl", () => {
  it("accepts an absolute https Google Drive link", () => {
    expect(isValidAttachmentUrl(DRIVE_URL)).toBe(true);
  });

  it("trims surrounding whitespace before checking", () => {
    expect(isValidAttachmentUrl(`  ${DRIVE_URL}  `)).toBe(true);
  });

  it("accepts an uppercase HTTPS scheme", () => {
    expect(isValidAttachmentUrl("HTTPS://drive.google.com/file/d/x/view")).toBe(
      true
    );
  });

  it.each([
    ["http", "http://drive.google.com/file/d/x/view"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:text/html,<script>alert(1)</script>"],
    ["relative", "/documents/budget.pdf"],
    ["scheme-only", "https://"],
    ["inner whitespace", "https://drive.google.com/a b"],
    ["empty", ""]
  ])("rejects a %s value", (_label, value) => {
    expect(isValidAttachmentUrl(value)).toBe(false);
  });

  it("rejects a URL longer than the database limit", () => {
    const tooLong = `https://drive.google.com/${"a".repeat(ATTACHMENT_URL_MAX_LENGTH)}`;
    expect(isValidAttachmentUrl(tooLong)).toBe(false);
  });
});

describe("normalizeAttachments", () => {
  it("accepts an empty set as the explicit clear state", () => {
    expect(normalizeAttachments([])).toEqual({ ok: true, items: [] });
  });

  it("trims the label and URL while preserving array order", () => {
    const result = normalizeAttachments([
      { label: "  Budget 2026  ", url: `  ${DRIVE_URL}  ` },
      {
        label: "Report",
        url: "https://drive.google.com/file/d/second/view",
        sortOrder: 99
      }
    ]);

    expect(result).toEqual({
      ok: true,
      items: [
        { label: "Budget 2026", url: DRIVE_URL },
        {
          label: "Report",
          url: "https://drive.google.com/file/d/second/view"
        }
      ]
    });
  });

  it("accepts exactly the maximum number of items", () => {
    const attachments = Array.from(
      { length: ATTACHMENT_MAX_ITEMS },
      (_, i) => ({
        label: `Attachment ${i + 1}`,
        url: `https://drive.google.com/file/d/${i}/view`
      })
    );

    const result = normalizeAttachments(attachments);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.items).toHaveLength(ATTACHMENT_MAX_ITEMS);
  });

  it("rejects more than the maximum number of items", () => {
    const attachments = Array.from(
      { length: ATTACHMENT_MAX_ITEMS + 1 },
      (_, i) => ({
        label: `Attachment ${i + 1}`,
        url: `https://drive.google.com/file/d/${i}/view`
      })
    );

    expect(normalizeAttachments(attachments)).toEqual({
      ok: false,
      code: "too-many"
    });
  });

  it("rejects a blank label and reports the row index", () => {
    expect(
      normalizeAttachments([
        { label: "Valid", url: DRIVE_URL },
        { label: "   ", url: DRIVE_URL }
      ])
    ).toEqual({ ok: false, code: "empty-label", index: 1 });
  });

  it("rejects a label longer than the database limit", () => {
    expect(
      normalizeAttachments([
        {
          label: "a".repeat(ATTACHMENT_LABEL_MAX_LENGTH + 1),
          url: DRIVE_URL
        }
      ])
    ).toEqual({ ok: false, code: "label-too-long", index: 0 });
  });

  it("accepts a label of exactly the maximum code-point length", () => {
    const result = normalizeAttachments([
      { label: "😀".repeat(ATTACHMENT_LABEL_MAX_LENGTH), url: DRIVE_URL }
    ]);

    expect(result.ok).toBe(true);
  });

  it("rejects a non-https URL and reports the row index", () => {
    expect(
      normalizeAttachments([
        { label: "Valid", url: DRIVE_URL },
        { label: "Script", url: "javascript:alert(1)" }
      ])
    ).toEqual({ ok: false, code: "invalid-url", index: 1 });
  });

  it("rejects a duplicate label/url pair", () => {
    expect(
      normalizeAttachments([
        { label: "Budget", url: DRIVE_URL },
        { label: "  Budget  ", url: ` ${DRIVE_URL} ` }
      ])
    ).toEqual({ ok: false, code: "duplicate", index: 1 });
  });
});
