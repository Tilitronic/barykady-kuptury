<template>
  <QFile
    :model-value="modelValue"
    v-bind="merged"
    @update:model-value="emit('update:modelValue', $event)"
    @rejected="emit('rejected', $event)"
  >
    <template v-for="(_, name) in $slots" #[name]="scope">
      <slot :name="name" v-bind="(scope as Record<string, unknown>) ?? {}" />
    </template>
  </QFile>
</template>

<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { QFile, type QRejectedEntry } from "quasar";

/**
 * BkFile — the bk/ seam over Quasar QFile for admin file selection.
 *
 * WHY QFile and not QUploader: QUploader is designed to POST a multipart body
 * to an HTTP endpoint. These files never travel that way — they go through the
 * feature modules in `features/files` (validate → Supabase Storage upload →
 * persist the object path). QFile owns only the native picker, the selected
 * file's display and the acceptance/size guards, so it fits that contract
 * without an endpoint to point at.
 *
 * WHY outlined is the only visual default: DESIGN_SYSTEM §5 names outlined as
 * the single field treatment, so a file field must look like the text fields
 * beside it. Callers can override it through attrs (pass-through wins).
 *
 * WHY `clearable` is NOT a wrapper default: clearing a QFile emits `null`.
 * That is only safe when the surrounding form also clears everything derived
 * from the picked file (storage path, MIME type, byte size). The wrapper
 * cannot know that, so each call-site opts in explicitly.
 *
 * WHY modelValue is declared: Quasar's field components type modelValue as
 * required, so leaving it to $attrs would break vue-tsc. The value is
 * forwarded verbatim; in single-file mode QFile emits the `File` itself (not
 * an array), which the call-sites adapt to.
 *
 * WHY `for` is the id/binding hook: QFile renders its own `<label>` and writes
 * the native input id from its `for` prop. Passing a plain `id` attribute
 * would be overwritten by Quasar's generated control id and break the
 * label→input association the admin forms (and their a11y gates) rely on.
 */
defineOptions({ inheritAttrs: false });

defineProps<{ modelValue?: File | FileList | File[] | null }>();

/**
 * WHY the wrapper re-emits instead of letting the listener ride $attrs:
 * QFile's update listener is the wrapper's own contract (single file → File),
 * and declaring it keeps the component's emitted-event log truthful for the
 * tests that pin that shape. The payload is forwarded untouched.
 */
const emit = defineEmits<{
  "update:modelValue": [value: File | FileList | File[] | null];
  rejected: [entries: QRejectedEntry[]];
}>();

const attrs = useAttrs();

/**
 * WHY computed instead of a one-time object spread: props such as `error` and
 * `error-message` change after mount when validation runs. A frozen snapshot
 * would keep the initial values forever — the T-048 stale-validation defect.
 */
const merged = computed(() => ({
  outlined: true,
  ...(attrs as Record<string, unknown>)
}));
</script>
