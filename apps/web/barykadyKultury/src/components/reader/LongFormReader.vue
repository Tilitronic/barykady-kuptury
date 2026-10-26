<template>
  <!--
    LongFormReader — the one long-form surface for documents
    (T-040, D-27/D-32/D-34/D-36/D-38).

    Layout: [TOC | article | controls] on wide viewports; a single column
    below 1024 px where the TOC collapses to its PageToc <details> and the
    controls stack after the article — 320 px safe, no horizontal scroll
    (DESIGN_SYSTEM.md §6).

    Language contract (D-27): the selector lists ONLY locales with readable
    content, sets `?lang=` through the parent, and changes nothing about the
    route locale or the UI chrome. The `article lang` is the content locale.

    Legacy contract (D-38): rows without a supported AST but with plain-text
    `body` render through the existing restricted rich-text parser — safe but
    unstructured, hence deliberately NO TOC for legacy text (there are no
    AST heading nodes to anchor). `unsupported` is an explicit state, never
    a blank shell.
  -->
  <div class="long-form-reader">
    <!-- The title/description are content too: they carry the CONTENT lang
         (rev-1 F), as do the TOC links via `link-lang`. -->
    <h1 class="long-form-reader__title" :lang="contentLocale">{{ title }}</h1>
    <p
      v-if="description"
      class="long-form-reader__description"
      :lang="contentLocale"
    >
      {{ description }}
    </p>

    <p v-if="isFallback" class="long-form-reader__fallback" role="note">
      {{
        t("content.fallbackNote", {
          language: t(`content.fallbackLanguageNames.${contentLocale}`)
        })
      }}
    </p>

    <div
      v-if="availableLocales.length > 1"
      class="long-form-reader__languages"
      data-testid="reader-language"
    >
      <!-- A VISIBLE label (rev-1 C): an unlabeled chip row is discoverable
           only to sighted users who guess its purpose. The radiogroup points
           at it with aria-labelledby, so the group has the same visible name
           it always had. -->
      <span
        id="reader-language-label"
        class="long-form-reader__languages-label"
        >{{ t("reader.language.label") }}</span
      >
      <!--
        D-49/D-34: an exclusive choice belongs to a radiogroup. The `#label`
        slot is what carries `lang` onto each autonym — WCAG 3.1.2 needs the
        option text marked in its own language, and a string-only label prop
        would flatten that away.
      -->
      <BkOptionGroup
        :model-value="contentLocale"
        :options="languageOptions"
        aria-labelledby="reader-language-label"
        class="long-form-reader__language-group"
        inline
        @update:model-value="onLocaleSelect"
      >
        <template #label="option">
          <span :lang="languageOptionLang(option)">{{
            languageOptionLabel(option)
          }}</span>
        </template>
      </BkOptionGroup>
    </div>

    <div
      class="long-form-reader__layout"
      :class="{ 'long-form-reader__layout--toc-collapsed': !tocVisible }"
    >
      <ReaderToc
        v-if="tocItems.length > 0"
        :items="tocItems"
        :visible="tocVisible"
        :link-lang="contentLocale"
        @toggle="tocVisible = !tocVisible"
      />

      <article
        class="long-form-reader__article"
        :lang="contentLocale"
        :style="articleStyle"
      >
        <!-- States first: the shell is never blanked by a failing load. -->
        <p
          v-if="status === 'loading'"
          ref="statusRegion"
          class="long-form-reader__state"
          role="status"
          tabindex="-1"
        >
          {{ t("content.loading") }}
        </p>
        <template v-else-if="status === 'unavailable'">
          <p class="long-form-reader__state">{{ t("content.unavailable") }}</p>
          <!--
            BkButton (outline) keeps the control on the seam. The retry text
            is the visible accessible name; the retained aria-label matches
            it exactly, so label-in-name (WCAG 2.5.3) still holds.
          -->
          <BkButton
            variant="outline"
            class="long-form-reader__retry focus-ring"
            :label="t('reader.retry')"
            :aria-label="t('reader.retry')"
            @click="requestRetry"
          />
        </template>
        <p v-else-if="status === 'empty'" class="long-form-reader__state">
          {{ t("reader.states.empty") }}
        </p>
        <p v-else-if="status === 'unsupported'" class="long-form-reader__state">
          {{ t("reader.states.unsupported") }}
          <!-- The download sentence only when the page actually offers a
             download (rev-1 F) — never promise what the view lacks. -->
          <template v-if="offersDownload">
            {{ t("reader.states.unsupportedDownload") }}
          </template>
        </p>

        <template v-else-if="bodyAst">
          <AstBody
            :document="bodyAst"
            :assets="assets"
            :supabase="supabase"
            :new-tab-label="t('content.opensInNewTab')"
            :label-lang="uiLocale"
          />
        </template>
        <template v-else-if="body">
          <LocalizedRichText
            :content="body"
            :lang="contentLocale"
            :new-tab-label="t('content.opensInNewTab')"
            :label-lang="uiLocale"
          />
        </template>

        <!-- Owner-offered original file (T-041 S4): a same-origin link to
             the content-original endpoint, which redirects to a short-lived
             signed URL. The page builds the URL only when the published row
             opts in; no storage path or credential ever reaches this layer. -->
        <p
          v-if="status === 'ready' && originalDownloadUrl"
          class="long-form-reader__original"
        >
          <BkButton
            tag="a"
            :href="originalDownloadUrl"
            variant="secondary"
            icon="download"
            :label="t('reader.controls.downloadOriginal')"
            data-testid="download-original"
          />
        </p>

        <!-- Page-owned extras (document files/meta) below the body. -->
        <slot />
      </article>

      <aside v-if="status === 'ready'" class="long-form-reader__controls">
        <ReaderControls
          :settings="settings"
          @update="applyLiveSettings"
          @commit="commitSettings"
          @reset="resetSettings"
        />
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import LocalizedRichText from "@/components/content/LocalizedRichText.vue";
import { BkButton, BkOptionGroup } from "@/components/bk";
import ReaderToc from "./ReaderToc.vue";
import ReaderControls from "./ReaderControls.vue";
import AstBody from "./AstBody.vue";
import { astHeadingItems } from "./astRenderer";
import { SUPABASE_CLIENT_KEY } from "@/features/content/supabaseInjection";
import { LOCALE_LABELS, type Locale } from "@/features/i18n/locales";
import type {
  ReaderAsset,
  ReaderDocumentStatus,
  ReaderDocumentV1
} from "@/features/reader/types";

import {
  LINE_SPACING_STEPS,
  MEASURE_WIDTHS,
  DEFAULT_READER_SETTINGS,
  loadReaderSettings,
  removeReaderSettings,
  saveReaderSettings,
  TEXT_SIZE_STEPS,
  type ReaderSettings
} from "./readerSettings";

/**
 * The component is presentation + preferences; the page owns data fetching
 * (`useReaderDocument`) and URL writes (`?lang=` push), keeping this
 * component testable with plain props.
 */
const props = defineProps<{
  title: string;
  description?: string | null;
  bodyAst: ReaderDocumentV1 | null;
  body: string | null;
  contentLocale: Locale;
  uiLocale: Locale;
  availableLocales: readonly Locale[];
  assets?: readonly ReaderAsset[];
  status: ReaderDocumentStatus;
  /** localStorage key (per reader, D-34) — built via `readerSettingsKey`. */
  storageKey: string;
  /** Page-computed: resolved translation is a fallback, not a choice. */
  isFallback?: boolean;
  /** Whether the page renders a download affordance (unsupported copy split). */
  offersDownload?: boolean;
  /**
   * Same-origin content-original URL for the owner-approved source file.
   * The page sets it only when the published row carries
   * `allowOriginalDownload` (default off); null/undefined renders nothing.
   */
  originalDownloadUrl?: string | null;
}>();

const emit = defineEmits<{
  "change-locale": [locale: Locale];
  retry: [];
}>();

const { t } = useI18n();
const supabase = inject(SUPABASE_CLIENT_KEY, null);

const settings = ref<ReaderSettings>(loadReaderSettings(props.storageKey));

/** TOC visibility lives here: the GRID COLUMN depends on it (rev-1 B3). */
const tocVisible = ref(true);

/** One radiogroup option; `lang` is what the `#label` slot marks. */
interface LanguageOption {
  readonly value: Locale;
  readonly label: string;
  readonly lang: Locale;
}

/**
 * Radiogroup options. `label` is kept here as well as in the slot so the
 * option object stays a complete, inspectable record; the slot uses the same
 * value but wraps it in a `lang`-marked span.
 */
const languageOptions = computed<LanguageOption[]>(() =>
  props.availableLocales.map(locale => ({
    value: locale,
    label: LOCALE_LABELS[locale],
    lang: locale
  }))
);

/**
 * BkOptionGroup forwards the scoped slot untyped (the wrapper cannot know the
 * call-site option shape), so these helpers narrow the two fields the label
 * renders. Keeping the casts here leaves the template declarative.
 */
function languageOptionLang(option: unknown): string {
  return (option as LanguageOption).lang;
}

function languageOptionLabel(option: unknown): string {
  return (option as LanguageOption).label;
}

function onLocaleSelect(locale: Locale): void {
  emit("change-locale", locale);
}

/**
 * Retry is destructive to focus: the button is the focused element, and the
 * loading state replaces it, which would otherwise drop the keyboard user on
 * `<body>`. The status paragraph is the persistent region for that state, so
 * we let the D-27/reader state machine re-render first and then move focus
 * there. The flag scopes the move to a user-initiated retry; an initial load
 * must not steal focus.
 */
const statusRegion = ref<HTMLElement | null>(null);
const retryRequested = ref(false);

function requestRetry(): void {
  retryRequested.value = true;
  emit("retry");
}

watch(
  () => props.status,
  async status => {
    if (status === "loading" && retryRequested.value) {
      retryRequested.value = false;
      await nextTick();
      statusRegion.value?.focus();
      return;
    }

    // A failed retry returns to `unavailable`; forget the pending intent so a
    // later, unrelated load cannot inherit focus.
    if (status !== "unavailable") {
      retryRequested.value = false;
    }
  },
  { flush: "post" }
);

watch(
  () => props.storageKey,
  key => {
    settings.value = loadReaderSettings(key);
  }
);

/** Drag frames apply live but must not hammer localStorage (rev-1 F). */
function applyLiveSettings(next: ReaderSettings): void {
  settings.value = next;
}

/** Release/commit points persist. */
function commitSettings(next: ReaderSettings): void {
  settings.value = next;
  saveReaderSettings(props.storageKey, next);
}

function resetSettings(): void {
  settings.value = { ...DEFAULT_READER_SETTINGS };
  removeReaderSettings(props.storageKey);
}

/**
 * TOC from AST headings only. Legacy plain text is documented as TOC-less:
 * the restricted Markdown parser output has no stable anchor contract.
 */
const tocItems = computed(() =>
  astHeadingItems(props.bodyAst).map(heading => ({
    id: heading.id,
    label: heading.label,
    level: heading.level
  }))
);

/**
 * Reading preferences as CSS custom properties on the article only. The
 * --prose-* hooks ride the same element so EVERY descendant block — AST or
 * legacy rich text — reads them: one measure for the whole article and
 * heading sizes as RELATIVE factors of the user's size step (2.125 / 1.5 /
 * 1.25 = the DESIGN_SYSTEM §2 desktop ratios over the 16 px body). Inside
 * the reader the type scale therefore follows the reader, not the viewport.
 */
const articleStyle = computed(() => ({
  "--lfr-font-size": `${String(TEXT_SIZE_STEPS[settings.value.textSize])}rem`,
  "--lfr-measure": MEASURE_WIDTHS[settings.value.measure],
  "--lfr-line-height": String(LINE_SPACING_STEPS[settings.value.lineSpacing])
}));
</script>

<style scoped>
.long-form-reader__title {
  max-width: 65ch;
  margin: 0 0 0.5rem;
  font-size: var(--font-size-h1);
}

.long-form-reader__description {
  max-width: 65ch;
  margin: 0 0 1rem;
  color: var(--color-text-muted);
}

.long-form-reader__fallback {
  max-width: 65ch;
  margin: 0 0 1.5rem;
  padding: 0.75rem 1rem;
  border-inline-start: 3px solid var(--color-accent);
  background-color: var(--color-surface);
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}

/* ── Content-language selector (D-27) ─────────────────────────────────────── */

.long-form-reader__languages {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-block-end: 1.5rem;
}

.long-form-reader__languages-label {
  margin-inline-end: 0.25rem;
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
  font-weight: 700;
}

/*
 * The chip look is authored, not utility classes: QOptionGroup renders the
 * radiogroup and the keyboard/selection contract, while the scoped rules
 * below turn each radio into a 2.75rem chip.
 */
.long-form-reader__language-group {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  /* QOptionGroup ships gutter margins for block layouts; the flex gap above
     replaces them so the chips line up with the existing label. */
  margin-inline-start: 0;
}

.long-form-reader__language-group > :deep(div) {
  margin-inline-start: 0;
}

/*
 * WHY the indicator is hidden: D-49 keeps QOptionGroup for its radiogroup
 * semantics, but the design is a chip row. The whole root stays the hit
 * target (min-height 2.75rem, WCAG 2.5.8), so hiding the visual dot does not
 * shrink the control.
 */
.long-form-reader__language-group :deep(.q-radio) {
  min-height: 2.75rem;
  padding: 0.375rem 0.875rem;
  border: 1px solid var(--color-border);
  border-radius: 0.375rem;
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}

.long-form-reader__language-group :deep(.q-radio__inner) {
  display: none;
}

.long-form-reader__language-group :deep(.q-radio__label) {
  padding: 0;
}

.long-form-reader__language-group :deep(.q-radio:hover) {
  color: var(--color-link);
  border-color: var(--color-link);
}

/*
 * Current-language cue: Quasar exposes the checked state as aria-checked on
 * the radio root. Border thickness + weight are non-colour signals, so the
 * state survives the suppressed indicator and colour-vision differences
 * (DESIGN_SYSTEM §6).
 */
.long-form-reader__language-group :deep(.q-radio[aria-checked="true"]) {
  border: 2px solid var(--color-accent);
  color: var(--color-text);
  font-weight: 600;
}

/* ── Three-column reading layout (grid AREAS, rev-1 D) ──────────────────────

   DOM order is toc → article → controls (screen readers get the text first);
   at < 1024 px the AREAS put the controls visually ABOVE the article so a
   phone reader can set type before reading — without reordering the DOM.

   Full-bleed band (measure-cascade fix): the shell's 72rem column cannot
   host a 13rem TOC, a 15rem controls rail AND a 78ch reading column — the
   track clipped every measure step, so the Line-width control did nothing
   at large text sizes. At ≥1024 px the reader bleeds past the shell into a
   centered 90rem band: the TOC and controls sit OUTSIDE the prose, and the
   78ch wide step (≈54rem at the biggest text step) always has real room.
   Same idiom as the About rail (about-page__bleed); app.scss clips the
   root horizontally so the 100vw overshoot never scrolls. */

.long-form-reader {
  min-width: 0;
}

@media (min-width: 1024px) {
  .long-form-reader {
    margin-inline: calc(50% - 50vw);
    padding-inline: max(1.25rem, calc((100vw - 90rem) / 2));
  }
}

.long-form-reader__layout {
  display: grid;
  gap: 2rem;
  align-items: start;
  grid-template-columns: 1fr;
  grid-template-areas:
    "toc"
    "controls"
    "article";
}

.long-form-reader__layout > .reader-toc {
  grid-area: toc;
}

.long-form-reader__article {
  grid-area: article;
}

.long-form-reader__controls {
  grid-area: controls;
}

@media (min-width: 1024px) {
  .long-form-reader__layout {
    grid-template-columns: 12rem minmax(0, 1fr);
    grid-template-areas:
      "toc article"
      "toc controls";
  }

  /*
   * B2: the GRID ITEM sticks — PageToc's own sticky cannot travel inside a
   * content-height wrapper, so the wrapper takes over and the inner nav is
   * neutralized. max-height + overflow keeps a long TOC scrollable.
   */
  .long-form-reader__layout > .reader-toc {
    position: sticky;
    top: 5rem;
    max-height: calc(100dvh - 6rem);
    overflow-y: auto;
    align-self: start;
  }

  .long-form-reader__layout :deep(.page-toc) {
    position: static;
    max-height: none;
    overflow: visible;
  }
}

@media (min-width: 1440px) {
  .long-form-reader__layout {
    grid-template-columns: 13rem minmax(0, 1fr) 15rem;
    grid-template-areas: "toc article controls";
  }

  /* B3: hiding collapses the column to the toggle's own width — no 13rem gap. */
  .long-form-reader__layout--toc-collapsed {
    grid-template-columns: min-content minmax(0, 1fr) 15rem;
  }
}

@media (min-width: 1024px) and (max-width: 1439px) {
  .long-form-reader__layout--toc-collapsed {
    grid-template-columns: min-content minmax(0, 1fr);
  }
}

.long-form-reader__article {
  min-width: 0;
  /* The committed preferences land here as custom properties (inline style). */
  font-size: var(--lfr-font-size, var(--font-size-body));
  line-height: var(--lfr-line-height, 1.5);
  max-width: var(--lfr-measure, 65ch);

  /*
   * Cascade fix (settings applied only to plain paragraphs): every block
   * type inside the article must obey the same three preferences. These
   * hooks are consumed by LocalizedRichText too, so both body renderers
   * scale identically; the block rules below override the global element
   * styles (typography.css) that previously pinned absolute sizes.
   */
  --prose-measure: none;
  --prose-h2-size: calc(var(--lfr-font-size, 1rem) * 2.125);
  --prose-h3-size: calc(var(--lfr-font-size, 1rem) * 1.5);
  --prose-h4-size: calc(var(--lfr-font-size, 1rem) * 1.25);
  --prose-small-size: calc(var(--lfr-font-size, 1rem) * 0.875);
}

/*
 * Text blocks follow the user's size AND line-height: the global `p`/`li`
 * element rules (fluid --font-size-body, fixed --line-height-body) applied
 * on top of inheritance before — inheriting instead keeps one rhythm for
 * lists, quotes and table cells alike.
 */
.long-form-reader__article :deep(p),
.long-form-reader__article :deep(li),
.long-form-reader__article :deep(blockquote),
.long-form-reader__article :deep(sup),
.long-form-reader__article :deep(small) {
  font-size: inherit;
  line-height: inherit;
}

/* Headings: relative factors off the user step (see --prose hooks). */
.long-form-reader__article :deep(h2),
.long-form-reader__article :deep(h3),
.long-form-reader__article :deep(h4) {
  margin-block: 2rem 0.75rem;
  scroll-margin-top: 5rem;
  line-height: var(--line-height-heading);
}

.long-form-reader__article :deep(h2) {
  font-size: var(--prose-h2-size, var(--font-size-h2));
}

.long-form-reader__article :deep(h3) {
  font-size: var(--prose-h3-size, var(--font-size-h3));
}

.long-form-reader__article :deep(h4) {
  font-size: var(--prose-h4-size, var(--font-size-h4));
}

.long-form-reader__article :deep(p),
.long-form-reader__article :deep(ul),
.long-form-reader__article :deep(ol),
.long-form-reader__article :deep(blockquote),
.long-form-reader__article :deep(pre),
.long-form-reader__article :deep(table),
.long-form-reader__article :deep(figure) {
  /* Block rhythm is the DS baseline: paragraph spacing left the settings
     model (header-lane simplification), so the old --lfr-para-space is gone. */
  margin-block: 0 1rem;
}

.long-form-reader__article :deep(blockquote) {
  margin-inline: 0;
  padding-inline-start: 1rem;
  border-inline-start: 3px solid var(--color-border);
  color: var(--color-text-muted);
}

.long-form-reader__article :deep(table) {
  border-collapse: collapse;
  width: 100%;
  font-size: inherit;
}

.long-form-reader__article :deep(caption) {
  padding-block-end: 0.5rem;
  color: var(--color-text-muted);
  font-size: var(--prose-small-size, var(--font-size-small));
  text-align: start;
}

.long-form-reader__article :deep(th),
.long-form-reader__article :deep(td) {
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--color-border);
  text-align: start;
  vertical-align: top;
}

.long-form-reader__article :deep(thead th) {
  background: var(--color-surface);
}

.long-form-reader__article :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 0.25rem;
}

.long-form-reader__article :deep(figcaption) {
  margin-block-start: 0.5rem;
  color: var(--color-text-muted);
  font-size: var(--prose-small-size, var(--font-size-small));
  line-height: inherit;
}

/* Code keeps the monospace face but rides the same scale as prose. */
.long-form-reader__article :deep(pre) {
  padding: 1rem;
  overflow-x: auto;
  border: 1px solid var(--color-border);
  border-radius: 0.375rem;
  background: var(--color-surface);
  font-family: var(--font-family-monospace, monospace);
  font-size: calc(var(--lfr-font-size, 1rem) * 0.875);
  line-height: var(--lfr-line-height, 1.5);
}

.long-form-reader__article :deep(code) {
  font-family: var(--font-family-monospace, monospace);
}

.long-form-reader__article :deep(.reader-footnote) {
  padding-block-start: 0.5rem;
  margin-block-end: 1rem;
  border-block-start: 1px dashed var(--color-border);
  color: var(--color-text-muted);
  font-size: var(--prose-small-size, var(--font-size-small));
  line-height: inherit;
}

.long-form-reader__state {
  color: var(--color-text-muted);
}

/* Keep the coarse-pointer target from the old native button. The outline
   treatment itself is BkButton's variant default. */
.long-form-reader__retry {
  min-height: 2.75rem;
}

.long-form-reader__controls {
  min-width: 0;
  padding: 1rem;
  border: 1px solid var(--color-border);
  border-radius: 0.5rem;
  background: var(--color-surface);
}

@media (max-width: 1023px) {
  .long-form-reader__controls {
    margin-block-start: 0.5rem;
  }
}

/* Print: the reader's chrome disappears, the text prints at measure. */
@media print {
  .reader-toc,
  .long-form-reader__controls,
  .long-form-reader__languages {
    display: none;
  }

  .long-form-reader__article {
    max-width: none;
  }
}
</style>
