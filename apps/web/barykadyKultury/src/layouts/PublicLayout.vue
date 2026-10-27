<template>
  <!--
    PublicLayout — accessible, responsive page shell (T-011), now on the
    Quasar layout family through the bk/ seam (T-049 Phase 5, D-50).

    Landmark order (DESIGN_SYSTEM.md §6):
      1. Skip-to-content link — FIRST focusable element in tab order.
      2. BkHeader `<header>` (banner) with AppHeader content.
      3. BkPageContainer > BkPage `<main id="main">` — the skip target.
      4. BkFooter `<footer>` (contentinfo) with AppFooter content.

    Each landmark exists exactly once: AppHeader and AppFooter are
    content-only roots, and BkPage is the single `<main>`.

    The layout is used as a Vue Router layout component: pages render via
    <RouterView /> inside the <main> landmark and must NOT wrap themselves in
    a separate shell. The outer AppShell.vue remains for the global 404 path
    which does not carry a locale segment and is deliberately not migrated
    (a QLayout there would add no requirement — see the T-049 report).
  -->
  <BkLayout class="public-layout">
    <!--
      The @click.prevent handler (which also fires on keyboard Enter since
      pressing Enter on a focused <a> dispatches a synthetic click event)
      explicitly focuses <main tabindex="-1">, bypassing Vue Router's history
      interception of hash links (#main would be treated as a route hash push
      and never move DOM focus). WCAG 2.4.1 bypass-blocks pattern.
    -->
    <a
      href="#main"
      class="public-layout__skip-link focus-ring"
      @click.prevent="skipToMain"
      >{{ t("common.skipToContent") }}</a
    >

    <BkHeader>
      <AppHeader />
    </BkHeader>

    <BkPageContainer>
      <BkPage id="main" class="public-layout__main" tabindex="-1">
        <RouterView />
      </BkPage>
    </BkPageContainer>

    <BkFooter>
      <AppFooter />
    </BkFooter>
  </BkLayout>
</template>

<script setup lang="ts">
import { inject, onMounted } from "vue";
import { useI18n } from "vue-i18n";

import {
  BkFooter,
  BkHeader,
  BkLayout,
  BkPage,
  BkPageContainer
} from "@/components/bk";
import AppHeader from "@/components/navigation/AppHeader.vue";
import AppFooter from "@/components/navigation/AppFooter.vue";
import { SUPABASE_CLIENT_KEY } from "@/features/content/supabaseInjection";
import { loadOrganizationSettings } from "@/features/settings/state";

/**
 * T-011 — PublicLayout.
 *
 * This is the Quasar route layout component for all locale-prefixed public
 * routes. Pages are rendered via <RouterView /> and must NOT use AppShell.
 *
 * The skip link targets `#main` with `tabindex="-1"` so the <main> element
 * (BkPage) is programmatically focusable when the link is activated. This
 * satisfies WCAG 2.4.1 (bypass blocks).
 */
const { t } = useI18n();

/**
 * T-048 — load the org settings once per public layout mount.
 *
 * A failed/unconfigured read leaves the static parity shape in place, so the
 * public site never depends on this call succeeding. Toggling a fact in the
 * admin updates the shared store immediately and the next mount re-reads the
 * visible projection from the database.
 */
const supabase = inject(SUPABASE_CLIENT_KEY, null);
onMounted(() => {
  void loadOrganizationSettings(supabase);
});

/**
 * Explicitly move focus to the <main> landmark.
 *
 * A bare `href="#main"` in history-mode SPA can be intercepted by Vue Router
 * as a hash push, which navigates but never moves DOM focus. Using
 * element.focus() sidesteps the router entirely and is the correct WCAG 2.4.1
 * implementation pattern.
 */
function skipToMain(): void {
  const main = document.getElementById("main") as HTMLElement | null;
  if (main) {
    main.focus();
    main.scrollIntoView();
  }
}
</script>

<style scoped>
/*
 * The drawer lives inside AppHeader, which lives inside BkHeader. QHeader
 * creates a stacking context at Quasar's $z-marginals (2000), and QFooter is
 * a later sibling with the SAME z-index — so the footer would paint (and
 * receive pointer events) above the open drawer's aside and backdrop. Raise
 * only the header context by one; Quasar's own component z-indexes stay
 * intact, and the skip link (3000) still sits above both.
 */
:deep(.q-header) {
  z-index: 2001;
}

/* ── Skip link ───────────────────────────────────────────────────────────── */

/*
  The skip link is visually hidden until focused. This satisfies WCAG 2.4.1
  without permanently occupying header space. Positioned relative to the
  viewport top-left; z-index sits above Quasar's fixed header
  ($z-marginals = 2000) so the focused link is never painted underneath it.

  Contrast on --color-surface-raised (light: #FAFAFA, dark: #353333):
    light → NERO text on #FAFAFA: 14.79:1 AAA ✓
    dark  → GRAY93 text on #353333: 10.72:1 AAA ✓
  (tokens.css contrast table)
*/
.public-layout__skip-link {
  position: absolute;
  left: -9999px;
  z-index: 3000;
  padding: 0.625rem 1rem;
  background: var(--color-surface-raised);
  color: var(--color-text);
  font-weight: 600;
  text-decoration: none;
  border-radius: 0 0 0.375rem 0;
  box-shadow: var(--shadow-md);
}

.public-layout__skip-link:focus {
  left: 0;
  top: 0;
}

/* ── Main content ────────────────────────────────────────────────────────── */

/*
  BkPage is a child of BkPageContainer (not of QLayout), so centering with
  auto margins cannot disturb Quasar's header/footer offset padding. The
  full-bleed About/reader bands measure their percentage bleed against this
  content box, so its max-width and padding are the shell contract.
*/
.public-layout__main {
  /* Remove default focus outline on main (only programmatically focusable
     via the skip link, not via Tab). */
  outline: none;
  padding: 2rem 1.25rem 4rem;
  max-width: 72rem;
  margin: 0 auto;
  width: 100%;
}

/* ── Responsive: narrow viewports and 200% zoom ──────────────────────────── */

@media (max-width: 480px) {
  .public-layout__main {
    padding: 1.5rem 1rem 3rem;
  }
}

/*
 * Phone band (< 600 px): MobileBottomNav is a fixed bar — content must
 * scroll clear of it, plus the device safe-area inset (home indicator).
 */
@media (max-width: 599px) {
  .public-layout__main {
    padding-bottom: calc(5.5rem + env(safe-area-inset-bottom));
  }
}
</style>
