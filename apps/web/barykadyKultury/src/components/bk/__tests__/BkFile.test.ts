import { describe, expect, it } from "vitest";

import { mountWithPlugins } from "@/test-utils/mount";

import BkFile from "../BkFile.vue";

/**
 * T-049 Phase 3 — BkFile contract.
 *
 * The admin uploads are not a transport feature: the picked `File` is handed
 * to `features/files/useUpload`, which validates it and uploads to Supabase
 * Storage. These tests therefore pin the picker contract (native input,
 * label association, accept/size guards) and the emitted value shape
 * (`File`, never an array) rather than Quasar's visual markup.
 */

describe("BkFile", () => {
  it("renders a real file input with its label programmatically associated", async () => {
    const wrapper = await mountWithPlugins(BkFile, {
      props: {
        modelValue: null,
        for: "cover-file",
        label: "Cover image",
        accept: "image/png,image/jpeg,image/webp",
        "data-testid": "cover-file"
      }
    });

    const input = wrapper.get('input[type="file"]');
    // `for` names both the native control and the wrapping label, so the
    // association survives even though QFile owns the markup.
    expect(input.attributes("id")).toBe("cover-file");
    // Attributes land on the native input, which is what E2E's setInputFiles
    // addresses (a wrapper div would not accept a file).
    expect(input.attributes("data-testid")).toBe("cover-file");
    expect(wrapper.get('label[for="cover-file"]').text()).toContain(
      "Cover image"
    );

    // Accept reaches the native input; the browser picker is the first guard.
    expect(input.attributes("accept")).toBe("image/png,image/jpeg,image/webp");

    // Brand field treatment is the wrapper default (DESIGN_SYSTEM §5).
    expect(wrapper.find(".q-file").exists()).toBe(true);
    expect(wrapper.find(".q-field--outlined").exists()).toBe(true);
  });

  it("emits the picked File itself, not a one-item array", async () => {
    const wrapper = await mountWithPlugins(BkFile, {
      props: { modelValue: null, for: "cover-file", label: "Cover image" }
    });

    const file = new File(["png"], "cover.png", { type: "image/png" });
    const input = wrapper.get('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      configurable: true,
      value: [file]
    });
    await input.trigger("change");

    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted).toHaveLength(1);
    // Single-file mode: call-sites pass this value straight to useUpload.
    expect(emitted?.[0]?.[0]).toBe(file);
    expect(Array.isArray(emitted?.[0]?.[0])).toBe(false);
  });

  it("rejects a file above max-file-size before emitting a value", async () => {
    const wrapper = await mountWithPlugins(BkFile, {
      props: {
        modelValue: null,
        for: "cover-file",
        label: "Cover image",
        maxFileSize: 3
      }
    });

    const input = wrapper.get('input[type="file"]');
    Object.defineProperty(input.element, "files", {
      configurable: true,
      value: [new File(["too large"], "cover.png", { type: "image/png" })]
    });
    await input.trigger("change");

    expect(wrapper.emitted("rejected")).toHaveLength(1);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  });
});
