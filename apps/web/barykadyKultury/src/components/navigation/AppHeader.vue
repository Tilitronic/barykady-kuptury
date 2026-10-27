<template>
  <div class="app-header" @keydown="handleHeaderEscape">
    <!--
      Brand links to the locale home through a single native navigation
      mechanism (RouterLink): plain clicks stay client-side while modified
      clicks (Ctrl/Cmd+click) pass through to the browser's open-in-new-tab.

      `kind="logotype"` is the documented override of the brandbook
      header→mark rule (DESIGN_SYSTEM.md §1): the bare mark rendered too
      small to read, so the header shows the full lockup. The image stays
      decorative — the link's aria-label carries the name.
    -->
    <RouterLink
      :to="`/${currentLocale}`"
      class="app-header__brand focus-ring"
      :aria-label="t('brand.logoLabel')"
    >
      <BrandLogo
        context="header"
        kind="logotype"
        size="md"
        :decorative="true"
      />
    </RouterLink>

    <!--
      Desktop/tablet inline panel. It is rendered only outside the drawer
      band, so the document never carries two navigation landmarks. `id`
      matches the hamburger's aria-controls in both placements; the drawer
      branch below keeps the same id on Quasar's scrolling content element.
    -->
    <div v-if="!isDrawerBand" id="app-panel" class="app-header__panel">
      <nav
        id="app-nav"
        data-testid="main-nav"
        class="app-header__nav"
        :aria-label="navLabel"
      >
        <ul class="app-header__nav-list">
          <li
            v-for="item in mainNavItems"
            :key="item.routeName"
            class="app-header__nav-item"
          >
            <RouterLink
              :to="`/${currentLocale}/${item.path}`"
              class="app-header__nav-link focus-ring"
              :aria-current="isActivePage(item) ? 'page' : undefined"
              @click="closeMenu"
            >
              {{ t(`nav.${item.labelKey}`) }}
            </RouterLink>
          </li>
        </ul>
      </nav>

      <!--
        Controls cluster: the search action and the verified social channels
        lead, the theme/language settings follow. Deliberate order — actions
        before settings. The mobile drawer reuses the same cluster markup
        below, so the global "/" and Ctrl/Cmd+K shortcuts reach search from
        either placement, and SocialLinks never leaves a dead placeholder
        when no URL is configured (D-05).
      -->
      <div class="app-header__controls">
        <SiteSearch v-if="!isPhoneBand" />
        <SocialLinks :links="config.socialLinks" variant="icon" />
        <ThemeToggle />
        <LanguageSwitcher />
      </div>
    </div>

    <!--
      Drawer band (< 1280 px): the full menu becomes a QDrawer. BkDrawer owns
      the 1279 px breakpoint, the bordered aside surface and the accessible
      name. `no-swipe-open` is deliberate: Quasar's edge opener sits above the
      fixed header and would intercept the hamburger / phone search strip.

      QDrawer does not trap focus by itself. Because this is a modal
      navigation surface with a backdrop, AppHeader installs `useFocusTrap`
      while the drawer is open and the page behind cannot be reached by Tab.
      Escape still closes and `closeMenu` returns focus to the trigger.
    -->
    <BkDrawer
      v-else
      id="app-panel"
      v-model="isMenuOpen"
      :label="navLabel"
      :breakpoint="DRAWER_BREAKPOINT"
      :width="320"
      bordered
      no-swipe-open
    >
      <div
        ref="drawerContentRef"
        class="app-header__drawer-inner"
        tabindex="-1"
        @keydown="handleNavKeydown"
      >
        <nav
          id="app-nav"
          data-testid="main-nav"
          class="app-header__nav"
          :aria-label="navLabel"
        >
          <BkList tag="ul" class="app-header__drawer-list">
            <li v-for="item in mainNavItems" :key="item.routeName">
              <!--
                WHY BkList/BkItem here: the drawer is a vertical list of
                destinations, so Quasar's row primitive gives the same
                48 px hit zones and hover/focus contract the desktop links
                have. `to` keeps it a real RouterLink; aria-current marks the
                active section exactly like the desktop nav.
              -->
              <BkItem
                :to="`/${currentLocale}/${item.path}`"
                class="app-header__nav-link app-header__nav-link--drawer focus-ring"
                :aria-current="isActivePage(item) ? 'page' : undefined"
              >
                {{ t(`nav.${item.labelKey}`) }}
              </BkItem>
            </li>
          </BkList>
        </nav>

        <div class="app-header__controls app-header__controls--drawer">
          <!--
            Search is available inside the drawer in every band. At the phone
            band the strip instance is unmounted while the drawer is open, so
            exactly one trigger exists and the modal surface keeps the search
            reachable (it used to cover the only strip trigger).
          -->
          <SiteSearch v-if="!isPhoneBand || isMenuOpen" />
          <SocialLinks :links="config.socialLinks" variant="icon" />
          <ThemeToggle />
          <LanguageSwitcher />
        </div>
      </div>
    </BkDrawer>

    <!-- Phone-band action strip: search (single instance, moved out of the
         drawer) and the hamburger fallback for the full menu. ——————————————— -->
    <div class="app-header__actions">
      <!--
        Phone-band strip search. It yields to the drawer's own instance while
        the modal drawer is open, keeping one (and only one) search trigger in
        the document at every moment.
      -->
      <SiteSearch v-if="isPhoneBand && !isMenuOpen" />

      <!--
        Mobile hamburger — shown only in the drawer band via CSS. It is a
        BkButton (QBtn) so the control uses the seam's focus ring and hit
        area; QBtn forwards aria-expanded/aria-controls untouched.
      -->
      <BkButton
        ref="triggerRef"
        type="button"
        variant="flat"
        data-testid="menu-trigger"
        class="app-header__menu-btn focus-ring"
        :aria-expanded="isMenuOpen"
        aria-controls="app-panel"
        @click="toggleMenu"
      >
        <span class="app-header__menu-icon" aria-hidden="true">
          {{ isMenuOpen ? "✕" : "☰" }}
        </span>
        <span class="sr-only">
          {{ isMenuOpen ? t("nav.closeMenu") : t("nav.openMenu") }}
        </span>
      </BkButton>
    </div>

    <MobileBottomNav
      :locale="currentLocale"
      :menu-open="isMenuOpen"
      @open-menu="isMenuOpen = true"
    />
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from "vue";
import { RouterLink, useRoute } from "vue-router";
import { useI18n } from "vue-i18n";

import { BkButton, BkDrawer, BkItem, BkList } from "@/components/bk";
import BrandLogo from "@/components/brand/BrandLogo.vue";
import LanguageSwitcher from "@/components/LanguageSwitcher.vue";
import SiteSearch from "@/components/search/SiteSearch.vue";
import MobileBottomNav from "@/components/navigation/MobileBottomNav.vue";
import SocialLinks from "@/components/navigation/SocialLinks.vue";
import ThemeToggle from "@/components/ThemeToggle.vue";
import { useFocusTrap } from "@/composables/useFocusTrap";
import { mainNavItems, type NavItem } from "@/config/navigation";
import { DEFAULT_LOCALE, isLocale } from "@/features/i18n/locales";
import { useOrganizationConfig } from "@/features/settings/state";

/**
 * AppHeader — the public header content: brand, locale-aware nav, search,
 * social channels, theme/language controls and the mobile menu.
 *
 * The landmark lives in BkHeader (QHeader's `<header>`), not here: a second
 * `<header>` would be a second banner landmark. This component supplies the
 * bar's inner layout only.
 *
 * ≥ 1280 px everything renders inline; below that the nav + controls collapse
 * into the hamburger drawer because the inline layout cannot fit brand + six
 * nowrap destinations + controls in the longest locale (uk), and a stacked
 * drawer keeps every accessible name intact at 320 px without CSS
 * workarounds (DESIGN_SYSTEM.md §4, §6).
 *
 * Escape closes the menu from any focused child and returns focus to the
 * trigger. The drawer is modal below 1280 px, so opening it installs a focus
 * trap: Tab/Shift+Tab wrap inside the drawer, and the page behind the backdrop
 * is not a tab stop. The desktop inline navigation is never trapped.
 */

const { t } = useI18n();
const route = useRoute();

/** Resolved locale from the URL, falling back to the default. */
const currentLocale = computed(() => {
  const { locale } = route.params as { locale?: unknown };
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});

/** T-048: social icons follow the settings visibility flags. */
const config = useOrganizationConfig(currentLocale);

/** Mobile drawer open/close state — never depends on hover. */
const isMenuOpen = ref(false);

/** Reference to the toggle so focus can be restored on close. */
const triggerRef = ref<InstanceType<typeof BkButton> | null>(null);

/**
 * Reference to the drawer's content root. The trap needs the real element so
 * it can recompute the focusable set from the current DOM, not from a snapshot
 * taken when the drawer opened.
 */
const drawerContentRef = ref<HTMLElement | null>(null);

/*
 * Phone band: viewport < 600 px (documented breakpoint of this lane). In
 * it the header becomes a slim brand strip — the section links move to
 * MobileBottomNav, the search trigger rides the strip, and the drawer
 * stays as the FULL menu (its landmark is renamed so the two navs never
 * share one accessible name). Tablet and desktop are untouched.
 */
const PHONE_BAND_QUERY = "(max-width: 599px)";

/*
 * Drawer band: the app's own 1280 px breakpoint, i.e. the last pixel of the
 * collapsed bar. BkDrawer passes the matching 1279 value to QDrawer; the two
 * must stay in lockstep or one pixel would render both placements.
 */
const DRAWER_BREAKPOINT = 1279;
const DRAWER_BAND_QUERY = `(max-width: ${DRAWER_BREAKPOINT}px)`;

function initialMediaMatch(query: string): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(query).matches
  );
}

const isPhoneBand = ref(initialMediaMatch(PHONE_BAND_QUERY));
const isDrawerBand = ref(initialMediaMatch(DRAWER_BAND_QUERY));

function onPhoneBandChange(event: MediaQueryListEvent): void {
  isPhoneBand.value = event.matches;
}

function onDrawerBandChange(event: MediaQueryListEvent): void {
  isDrawerBand.value = event.matches;
}

let phoneMql: MediaQueryList | null = null;
let drawerMql: MediaQueryList | null = null;

onMounted(() => {
  if (typeof window.matchMedia !== "function") return;

  phoneMql = window.matchMedia(PHONE_BAND_QUERY);
  isPhoneBand.value = phoneMql.matches;
  phoneMql.addEventListener("change", onPhoneBandChange);

  drawerMql = window.matchMedia(DRAWER_BAND_QUERY);
  isDrawerBand.value = drawerMql.matches;
  drawerMql.addEventListener("change", onDrawerBandChange);
});

onBeforeUnmount(() => {
  phoneMql?.removeEventListener("change", onPhoneBandChange);
  drawerMql?.removeEventListener("change", onDrawerBandChange);
});

/**
 * Leaving the drawer band unmounts the drawer. Reset the open flag so a
 * later resize back into the band cannot resurrect a stale open drawer (and
 * a stale aria-expanded value on the hidden hamburger).
 */
watch(isDrawerBand, inDrawerBand => {
  if (!inDrawerBand) isMenuOpen.value = false;
});

/**
 * Trap only the overlay/mobile drawer. At >= 1280 px the drawer is not
 * mounted at all and the inline navigation keeps native tab order.
 */
const isDrawerTrapActive = computed(
  () => isDrawerBand.value && isMenuOpen.value
);

useFocusTrap(drawerContentRef, isDrawerTrapActive);

/** Drawer landmark name: "Main navigation" normally; "Full menu" in the
 *  phone band, where the bottom bar is the main navigation. */
const navLabel = computed(() =>
  isPhoneBand.value ? t("nav.fullMenu") : t("nav.mainNav")
);

/** Open or close the mobile panel. */
function toggleMenu(): void {
  isMenuOpen.value = !isMenuOpen.value;
}

/**
 * QBtn does not focus itself on pointer activation, so the component ref is
 * unwrapped to its root `<button>` before restoring focus. (The same QBtn
 * behaviour is why AdminLayout restores focus on the sign-out control.)
 */
function focusMenuTrigger(): void {
  const element = triggerRef.value?.$el;
  if (element instanceof HTMLElement) {
    element.focus();
  }
}

/**
 * Close the mobile panel and return focus to the trigger button.
 * Called by the Escape key handler and by nav link clicks on mobile.
 */
function closeMenu(): void {
  isMenuOpen.value = false;
  // Return focus to the trigger; nextTick ensures the DOM has settled.
  void nextTick(() => {
    focusMenuTrigger();
  });
}

/*
 * Navigating away — including search-result activation from inside the
 * drawer — must not leave the drawer open over the new page. Only the flag
 * flips: focus belongs to the destination page, so it is deliberately NOT
 * returned to the trigger here (see SiteSearch deep-link focus and
 * DESIGN_SYSTEM.md §6).
 */
watch(
  () => route.fullPath,
  () => {
    isMenuOpen.value = false;
  }
);

/**
 * Escape from OUTSIDE the drawer (strip search, burger, bottom-bar More) —
 * and from inside it, because the event bubbles to this root. Both paths
 * call closeMenu (idempotent); QDrawer also handles Escape itself, but the
 * focus return is AppHeader's contract.
 */
function handleHeaderEscape(event: KeyboardEvent): void {
  if (event.key === "Escape" && isMenuOpen.value) {
    closeMenu();
  }
}

function handleNavKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    closeMenu();
  }
}

/**
 * Whether a nav item corresponds to the current page. Route-name matching
 * keeps the check locale-independent; the document reader (`about-…`)
 * counts as the About section via the prefix test below.
 */
function isActivePage(item: NavItem): boolean {
  const name = String(route.name ?? "");

  if (item.routeName === "about") {
    // Active for any About sub-route
    return name === "about" || name.startsWith("about-");
  }

  return name === item.routeName;
}
</script>

<style scoped>
/* ── Bar layout ──────────────────────────────────────────────────────────── */

/*
   3-column grid: brand logo | panel (nav + controls) | action strip. The
   landmark and the fixed positioning are owned by BkHeader/QHeader; this
   root is content only (no sticky/z-index here — a second positioning
   context would fight Quasar's header offset accounting).
*/
.app-header {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0;
  padding: 0 1.25rem;
  min-height: 3.75rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  box-shadow: var(--shadow-sm);
}

/* ── Brand logo ───────────────────────────────────────────────────────────── */

.app-header__brand {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
  color: inherit;
  /* Clear-space token from DESIGN_SYSTEM.md §1 is applied inside BrandLogo */
}

/* ── Inline panel (desktop/tablet) ───────────────────────────────────────── */

.app-header__panel {
  display: flex;
  flex-direction: row;
  align-items: center;
  min-width: 0;
}

/* ── Desktop nav ──────────────────────────────────────────────────────────── */

.app-header__nav {
  display: flex;
  align-items: stretch;
  flex: 1 1 auto;
  min-width: 0;
}

.app-header__nav-list {
  display: flex;
  align-items: center;
  gap: 0;
  list-style: none;
  margin: 0;
  /* Tight padding returns width to the logotype brand. */
  padding: 0 0.25rem;
}

.app-header__nav-link {
  display: inline-flex;
  align-items: center;
  padding: 0 0.625rem; /* comfortable value; compressed at 1280–1439 px below */
  height: 3.75rem;
  font-size: var(--font-size-body);
  font-weight: 500;
  color: var(--color-text);
  text-decoration: none;
  /* Brand stroke: same thickness as the logotype's "B" stem (tokens.css). */
  border-bottom: var(--nav-active-stroke) solid transparent;
  transition:
    color var(--motion-duration),
    border-color var(--motion-duration);
  white-space: nowrap;
}

.app-header__nav-link:hover {
  color: var(--color-link);
}

/* Active / current page — the brand-stroke scarlet underline (== the logotype "B" stem) inside the header height.
   T-033: the label TEXT is the link token, never the accent surface value — dark
   #FA4C3C text on the header band measured 4.24:1 (< AA for normal text); the
   underline stays scarlet-accent because a stroke is non-text UI (≥3:1, met).
   Light mode is visually identical: --color-link == --color-accent == SCARLET. */
.app-header__nav-link[aria-current="page"] {
  color: var(--color-link);
  border-bottom-color: var(--color-accent);
  font-weight: 600;
}

/* ── Controls (search + socials + language + theme) ─────────────────────── */

.app-header__controls {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding-left: 0.5rem; /* width budget for the logotype */
  flex: 0 0 auto;
}

/*
  Width budget: brand logotype + six nowrap destinations + controls + bar
  padding do not fit inline below 1280 px in the longest locale, so the
  drawer breakpoint sits at 1280 px (see AppHeader's DRAWER_BREAKPOINT).
  The drawer band only renders brand + hamburger (≈ 270 px), so the md
  logotype shows at every viewport with no size step-down.
*/

/*
  Inline compression for 1280–1439 px: the longest locale (uk) is a few px
  over budget at exactly 1280 px, so this band shaves PURE whitespace only
  (nav padding, list padding, cluster gap/padding). No text, icon, chip or
  brand metric changes; link boxes stay ≥ 24×24 CSS px (WCAG 2.5.8). The
  comfortable paddings return at ≥ 1440 px.
*/
@media (min-width: 1280px) and (max-width: 1439px) {
  .app-header__nav-list {
    padding: 0;
  }

  /*
    The search trigger (2.25rem + gap) joins the cluster at this width;
    these values absorb it while keeping nav links readable — tighter nav
    padding read as a word cloud in uk. uk clearance measures ≈ 26 px.
  */
  .app-header__nav-link {
    padding: 0 0.25rem;
  }

  .app-header__controls {
    gap: 0.125rem;
    padding-left: 0.125rem;
  }
}

/* ── Drawer content (BkDrawer / QDrawer) ─────────────────────────────────── */

/*
  QDrawer's scrolling content is the element that carries id="app-panel".
  The inner wrapper exists so the drawer surface can stack without styling
  Quasar's own scroll container. BEM only (the styling gate bans helpers).
*/
.app-header__drawer-inner {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  background: var(--color-surface-raised);
}

.app-header__drawer-list {
  margin: 0;
  padding: 1rem 0;
  list-style: none;
}

/*
  Drawer rows keep the same brand stroke as the desktop underline: the
  active marker moves to the inline-start edge because rows stack. The
  class name is shared with the desktop link so the brand-stroke E2E can
  read one contract in both bands.
*/
.app-header__nav-link--drawer {
  display: flex;
  width: 100%;
  height: auto;
  padding: 0.875rem 1.5rem;
  border-bottom: none;
  border-left: var(--nav-active-stroke) solid transparent;
  /* QItem's hover/focus helper needs a positioned row. */
  color: var(--color-text);
}

.app-header__nav-link--drawer:hover {
  color: var(--color-link);
}

.app-header__nav-link--drawer[aria-current="page"] {
  border-bottom-color: transparent;
  border-left-color: var(--color-accent);
  background: var(--color-surface);
}

.app-header__controls--drawer {
  padding: 1rem 1.5rem;
  border-top: 1px solid var(--color-border);
  flex-wrap: wrap;
  gap: 0.75rem;
}

/* ── Action strip (search on phones + hamburger) ──────────────────────── */

.app-header__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
}

/* ── Mobile hamburger ────────────────────────────────────────────────────── */

.app-header__menu-btn {
  display: none; /* hidden on desktop; shown in the drawer band below */
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  min-height: 2.75rem;
  margin-left: 0.5rem;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 0.375rem;
  background: transparent;
  color: var(--color-text);
  cursor: pointer;
  font-size: 1.25rem;
  transition: background-color var(--motion-duration);
}

.app-header__menu-btn:hover {
  background: var(--color-surface-raised);
}

/* QBtn paints its own inner content box; keep the glyph centred and
   prevent Quasar's default padding from widening the 44 px target. */
.app-header__menu-btn :deep(.q-btn__content) {
  flex-wrap: nowrap;
}

/* ── Drawer band (< 1280 px) ─────────────────────────────────────────────── */

@media (max-width: 1279px) {
  /*
    Drawer-band bar: logo | 1fr gap | hamburger — ≈ 273 px total, inside the
    320 px minimum viewport, so the header-overflow E2E assertion
    (scrollWidth ≤ clientWidth) holds.
  */
  .app-header {
    grid-template-columns: auto 1fr auto;
  }

  /* Show hamburger across the drawer band */
  .app-header__menu-btn {
    display: inline-flex;
  }
}
</style>
