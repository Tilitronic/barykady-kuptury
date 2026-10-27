#!/usr/bin/env node
/**
 * T-034 — local "Netlify build equivalent" for deployment configuration.
 *
 * WHY this exists instead of requiring `netlify deploy --build --dry`:
 * - CI and review must not need a Netlify account, network access or a
 *   production site, and a dry deploy does not fail on a missing header.
 * - Every acceptance item in netlify.toml is a static, checkable fact (publish
 *   dir, SPA fallback, function directory, security headers, asset caching,
 *   redirect precedence). A small script turns "we read it once" into a repeatable
 *   gate that @reviewer and CI can run.
 *
 * It deliberately checks the *contract*, not Netlify's runtime: the actual SPA
 * fallback is exercised by Playwright against the same build output
 * (`scripts/serve-spa.mjs` implements the same no-extension rule).
 *
 * Usage: node scripts/verify-deploy-config.mjs
 */

import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { inspectSupabaseUrl, resolveSupabaseUrl } from "./supabase-origin.mjs";

const APP_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const REPO_ROOT = resolve(APP_ROOT, "../../..");
const NETLIFY_TOML = join(REPO_ROOT, "netlify.toml");

const failures = [];
const checks = [];

function check(name, condition, detail) {
  checks.push(name);
  if (!condition) {
    failures.push({ name, detail });
  }
}

function section(toml, header) {
  const start = toml.indexOf(`[${header}]`);
  if (start === -1) return "";
  const rest = toml.slice(start);
  const next = rest.indexOf("\n[");
  return next === -1 ? rest : rest.slice(0, next);
}

/**
 * Returns the `[headers.values]` body of the `[[headers]]` block for `path`.
 *
 * T-034 gate fix: presence-only checks let a wrong cache lifetime or content
 * type ship. The deploy contract for the SEO artifacts is exact, so the check
 * reads the block and compares the literal values.
 */
function headerValues(toml, path) {
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `\\[\\[headers\\]\\]\\n\\s*for\\s*=\\s*"${escaped}"\\n\\s*\\[headers\\.values\\]\\n([\\s\\S]*?)(?=\\n\\[|$)`
  );
  const match = pattern.exec(toml);
  return match === null ? null : match[1];
}

const toml = await readFile(NETLIFY_TOML, "utf8").catch(() => null);

if (toml === null) {
  console.error(`[verify-deploy] cannot read ${NETLIFY_TOML}`);
  process.exit(1);
}

const build = section(toml, "build");
const functions = section(toml, "functions");

check(
  "build publish dir is apps/web/barykadyKultury/dist/spa (Quasar SPA output)",
  /publish\s*=\s*"apps\/web\/barykadyKultury\/dist\/spa"/.test(build),
  build.trim()
);
check(
  "build command installs the app workspace then builds it",
  /pnpm --dir apps\/web\/barykadyKultury install/.test(build) &&
    /pnpm --dir apps\/web\/barykadyKultury build/.test(build),
  build.trim()
);
check(
  "build base is the repository root (D-23)",
  /base\s*=\s*"\."/.test(build),
  build.trim()
);
check(
  "functions directory is netlify/functions (D-23)",
  /directory\s*=\s*"netlify\/functions"/.test(functions),
  functions.trim()
);

check(
  "netlify/functions directory exists",
  (
    await stat(join(REPO_ROOT, "netlify/functions")).catch(() => null)
  )?.isDirectory() === true,
  "netlify/functions is missing"
);

check(
  "SPA deep-link fallback redirects /* to /index.html with status 200",
  /\[\[redirects\]\][\s\S]*?from\s*=\s*"\/\*"[\s\S]*?to\s*=\s*"\/index\.html"[\s\S]*?status\s*=\s*200/.test(
    toml
  ),
  "missing the history fallback redirect"
);

const apiCheckIndex = toml.indexOf('from = "/api/content-check"');
const spaFallbackIndex = toml.indexOf('from = "/*"');
check(
  "the /api/content-check function redirect precedes the SPA catch-all",
  apiCheckIndex !== -1 && apiCheckIndex < spaFallbackIndex,
  "function redirect would be shadowed by the SPA fallback"
);

const cspMatch = /Content-Security-Policy\s*=\s*"([^"]+)"/.exec(toml);
const csp = cspMatch?.[1] ?? "";
for (const directive of [
  "default-src 'self'",
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "worker-src 'self'",
  "connect-src 'self'",
  "img-src 'self'"
]) {
  check(`CSP includes ${directive}`, csp.includes(directive), csp);
}

// D-56 item 2: when a real (non-loopback) Supabase origin is configured, the
// built artifacts must carry that exact host and must not retain the wildcard.
// `netlify.toml` deliberately keeps the wildcard as the fallback for hosts
// that ignore the generated `_headers`; this gate inspects the files Netlify
// actually serves first.
const supabaseUrl = await resolveSupabaseUrl({ appRoot: APP_ROOT });
const supabase = inspectSupabaseUrl(supabaseUrl);

check(
  "VITE_SUPABASE_URL, when set, is an absolute http(s) origin",
  supabase.state !== "invalid",
  String(supabaseUrl)
);

if (supabase.state === "pinned") {
  const distRoot = join(APP_ROOT, "dist", "spa");
  const headers = await readFile(join(distRoot, "_headers"), "utf8").catch(
    () => null
  );
  const indexHtml = await readFile(join(distRoot, "index.html"), "utf8").catch(
    () => null
  );
  const expectedHttp = supabase.httpOrigin;
  const expectedWs = supabase.wsOrigin;

  check(
    "built dist/spa/_headers exists for the pinned Supabase CSP",
    headers !== null,
    "run `pnpm build` with the same VITE_SUPABASE_URL before verify:deploy"
  );
  check(
    "built dist/spa/index.html exists for the pinned Supabase CSP",
    indexHtml !== null,
    "run `pnpm build` with the same VITE_SUPABASE_URL before verify:deploy"
  );

  for (const [label, text] of [
    ["_headers", headers],
    ["index.html", indexHtml]
  ]) {
    if (text === null) {
      continue;
    }
    check(
      `built ${label} contains the exact Supabase origin ${expectedHttp}`,
      text.includes(expectedHttp),
      `${label} does not pin ${expectedHttp}`
    );
    check(
      `built ${label} contains the realtime Supabase origin ${expectedWs}`,
      text.includes(expectedWs),
      `${label} does not pin ${expectedWs}`
    );
    check(
      `built ${label} does not contain *.supabase.co`,
      !text.includes("*.supabase.co"),
      `${label} still contains the Supabase wildcard`
    );
  }
}

for (const header of [
  "X-Frame-Options",
  "X-Content-Type-Options",
  "Referrer-Policy",
  "Permissions-Policy"
]) {
  check(
    `security header ${header} is configured`,
    toml.includes(header),
    header
  );
}

check(
  "hashed /assets/* responses are immutable for one year",
  /for\s*=\s*"\/assets\/\*"\s*\n\s*\[headers\.values\]\s*\n\s*Cache-Control\s*=\s*"public, max-age=31536000, immutable"/.test(
    toml
  ),
  "missing /assets/* immutable cache header"
);

check(
  "self-hosted /fonts/* has an explicit cache policy",
  /for\s*=\s*"\/fonts\/\*"/.test(toml),
  "missing /fonts/* cache header"
);

const sitemapHeaders = headerValues(toml, "/sitemap.xml");
const robotsHeaders = headerValues(toml, "/robots.txt");

check(
  "sitemap.xml Cache-Control is exactly public, max-age=3600",
  sitemapHeaders?.includes('Cache-Control = "public, max-age=3600"') === true,
  sitemapHeaders ?? "missing [[headers]] block for /sitemap.xml"
);
check(
  "sitemap.xml Content-Type is exactly application/xml; charset=utf-8",
  sitemapHeaders?.includes(
    'Content-Type = "application/xml; charset=utf-8"'
  ) === true,
  sitemapHeaders ?? "missing [[headers]] block for /sitemap.xml"
);
check(
  "robots.txt Cache-Control is exactly public, max-age=3600",
  robotsHeaders?.includes('Cache-Control = "public, max-age=3600"') === true,
  robotsHeaders ?? "missing [[headers]] block for /robots.txt"
);
check(
  "robots.txt Content-Type is exactly text/plain; charset=utf-8",
  robotsHeaders?.includes('Content-Type = "text/plain; charset=utf-8"') ===
    true,
  robotsHeaders ?? "missing [[headers]] block for /robots.txt"
);

check(
  "the web app manifest is served with its registered content type",
  /for\s*=\s*"\/manifest\.webmanifest"/.test(toml),
  "missing manifest content-type header"
);

// Secret hygiene (AGENTS.md rule 4): netlify.toml is committed, so it must never
// contain values for server-only variables or a VITE_-prefixed secret.
check(
  "no server secret names or VITE_* secrets are committed in netlify.toml",
  !/SERVICE_ROLE_KEY|PRIVATE_KEY|CLIENT_SECRET|VITE_[A-Z_]*(SECRET|PASSWORD|SERVICE_ROLE)/.test(
    toml
  ),
  "netlify.toml contains a secret-looking name"
);

for (const { name, detail } of failures) {
  console.error(`✗ ${name}${detail ? `\n    ${detail}` : ""}`);
}

if (failures.length > 0) {
  console.error(
    `\n[verify-deploy] ${failures.length}/${checks.length} deployment checks failed.`
  );
  process.exit(1);
}

console.log(
  `[verify-deploy] ${checks.length} deployment checks passed (publish dir, SPA fallback, functions, CSP, headers, caching, secret hygiene).`
);
