<template>
  <!--
    Admin sign-in. Invited administrators only.

    Deliberate omissions, recorded per the ticket:
      * NO registration link — accounts are provisioned through trusted
        Supabase administration (docs/PRODUCT_REQUIREMENTS.md §6); a
        self-service entry point would be a privilege-escalation surface.
      * NO "forgot password" flow in V1 — password reset requires an
        email-provider decision that does not exist yet
        (docs/architecture.md §7/§9); adding the link before the provider
        exists would ship a control that cannot work.
    Both are documented in docs/tickets/T-026-admin-auth.md ("Out").

    Accessibility contract (DESIGN_SYSTEM.md §6): persistent labels via
    label[for], errors programmatically associated through
    aria-describedby + aria-invalid, submission state on the button
    (disabled + aria-busy + text change, never color alone), and a polite
    live region that announces success and failure.
  -->
  <div class="admin-signin">
    <h1 class="admin-signin__heading">{{ t("admin.signIn.heading") }}</h1>
    <p class="admin-signin__intro">{{ t("admin.signIn.intro") }}</p>

    <BkForm class="admin-signin__form" novalidate @submit.prevent="onSubmit">
      <BkInput
        v-model.trim="email"
        for="admin-email"
        :label="t('admin.signIn.emailLabel')"
        type="email"
        name="email"
        autocomplete="email"
        autocapitalize="none"
        spellcheck="false"
        :disable="pending"
        :error="fieldErrors.email !== null"
        :error-message="fieldErrors.email ?? undefined"
        @update:model-value="fieldErrors.email = null"
      />

      <BkInput
        v-model="password"
        for="admin-password"
        :label="t('admin.signIn.passwordLabel')"
        type="password"
        name="password"
        autocomplete="current-password"
        :disable="pending"
        :error="fieldErrors.password !== null"
        :error-message="fieldErrors.password ?? undefined"
        @update:model-value="fieldErrors.password = null"
      />

      <BkButton
        type="submit"
        class="admin-signin__submit focus-ring"
        :label="
          pending ? t('admin.signIn.submitting') : t('admin.signIn.submit')
        "
        :loading="pending"
        :disable="pending"
        :aria-busy="pending ? 'true' : undefined"
      />

      <!--
        Single polite live region for the form-level outcome. It persists in
        the DOM (empty when idle) so the first announcement is reliable, and
        its text — not its color — carries the meaning (WCAG 4.1.3, 1.4.1).
      -->
      <p
        id="admin-signin-status"
        class="admin-signin__status"
        :class="{
          'admin-signin__status--error': messageKind === 'error',
          'admin-signin__status--success': messageKind === 'success'
        }"
        role="status"
        aria-live="polite"
      >
        {{ formMessage }}
      </p>
    </BkForm>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";

import { BkButton, BkForm, BkInput } from "@/components/bk";
import {
  ADMIN_DASHBOARD_NAME,
  adminRouteTarget,
  REDIRECT_QUERY_KEY
} from "@/features/auth/adminGuard";
import { useAuth, type SignInFailureReason } from "@/features/auth/authStore";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_ROUTE_PATTERN,
  type Locale
} from "@/features/i18n/locales";

/**
 * Email + password sign-in against the auth store seam.
 *
 * Validation is deliberately minimal (required + shape): the authoritative
 * answer comes from Supabase Auth, and the error mapping keeps provider
 * strings out of the UI (only stable, translated reasons exist).
 */
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { signIn } = useAuth();

const email = ref("");
const password = ref("");
const pending = ref(false);
const formMessage = ref("");
const messageKind = ref<"error" | "success" | null>(null);

const fieldErrors = reactive<{ email: string | null; password: string | null }>(
  {
    email: null,
    password: null
  }
);

const currentLocale = computed<Locale>(() => {
  const { locale } = route.params as { locale?: unknown };
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
});

/**
 * Practical shape check only — no RFC pedantry. An address that fails this
 * is certainly wrong; one that passes still faces the real gatekeeper
 * (Supabase Auth) one request later.
 */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmail(value: string): string | null {
  if (!value) {
    return t("admin.signIn.errors.emailRequired");
  }
  return EMAIL_SHAPE.test(value) ? null : t("admin.signIn.errors.emailInvalid");
}

/** Catalogue key for each stable store reason (never a raw provider message). */
function failureMessage(reason: SignInFailureReason): string {
  const keys: Record<SignInFailureReason, string> = {
    "invalid-credentials": "admin.signIn.errors.invalidCredentials",
    unavailable: "admin.signIn.errors.unavailable",
    unexpected: "admin.signIn.errors.unexpected"
  };
  return t(keys[reason]);
}

/**
 * Only admin-shell paths under a supported locale prefix are valid post-sign-in
 * targets. External, protocol-relative, and non-admin internal paths are all
 * dropped because the redirect query is attacker-influenceable via the URL
 * bar; a newly authenticated admin must never land on attacker-chosen content.
 */
const ADMIN_REDIRECT_PATTERN = new RegExp(
  `^/(?:${LOCALE_ROUTE_PATTERN})/admin(?=[/?#]|$)`
);

function isAdminRedirectTarget(value: string): boolean {
  return ADMIN_REDIRECT_PATTERN.test(value);
}

async function goToDestination(): Promise<void> {
  const requested = route.query[REDIRECT_QUERY_KEY];
  if (typeof requested === "string" && isAdminRedirectTarget(requested)) {
    await router.push(requested);
  } else {
    await router.push(
      adminRouteTarget(ADMIN_DASHBOARD_NAME, currentLocale.value)
    );
  }
  // Focus the destination's main landmark (same WCAG 2.4.1 pattern as the
  // layout's skip link). Without this the caret drops to <body> after the
  // page swap: keyboard users restart from the top and the polite success
  // announcement can be cut off by the navigation's own DOM churn.
  await nextTick();
  document.getElementById("admin-main")?.focus();
}

/**
 * Focus the native control by its stable `for` id.
 *
 * WHY not a component ref: QInput/BkInput own the native input and the wrapper
 * exposes no focus method. The `for` id is already the label association and
 * therefore the one identifier that must stay stable.
 */
function focusField(id: "admin-email" | "admin-password"): void {
  document.getElementById(id)?.focus();
}

async function onSubmit(): Promise<void> {
  formMessage.value = "";
  messageKind.value = null;

  fieldErrors.email = validateEmail(email.value);
  fieldErrors.password = password.value
    ? null
    : t("admin.signIn.errors.passwordRequired");

  if (fieldErrors.email || fieldErrors.password) {
    // Move the keyboard to the first problem instead of leaving the user to
    // rediscover it by tabbing from the button (DESIGN_SYSTEM.md §6).
    focusField(fieldErrors.email ? "admin-email" : "admin-password");
    return;
  }

  pending.value = true;
  const signInResult = await signIn(email.value, password.value);
  pending.value = false;

  if (signInResult.ok) {
    messageKind.value = "success";
    formMessage.value = t("admin.signIn.success");
    await goToDestination();
    return;
  }

  messageKind.value = "error";
  formMessage.value = failureMessage(signInResult.reason);
  // Secrets do not linger after a failed attempt on a shared machine.
  password.value = "";
  focusField("admin-password");
}
</script>

<style scoped>
.admin-signin {
  max-width: 28rem;
}

.admin-signin__heading {
  margin: 0 0 0.5rem;
  /*
   * Section-heading token (DESIGN_SYSTEM.md §2 printed anchor 34 px, Bold):
   * the admin surface is operational density, so its page titles sit one
   * rung below the public display h1 — deliberate, and now token-driven
   * rather than a hand-rolled clamp.
   */
  font-size: var(--font-size-h2);
  font-weight: 700;
}

.admin-signin__intro {
  margin: 0 0 2rem;
  max-width: 42ch;
  color: var(--color-text-muted);
}

.admin-signin__form {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

/*
 * The submit is a BkButton now, so the brand surface (scarlet, AA contrast,
 * no caps) comes from the seam instead of local rules. Only placement stays
 * here; Quasar keeps the control's target size.
 */
.admin-signin__submit {
  align-self: flex-start;
}

.admin-signin__status {
  margin: 0;
  min-height: 1.25em;
  font-weight: 600;
  font-size: 0.9375rem;
}

.admin-signin__status--error {
  color: var(--color-danger);
}

.admin-signin__status--success {
  color: var(--color-success);
}
</style>
