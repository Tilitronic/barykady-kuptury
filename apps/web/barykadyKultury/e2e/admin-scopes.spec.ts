import { expect, type Page } from "@playwright/test";

import { mockSupabaseAuth, PROJECT_EDITOR_AUTH_USER } from "./support/mocks";
import { test } from "./support/network-guard";
import { createProjectStore, mockProjectApi } from "./support/project-store";

/**
 * T-046 — capability-scoped admin journeys (D-42).
 *
 * The browser half of the proof: a scoped editor sees only affordances for the
 * capabilities in `app_metadata.scopes`, and an out-of-scope URL is routed to
 * an explicit scope-denial page. The database half (allow-in-scope /
 * deny-out-of-scope writes and RPC re-checks) is proven by
 * `supabase/tests/scoped_admin_matrix_test.sql`.
 *
 * Determinism (docs/TESTING.md §2): Auth and PostgREST are mocked.
 */

async function signInViaForm(
  page: Page,
  email: string,
  password = "e2e-password"
): Promise<void> {
  await page.goto("/en/admin/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test.describe("capability-scoped admin (D-42)", () => {
  test("a project editor sees projects but no import affordance", async ({
    page
  }) => {
    await mockSupabaseAuth(page, { user: PROJECT_EDITOR_AUTH_USER });
    await mockProjectApi(page, createProjectStore());

    await signInViaForm(page, "projects@demo.local");
    await expect(page).toHaveURL(/\/en\/admin$/);

    await expect(page.getByTestId("admin-nav-projects")).toBeVisible();
    await expect(page.getByTestId("admin-nav-import")).toHaveCount(0);
    await expect(page.getByTestId("dashboard-import-link")).toHaveCount(0);

    // In-scope project area is reachable.
    await page.getByTestId("admin-nav-projects").click();
    await expect(page).toHaveURL(/\/en\/admin\/projects$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" })
    ).toBeVisible();

    // Out-of-scope import is denied.
    await page.goto("/en/admin/import");
    await expect(page).toHaveURL(
      /\/en\/admin\/access-denied\?missing=importer/
    );
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Not available for your role"
      })
    ).toBeVisible();
  });
});
