import type { ServerSupabaseConfig } from "./serverSupabase";

/**
 * D-41/T-042 review fix — server-only environment boundary.
 *
 * Netlify functions run on the server. Reading `VITE_*` names here would make a
 * browser-inlined variable look like a server secret and previously let a
 * function silently fall back to a publishable URL. Functions therefore call
 * this helper and fail closed unless the server names are present.
 */
export interface ServerEnv {
  readonly SUPABASE_URL?: string | undefined;
  /**
   * Preferred. Supabase's per-purpose secret key (`sb_secret_*`). The vendor
   * retires the project-wide `anon`/`service_role` JWT keys at the end of 2026
   * (D-56 item 4), and per-purpose keys let one function's credential be
   * revoked without disabling every privileged function at once.
   */
  readonly SUPABASE_SECRET_KEY?: string | undefined;
  /**
   * @deprecated Legacy project-wide `service_role` JWT. Kept as a fallback so
   * a hosted project can migrate its Netlify variables without a deploy gap.
   * Remove once every environment sets `SUPABASE_SECRET_KEY`.
   */
  readonly SUPABASE_SERVICE_ROLE_KEY?: string | undefined;
}

function nonEmpty(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

export function readServerSupabaseConfig(
  env: ServerEnv
): ServerSupabaseConfig | null {
  const url = nonEmpty(env.SUPABASE_URL);
  // New name wins; the legacy name is only a migration fallback. Both are
  // trimmed, so a variable present-but-blank is treated as absent rather than
  // sent to Supabase as an empty bearer token.
  const secretKey =
    nonEmpty(env.SUPABASE_SECRET_KEY) ??
    nonEmpty(env.SUPABASE_SERVICE_ROLE_KEY);
  if (url === null || secretKey === null) return null;
  return { url, serviceKey: secretKey };
}
