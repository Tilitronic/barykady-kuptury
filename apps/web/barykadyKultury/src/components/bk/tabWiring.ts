import type { InjectionKey } from "vue";

/**
 * Shared wiring for the BkTabs seam.
 *
 * WHY this module exists: Quasar does not connect a QTab to its QTabPanel.
 * QTab renders `role="tab"` and `aria-selected`, but no `aria-controls`; the
 * panels render `role="tabpanel"` with no id. A screen-reader user therefore
 * hears a tablist whose panels are unrelated to the tabs. The wrappers supply
 * the missing link once, here, so the tab and panel wrappers cannot drift.
 */

/** The value type Quasar accepts for a tab/panel name. */
export type TabName = string | number;

/**
 * The default id of the panel that belongs to `name`.
 *
 * WHY derive the id from the tab name: the caller already owns the name (it is
 * also the QTabs model value), so deriving the panel id means one value wires
 * both sides. Ids stay stable across renders and do not depend on mount order.
 *
 * Constraint: if two tab sets on the same page reuse a name, their default
 * panel ids collide. Pass explicit `id` on BkTabPanel and `aria-controls` on
 * BkTab in that case; both wrappers let caller-owned values win.
 */
export function tabPanelId(name: TabName): string {
  return `bk-tab-panel-${String(name)}`;
}

/**
 * Registry that lets BkTabs translate the focused tab element back to its
 * model name. Qtabs moves focus with the arrow keys but does not update its
 * model (Quasar leaves activation to Enter/Space), while the WAI-ARIA tabs
 * pattern this seam promises selects the newly focused tab. BkTab registers
 * its root element so BkTabs can emit the matching name without serialising
 * names into data attributes (numbers stay numbers).
 */
export interface TabRegistry {
  register(name: TabName, element: HTMLElement): void;
  unregister(element: HTMLElement): void;
  nameFor(element: Element): TabName | undefined;
}

export const tabRegistryKey: InjectionKey<TabRegistry> =
  Symbol("bk-tab-registry");
