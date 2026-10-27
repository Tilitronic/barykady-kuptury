import { nextTick, onBeforeUnmount, watch, type Ref } from "vue";

/**
 * Elements that can receive keyboard focus inside a trap container.
 *
 * WHY this is a selector string rather than a cached NodeList: the focusable
 * set must be recomputed on every Tab. Drawer controls can appear or disappear
 * (a language disclosure, a conditional search trigger), and a stale list
 * would either skip a real control or wrap to a node that is no longer in the
 * document.
 */
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])"
].join(", ");

/**
 * True when the element and every ancestor are rendered.
 *
 * WHY the walk: `getComputedStyle(element).display` reports the element's own
 * display, not an ancestor's. A collapsed disclosure (v-show) hides its
 * wrapper while the buttons still report `display: block`, so checking only
 * the element would put invisible language options into the focusable set and
 * break the wrap boundary.
 */
function isRendered(element: HTMLElement): boolean {
  let current: HTMLElement | null = element;

  while (current !== null) {
    if (
      current.hasAttribute("hidden") ||
      current.hasAttribute("inert") ||
      current.getAttribute("aria-hidden") === "true"
    ) {
      return false;
    }

    const style = window.getComputedStyle(current);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }

    current = current.parentElement;
  }

  return true;
}

/**
 * Returns the currently focusable elements inside `container`, in DOM order.
 *
 * Exported for the focused composable test: the dynamic-set contract is easier
 * to prove directly than through a simulated Tab walk.
 */
export function focusableElementsIn(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter(isRendered);
}

/**
 * True when focus sits inside a different modal surface (for example the site
 * search QDialog, which is teleported to <body> while the drawer stays open).
 * Such a dialog owns its own focus contract; pulling Tab back into the drawer
 * would break it.
 */
function isWithinExternalModal(
  element: Element | null,
  container: HTMLElement
): boolean {
  if (element === null) return false;

  const modal = element.closest('[aria-modal="true"]');
  return modal !== null && !container.contains(modal);
}

/**
 * Traps keyboard focus inside `container` while `active` is true.
 *
 * WHY this exists: QDrawer documents that it does not trap focus. That is
 * acceptable for a permanent in-flow drawer, but this application renders the
 * drawer as a modal navigation surface with a backdrop below 1280 px. Without
 * a trap, Tab from the last drawer control moves into page content that the
 * backdrop covers — invisible focus (WCAG 2.4.7) and a broken focus order
 * (2.4.3). The trap is only installed for the drawer's overlay/mobile mode;
 * the desktop inline navigation never mounts the drawer and is untouched.
 *
 * Behaviour:
 *   - opening the trap focuses the first focusable control (or the container
 *     itself when there is none), so assistive technology enters the surface;
 *   - Tab on the last control wraps to the first; Shift+Tab on the first wraps
 *     to the last; focus outside the container is pulled back to the matching
 *     edge;
 *   - an external `aria-modal` dialog (site search) is left alone;
 *   - closing removes the listener; the drawer owner restores focus to its
 *     trigger (AppHeader.closeMenu) rather than this composable guessing it.
 */
export function useFocusTrap(
  container: Readonly<Ref<HTMLElement | null>>,
  active: Readonly<Ref<boolean>>
): void {
  let isListening = false;

  function handleDocumentKeydown(event: KeyboardEvent): void {
    if (event.key !== "Tab") return;

    const root = container.value;
    if (root === null) return;

    const current = document.activeElement;
    if (isWithinExternalModal(current, root)) return;

    const focusable = focusableElementsIn(root);
    if (focusable.length === 0) {
      event.preventDefault();
      root.focus();
      return;
    }

    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    const focusIsInside = current instanceof Node && root.contains(current);

    if (event.shiftKey) {
      if (!focusIsInside || current === first) {
        event.preventDefault();
        last.focus();
      }
      return;
    }

    if (!focusIsInside || current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function startListening(): void {
    if (isListening || typeof document === "undefined") return;
    document.addEventListener("keydown", handleDocumentKeydown);
    isListening = true;
  }

  function stopListening(): void {
    if (!isListening || typeof document === "undefined") return;
    document.removeEventListener("keydown", handleDocumentKeydown);
    isListening = false;
  }

  function focusFirstElement(): void {
    const root = container.value;
    if (root === null) return;
    if (isWithinExternalModal(document.activeElement, root)) return;

    const [first] = focusableElementsIn(root);
    (first ?? root).focus();
  }

  watch(
    active,
    isActive => {
      if (!isActive) {
        stopListening();
        return;
      }

      startListening();
      // The drawer content is rendered before it opens; nextTick keeps the
      // focus move after Quasar clears its closed-state visibility.
      void nextTick(focusFirstElement);
    },
    { immediate: true }
  );

  onBeforeUnmount(stopListening);
}
