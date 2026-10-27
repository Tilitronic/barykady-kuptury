import { describe, expect, it } from "vitest";

import {
  inspectSupabaseUrl,
  isLocalHostname,
  supabaseCspSources,
  supabaseOrigins
} from "../../scripts/supabase-origin.mjs";

/**
 * D-56 item 2 — the production CSP must name the hosted Supabase project
 * origin instead of `https://*.supabase.co`. These tests lock the pure
 * normalisation contract shared by the build script and `verify:deploy`.
 */
describe("supabaseOrigins — exact CSP host sources", () => {
  it("returns the exact https origin and the wss realtime form", () => {
    expect(
      supabaseOrigins("https://abcdefghijklmno.supabase.co")
    ).toStrictEqual({
      httpOrigin: "https://abcdefghijklmno.supabase.co",
      wsOrigin: "wss://abcdefghijklmno.supabase.co"
    });
  });

  it("strips a trailing slash and any path/query from the origin", () => {
    expect(
      supabaseOrigins("https://abcdefghijklmno.supabase.co//")
    ).toStrictEqual({
      httpOrigin: "https://abcdefghijklmno.supabase.co",
      wsOrigin: "wss://abcdefghijklmno.supabase.co"
    });
    expect(
      supabaseOrigins("https://abcdefghijklmno.supabase.co/rest/v1/").httpOrigin
    ).toBe("https://abcdefghijklmno.supabase.co");
  });

  it("normalises the host case (URL parsing lower-cases hostnames)", () => {
    expect(
      supabaseOrigins("HTTPS://ABCDEFGHIJKLMNO.SUPABASE.CO/").httpOrigin
    ).toBe("https://abcdefghijklmno.supabase.co");
  });

  it("derives ws:// for an http origin and wss:// for https", () => {
    expect(supabaseOrigins("http://supabase.example.org").wsOrigin).toBe(
      "ws://supabase.example.org"
    );
    expect(supabaseOrigins("https://supabase.example.org").wsOrigin).toBe(
      "wss://supabase.example.org"
    );
  });

  it("preserves a non-default port in both origins", () => {
    expect(supabaseOrigins("https://supabase.example.org:8443").wsOrigin).toBe(
      "wss://supabase.example.org:8443"
    );
  });

  it("accepts an env-like object as well as a raw string", () => {
    expect(
      supabaseOrigins({
        VITE_SUPABASE_URL: "https://abcdefghijklmno.supabase.co/"
      }).httpOrigin
    ).toBe("https://abcdefghijklmno.supabase.co");
  });

  it("never returns the Supabase wildcard for a pinned origin", () => {
    const origins = supabaseOrigins("https://abcdefghijklmno.supabase.co");
    expect(origins.httpOrigin).not.toContain("*");
    expect(origins.wsOrigin).not.toContain("*");
  });
});

describe("supabaseOrigins — missing, local and invalid values", () => {
  it.each([undefined, null, "", "   "])(
    "returns nulls for a missing value (%p)",
    value => {
      expect(supabaseOrigins(value as string | null | undefined)).toStrictEqual(
        { httpOrigin: null, wsOrigin: null }
      );
      expect(inspectSupabaseUrl(value as string | null | undefined).state).toBe(
        "missing"
      );
    }
  );

  it.each([
    "http://localhost:54321",
    "http://127.0.0.1:54321",
    "http://127.0.1.1:54321",
    "http://[::1]:54321",
    "http://app.localhost:54321",
    "http://0.0.0.0:54321"
  ])("treats %s as local, not deployable", url => {
    expect(supabaseOrigins(url)).toStrictEqual({
      httpOrigin: null,
      wsOrigin: null
    });
    expect(inspectSupabaseUrl(url).state).toBe("local");
  });

  it.each([
    "supabase.example.org",
    "/rest/v1",
    "ftp://supabase.example.org",
    "ws://supabase.example.org",
    "not a url",
    "https://*.supabase.co"
  ])("rejects values that cannot be a pinned host (%s)", url => {
    expect(supabaseOrigins(url)).toStrictEqual({
      httpOrigin: null,
      wsOrigin: null
    });
    expect(inspectSupabaseUrl(url).state).toBe("invalid");
  });

  it("does not classify a hostname that merely contains localhost as local", () => {
    expect(isLocalHostname("localhost.example.org")).toBe(false);
    expect(supabaseOrigins("https://localhost.example.org").httpOrigin).toBe(
      "https://localhost.example.org"
    );
  });
});

describe("supabaseCspSources — policy fragments", () => {
  it("pins connect-src to the http + wss origins and img-src to the http origin", () => {
    expect(
      supabaseCspSources("https://abcdefghijklmno.supabase.co/")
    ).toStrictEqual({
      pinned: true,
      state: "pinned",
      connectSrc:
        "https://abcdefghijklmno.supabase.co wss://abcdefghijklmno.supabase.co",
      imgSrc: "https://abcdefghijklmno.supabase.co"
    });
  });

  it("falls back to the old wildcard only when the origin is not deployable", () => {
    for (const value of [undefined, "http://localhost:54321", "nope", ""]) {
      expect(supabaseCspSources(value)).toStrictEqual({
        pinned: false,
        state: expect.any(String),
        connectSrc: "https://*.supabase.co",
        imgSrc: "https://*.supabase.co"
      });
    }
  });

  it("never emits the wildcard for a pinned origin", () => {
    const sources = supabaseCspSources("https://abcdefghijklmno.supabase.co");
    expect(sources.connectSrc).not.toContain("*.supabase.co");
    expect(sources.imgSrc).not.toContain("*.supabase.co");
  });
});
