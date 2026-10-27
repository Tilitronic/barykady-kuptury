import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, User } from "@supabase/supabase-js";

import {
  configureAuth,
  whenAuthReady,
  type AuthApi
} from "@/features/auth/authStore";
import { mountWithPlugins } from "@/test-utils/mount";

import AdminDeniedPage from "../AdminDeniedPage.vue";

/**
 * T-026 terminal denial state, migrated to the bk/ seam in T-049 Phase 2.
 *
 * The page keeps two real exits: switch account (a RouterLink) and sign out
 * (a quiet BkButton). The sign-out assertions cover the contract the native
 * control had — visible text as accessible name, non-submit type, busy
 * disabling — plus the activation-focus workaround required by QBtn.
 */

const viewer = {
  id: "44444444-4444-4444-8444-444444444444",
  email: "viewer@demo.local",
  app_metadata: { role: "viewer" }
} as unknown as User;

function fakeAuth(signOut: AuthApi["signOut"]): AuthApi {
  return {
    getSession: async () => ({
      data: { session: { user: viewer } as unknown as Session },
      error: null
    }),
    signInWithPassword: async () => ({
      data: { session: null, user: null },
      error: null
    }),
    signOut,
    onAuthStateChange: () => ({
      data: { subscription: { unsubscribe: () => undefined } }
    })
  };
}

const routes = [
  {
    path: "/:locale(en|pl|uk)/admin/access-denied",
    name: "admin-denied",
    component: AdminDeniedPage
  },
  {
    path: "/:locale(en|pl|uk)/admin/sign-in",
    name: "admin-sign-in",
    component: { template: "<div />" }
  },
  {
    path: "/:locale(en|pl|uk)",
    name: "home",
    component: { template: "<div />" }
  }
];

async function mountDenied() {
  return mountWithPlugins(AdminDeniedPage, {
    routes,
    initialRoute: "/en/admin/access-denied"
  });
}

beforeEach(() => {
  configureAuth(fakeAuth(async () => ({ error: null })));
});

describe("AdminDeniedPage", () => {
  it("explains the denial and keeps both exits", async () => {
    await whenAuthReady();
    const wrapper = await mountDenied();

    expect(wrapper.get("h1").text()).toBe("Not authorized");
    expect(wrapper.get("a.admin-denied__switch").attributes("href")).toBe(
      "/en/admin/sign-in"
    );
    const signOut = wrapper.get<HTMLButtonElement>("button");
    expect(signOut.text()).toBe("Sign out");
    expect(signOut.attributes("type")).toBe("button");
    expect(signOut.classes()).toContain("q-btn--outline");
    expect(signOut.classes()).toContain("admin-denied__sign-out");
    expect(signOut.classes()).toContain("focus-ring");
    expect(signOut.attributes("aria-busy")).toBe("false");
    expect(signOut.attributes("disabled")).toBeUndefined();
  });

  it("signs out, returns to the public home and keeps activation focus on the control", async () => {
    const signOutSpy = vi.fn(async () => ({ error: null }));
    configureAuth(fakeAuth(signOutSpy));
    await whenAuthReady();

    const wrapper = await mountDenied();
    const signOut = wrapper.get<HTMLElement>("button.admin-denied__sign-out");
    const focusSpy = vi.spyOn(signOut.element, "focus");

    await signOut.trigger("click");

    // QBtn does not focus itself on pointer activation (unlike the native
    // button it replaced); the handler restores that behaviour explicitly.
    expect(focusSpy).toHaveBeenCalled();
    expect(signOutSpy).toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(wrapper.vm.$router.currentRoute.value.path).toBe("/en");
    });
  });
});
