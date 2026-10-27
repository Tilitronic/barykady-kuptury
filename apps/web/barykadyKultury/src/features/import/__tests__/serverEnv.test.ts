import { describe, expect, it } from "vitest";

import { readServerSupabaseConfig } from "../serverEnv";

/**
 * D-41/T-042 review fix — Netlify functions must read server-only env names.
 *
 * `VITE_*` variables are inlined into the browser bundle by Vite. Falling back
 * to them in a function blurs the secret boundary and can silently "work" with
 * a publishable key. The helper therefore fails closed unless the server URL
 * and a server-side key are both present under their server names.
 *
 * D-56 item 4 — the key name is migrating from the legacy project-wide
 * `SUPABASE_SERVICE_ROLE_KEY` to the per-purpose `SUPABASE_SECRET_KEY`. The new
 * name must win when both are configured, and the legacy name must keep working
 * until every environment has migrated.
 */
describe("readServerSupabaseConfig", () => {
  it("prefers SUPABASE_SECRET_KEY when only the new name is set", () => {
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "http://127.0.0.1:54321",
        SUPABASE_SECRET_KEY: "sb_secret_new"
      })
    ).toEqual({ url: "http://127.0.0.1:54321", serviceKey: "sb_secret_new" });
  });

  it("falls back to the deprecated SUPABASE_SERVICE_ROLE_KEY", () => {
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "http://127.0.0.1:54321",
        SUPABASE_SERVICE_ROLE_KEY: "legacy-service-key"
      })
    ).toEqual({
      url: "http://127.0.0.1:54321",
      serviceKey: "legacy-service-key"
    });
  });

  it("uses the new key when both names are set (new wins)", () => {
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "http://127.0.0.1:54321",
        SUPABASE_SECRET_KEY: "sb_secret_new",
        SUPABASE_SERVICE_ROLE_KEY: "legacy-service-key"
      })
    ).toEqual({ url: "http://127.0.0.1:54321", serviceKey: "sb_secret_new" });
  });

  it("fails closed when neither key name is set", () => {
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "http://127.0.0.1:54321"
      })
    ).toBeNull();
  });

  it("treats whitespace-only keys as absent", () => {
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "http://127.0.0.1:54321",
        SUPABASE_SECRET_KEY: "   ",
        SUPABASE_SERVICE_ROLE_KEY: "\t\n"
      })
    ).toBeNull();
  });

  it("falls back to the legacy key when the new one is blank", () => {
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "http://127.0.0.1:54321",
        SUPABASE_SECRET_KEY: "  ",
        SUPABASE_SERVICE_ROLE_KEY: "legacy-service-key"
      })
    ).toEqual({
      url: "http://127.0.0.1:54321",
      serviceKey: "legacy-service-key"
    });
  });

  it("fails closed when only browser VITE_* values are present", () => {
    expect(
      readServerSupabaseConfig({
        VITE_SUPABASE_URL: "http://127.0.0.1:54321",
        VITE_SUPABASE_PUBLISHABLE_KEY: "publishable-key"
      } as never)
    ).toBeNull();
  });

  it("fails closed on a blank key or URL", () => {
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "http://127.0.0.1:54321",
        SUPABASE_SERVICE_ROLE_KEY: "   "
      })
    ).toBeNull();
    expect(
      readServerSupabaseConfig({
        SUPABASE_URL: "",
        SUPABASE_SECRET_KEY: "sb_secret_new"
      })
    ).toBeNull();
  });
});
