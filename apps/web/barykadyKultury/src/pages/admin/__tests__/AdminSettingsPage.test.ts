import type { Session, User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import {
  configureAuth,
  whenAuthReady,
  type AuthApi
} from "@/features/auth/authStore";
import { mountWithPlugins } from "@/test-utils/mount";

import AdminSettingsPage from "../AdminSettingsPage.vue";

/**
 * T-048 — tab visibility and direct-URL denial.
 *
 * The DB is the authorization boundary (pgTAP); this is the UX contract:
 * hiding denied tabs and explaining a denied direct URL instead of mounting
 * the editor.
 */

const ROOT = {
  id: "44444444-4444-4444-8444-444444444444",
  email: "root@demo.local",
  app_metadata: { role: "admin" }
} as unknown as User;

const DOCUMENTS_EDITOR = {
  id: "55555555-5555-4555-8555-555555555555",
  email: "documents@demo.local",
  app_metadata: { role: "editor", scopes: ["documents:write"] }
} as unknown as User;

function fakeAuth(user: User): AuthApi {
  return {
    getSession: async () => ({
      data: { session: { user } as unknown as Session },
      error: null
    }),
    signInWithPassword: async () => ({
      data: { session: null, user: null },
      error: null
    }),
    signOut: async () => ({ error: null }),
    onAuthStateChange: () => ({
      data: { subscription: { unsubscribe: () => undefined } }
    })
  };
}

async function mountPage(user: User, query: string) {
  configureAuth(fakeAuth(user));
  await whenAuthReady();

  return mountWithPlugins(AdminSettingsPage, {
    initialRoute: `/en/admin/settings${query}`
  });
}

describe("AdminSettingsPage tab rights", () => {
  it("shows every tab to a root administrator", async () => {
    const wrapper = await mountPage(ROOT, "?tab=general");

    for (const id of [
      "general",
      "contacts",
      "team",
      "documents",
      "projects",
      "events"
    ]) {
      expect(
        wrapper.find(`[data-testid="settings-tab-${id}"]`).exists(),
        id
      ).toBe(true);
    }
  });

  it("shows only the granted tab to a scoped editor", async () => {
    const wrapper = await mountPage(DOCUMENTS_EDITOR, "?tab=documents");

    expect(
      wrapper.find('[data-testid="settings-tab-documents"]').exists()
    ).toBe(true);
    for (const id of ["general", "contacts", "team", "projects", "events"]) {
      expect(
        wrapper.find(`[data-testid="settings-tab-${id}"]`).exists(),
        id
      ).toBe(false);
    }
  });

  it("denies a direct URL to an ungranted tab without mounting its editor", async () => {
    const wrapper = await mountPage(DOCUMENTS_EDITOR, "?tab=projects");

    const denied = wrapper.get('[data-testid="settings-tab-denied"]');
    expect(denied.attributes("role")).toBe("alert");
    expect(denied.text()).toContain("Projects");
    expect(
      wrapper.find('[data-testid="settings-host-projects"]').exists()
    ).toBe(false);
    expect(
      wrapper.get('[data-testid="settings-denied-suggestion"]').text()
    ).toBe("Open Documents");
  });

  it("renders the General settings form for a settings:write editor", async () => {
    const settingsEditor = {
      ...DOCUMENTS_EDITOR,
      app_metadata: { role: "editor", scopes: ["settings:write"] }
    } as unknown as User;

    const wrapper = await mountPage(settingsEditor, "?tab=general");

    expect(wrapper.find('[data-testid="settings-host-general"]').exists()).toBe(
      true
    );
    expect(wrapper.find('[data-testid="settings-form-general"]').exists()).toBe(
      true
    );
    expect(
      wrapper.find('[data-testid="settings-tab-documents"]').exists()
    ).toBe(false);
  });
});
