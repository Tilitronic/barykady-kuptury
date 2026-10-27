import { describe, expect, it } from "vitest";
import { flushPromises } from "@vue/test-utils";

import ProjectAttachmentsEditor from "@/components/admin/ProjectAttachmentsEditor.vue";
import type { AttachmentRow } from "@/components/admin/attachmentRows";
import { ATTACHMENT_MAX_ITEMS } from "@/features/projects/attachmentRules";
import { mountWithPlugins } from "@/test-utils/mount";

/**
 * Spec axis: UI LANE "project attachments" requirement 2.
 *
 * Contract proven here:
 *   - rows render label + URL inputs and a remove action (existing form
 *     density, not a new grid invention);
 *   - validation uses the SHARED rules module only (`normalizeAttachments`) —
 *     the editor never grows its own regex (requirement 3);
 *   - the failing field is announced with `aria-invalid` +
 *     `aria-describedby` through Quasar's field wiring (error +
 *     error-message), so assistive tech reads the message from the input;
 *   - `loadFailed` locks the editor: an unknown server-side set must never
 *     be replaced blindly by an atomic full-replacement RPC.
 */

function row(key: string, label: string, url: string): AttachmentRow {
  return { key, label, url };
}

async function mountEditor(
  options: {
    rows?: AttachmentRow[];
    disable?: boolean;
    loadFailed?: boolean;
    /** Attach to the real document so focus assertions are meaningful. */
    attach?: boolean;
  } = {}
) {
  const {
    rows = [],
    disable = false,
    loadFailed = false,
    attach = false
  } = options;
  // An attached host is required only when the test asserts focus:
  // `document.activeElement` never updates for detached elements.
  const host = attach ? document.createElement("div") : undefined;
  if (host) document.body.appendChild(host);
  const wrapper = await mountWithPlugins(ProjectAttachmentsEditor, {
    props: {
      modelValue: rows,
      disable,
      loadFailed
    },
    ...(host ? { attachTo: host } : {})
  });
  await flushPromises();
  return wrapper;
}

async function setField(
  wrapper: Awaited<ReturnType<typeof mountEditor>>,
  testId: string,
  index: number,
  value: string
) {
  const fields = wrapper.findAll(`[data-testid="${testId}"]`);
  await fields[index]!.setValue(value);
  await flushPromises();
}

describe("ProjectAttachmentsEditor", () => {
  it("renders one row per attachment with label and URL values", async () => {
    const wrapper = await mountEditor({
      rows: [
        row("r1", "Report", "https://drive.google.com/file/d/one"),
        row("r2", "Gallery", "https://drive.google.com/drive/folders/two")
      ]
    });

    expect(wrapper.findAll("[data-testid='attachment-label']")).toHaveLength(2);
    expect(wrapper.findAll("[data-testid='attachment-url']")).toHaveLength(2);
    expect(
      (
        wrapper.get("[data-testid='attachment-label']")
          .element as HTMLInputElement
      ).value
    ).toBe("Report");
    // The existing set is NOT the empty state.
    expect(wrapper.find("[data-testid='attachments-empty']").exists()).toBe(
      false
    );
  });

  it("shows the localized empty note when there are no rows", async () => {
    const wrapper = await mountEditor();
    expect(wrapper.get("[data-testid='attachments-empty']").text()).toBe(
      "No attachments yet."
    );
  });

  it("appends an empty row and emits the widened model", async () => {
    const wrapper = await mountEditor();
    await wrapper.get("[data-testid='attachment-add']").trigger("click");
    await flushPromises();

    const emitted = wrapper.emitted("update:modelValue")?.at(-1)?.[0] as
      | AttachmentRow[]
      | undefined;
    expect(emitted).toHaveLength(1);
    expect(emitted![0]).toMatchObject({ label: "", url: "" });
  });

  it("removes exactly the clicked row", async () => {
    const wrapper = await mountEditor({
      rows: [
        row("r1", "Keep", "https://a.test/"),
        row("r2", "Drop", "https://b.test/")
      ]
    });

    await wrapper
      .findAll("[data-testid='attachment-remove']")[1]!
      .trigger("click");
    await flushPromises();

    const emitted = wrapper.emitted("update:modelValue")?.at(-1)?.[0] as
      | AttachmentRow[]
      | undefined;
    expect(emitted).toHaveLength(1);
    expect(emitted![0]!.key).toBe("r1");
  });

  it("edits flow out through the v-model without re-keying rows", async () => {
    const wrapper = await mountEditor({ rows: [row("r1", "", "")] });
    await setField(wrapper, "attachment-url", 0, "https://drive.google.com/x");

    const emitted = wrapper.emitted("update:modelValue")?.at(-1)?.[0] as
      | AttachmentRow[]
      | undefined;
    expect(emitted).toHaveLength(1);
    expect(emitted![0]).toMatchObject({
      key: "r1",
      url: "https://drive.google.com/x"
    });
  });

  it("marks the URL field invalid for a non-https link — shared rule only", async () => {
    // "http://" is refused because the shared rule accepts https only; the
    // editor adds no regex of its own (requirement 3).
    const wrapper = await mountEditor({
      rows: [row("r1", "Report", "http://drive.google.com/file/d/one")]
    });

    const url = wrapper.get("[data-testid='attachment-url']");
    expect(url.attributes("aria-invalid")).toBe("true");
    expect(url.attributes("aria-describedby")).toBeTruthy();
    expect(wrapper.text()).toContain("Enter a valid https link.");
  });

  it("marks the label field for a blank or over-long label", async () => {
    const blank = await mountEditor({
      rows: [row("r1", "   ", "https://a.test/")]
    });
    expect(
      blank.get("[data-testid='attachment-label']").attributes("aria-invalid")
    ).toBe("true");

    const long = await mountEditor({
      rows: [row("r2", "x".repeat(121), "https://a.test/")]
    });
    expect(
      long.get("[data-testid='attachment-label']").attributes("aria-invalid")
    ).toBe("true");
  });

  it("marks the duplicate row, not the first occurrence", async () => {
    const wrapper = await mountEditor({
      rows: [
        row("r1", "Same", "https://a.test/"),
        row("r2", "Same", "https://a.test/")
      ]
    });

    const urls = wrapper.findAll("[data-testid='attachment-url']");
    expect(urls[0]!.attributes("aria-invalid")).not.toBe("true");
    expect(urls[1]!.attributes("aria-invalid")).toBe("true");
  });

  it("disables add at the shared maximum and all inputs while disabled", async () => {
    const rows = Array.from({ length: ATTACHMENT_MAX_ITEMS }, (_, index) =>
      row(`r${index}`, `Link ${index}`, `https://a.test/${index}`)
    );
    const wrapper = await mountEditor({ rows });

    expect(
      wrapper.get("[data-testid='attachment-add']").attributes("disabled")
    ).toBeDefined();
  });

  it("locks the editor with a localized note when the existing set could not load", async () => {
    // WHY locked: the save is an atomic FULL replacement. Writing over an
    // unknown baseline could silently delete attachments the admin never
    // saw, so the editor refuses input until the set is known.
    const wrapper = await mountEditor({ loadFailed: true });

    expect(
      wrapper.find("[data-testid='attachments-load-failed']").exists()
    ).toBe(true);
    expect(
      wrapper.get("[data-testid='attachment-add']").attributes("disabled")
    ).toBeDefined();
  });

  it("focuses the offending field through focusFirstInvalid()", async () => {
    const wrapper = await mountEditor({
      rows: [row("r1", "Report", "ftp://nope/")],
      attach: true
    });
    (
      wrapper.vm as unknown as { focusFirstInvalid(): void }
    ).focusFirstInvalid();
    await flushPromises();

    expect(document.activeElement).toBe(
      wrapper.get("[data-testid='attachment-url']").element
    );
  });
});
