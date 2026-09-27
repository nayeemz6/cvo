# Security fixes: rollout requirements

Deploy the web app, Python API, and Firestore rules together; deploying just one
side can interrupt tools. The initial coordinated rollout is complete (see below).

## Required server configuration

- Create one random server-only secret (at least 32 random bytes) named
  `cvoptimizer-web-proxy-secret` in project `cvo-2-9e72a` Secret Manager.
- Grant only the web runtime and API runtime service accounts access.
- The API runtime needs `roles/firebaseauth.viewer` for trusted Firebase Auth
  account/claim lookups. It must not rely on editable Firestore profile roles.
- App Hosting maps it to `WEB_PROXY_SECRET` in `apphosting.yaml`.
- The Cloud Run backend must map the SAME secret version to `WEB_PROXY_SECRET`
  when deploying `cvoptimizer-api` (us-central1). Never use a `NEXT_PUBLIC_` name.
- Local development must supply the same `WEB_PROXY_SECRET` to both processes.
  The proxy intentionally returns 503 without it instead of silently charging web
  visitors mobile points or accepting spoofed headers.
- The website uses the Cloud Run `web` traffic tag. Stage API releases with
  `--no-traffic --tag web` before publishing compatible web code, then move the
  service's main traffic after checks. Future API releases MUST move the `web`
  tag as well; otherwise the website intentionally stays on its pinned API.
- `OWNER_ADMIN_EMAILS` is a comma-separated backend owner allowlist. The existing
  owner remains the default; additional admins need Firebase Auth custom claims.

## Verification and release

1. Run `npm test`, `npm run typecheck`, `npm run build` and the backend unittest suite.
2. Run `scripts/test-firestore-rules.ps1`. It evaluates synthetic requests against
   inline rules; it does NOT publish rules or change documents.
3. Before release, test an authenticated web analysis and a native mobile request
   against staged web/API revisions configured with the secret. Confirm web does
   not spend points, while native requests preserve existing point charges.
4. Publish `firestore.rules` with the application release. These protect premium,
   suspension, identity, points and usage fields and disable client email queues.
   Check the mobile app's profile writes before rollout: normal profile updates
   and safe initial fields are allowed, but client-side entitlement writes are not.
5. Verify admin sign-in, signup, profile editing, cancellation, Pro/free tools,
   ATS history isolation and SMTP welcome delivery. Do not send test emails to
   real users or run real payments as part of smoke testing.

Daily web limits now reset at midnight UTC, not a user-controlled browser date.
Only successful operations count; pending requests reserve capacity atomically
and failures release it. Crashed reservations expire after 15 minutes. Lifetime
usage counters remain in the existing admin user fields. Server daily counters
start fresh on rollout; old lifetime totals are preserved. Native point-based
usage does not gain a new web daily cap.

Browser requests can no longer trigger custom emails. Welcome messages use the
Firebase Auth recipient and a fixed template, at most once per account. Firebase
verification and backend billing emails remain on their existing providers.
An SMTP failure does not permit unlimited welcome retries. Administrators can
inspect delivery failures and send a deliberate support message.

Existing `past_due` subscription grace behavior is unchanged. Incomplete checkouts
neither grant Pro nor revoke a separate paid subscription.

## Completed initial rollout

- Web: `cvo-web-build-2026-09-22-002`, serving 100% of website traffic.
- API: `cvoptimizer-api-00038-puw`, serving 100% of API traffic and the `web` tag.
- `cvoptimizer-web-proxy-secret` version 1 is configured for both runtimes.
  App Hosting secret access was granted with its CLI, including build metadata access.
- The backend runtime has Firebase Auth Viewer access for trusted role lookups.
- The tested Firestore rules have been published.
- Live checks passed for suspension, forged platform headers, privileged email
  rejection, daily quotas, website proxy authentication, optimizer/ATS generation,
  history isolation, single-count usage, and native API point charging.
- Tests used synthetic accounts, subsequently removed with their test data.
  No real customer was modified and no email or payment was sent.
- Previous revisions were retained for rollback. These checks do not replace a
  real-device mobile UI test or an end-to-end Stripe test-mode checkout.
