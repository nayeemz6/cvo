# Marketing consent rollout

## Scope and safety

This is a separate marketing subscription, not acceptance of terms, Firebase email
verification, a premium subscription, an existing job-alert toggle, or the admin
user CSV. No existing users are opted in or imported. Essential email continues
through the existing SMTP service. Existing job alerts now also require confirmed
marketing consent; a job-alert toggle alone cannot authorize a send.

Email/password registration records an unchecked choice as declined. Google and
existing users get a non-modal prompt only if they have not chosen. Dismissals are
stored server-side, with a device-local fallback and retry if offline. Account
creation and login are not failed by optional preference errors.

## Required configuration (not provisioned by this change)

Configure backend environment variables using Secret Manager mappings for secrets:

- `MARKETING_BREVO_API_KEY`: Brevo API v3 key, not an SMTP password.
- `MARKETING_TOKEN_SECRET`: at least 32 random characters, generated securely.
- `MARKETING_WEBHOOK_SECRET`: a separate random secret, at least 32 characters.
- `MARKETING_FROM_EMAIL`: a sender verified with Brevo (default support@cvoptimizer.com).
- `MARKETING_PUBLIC_URL`: https://cvoptimizer.com (no trailing path).
- `MARKETING_WORKER_AUDIENCE`: the exact HTTPS backend /api/marketing/worker/retry URL.
- `MARKETING_WORKER_SERVICE_ACCOUNT`: dedicated Cloud Scheduler service account email.

Do not put secret values in Firebase documents, source, logs or client environment
variables. Map Secret Manager versions into backend environment variables. Keep the
token key stable while deliveries are queued; follow a planned rotation procedure.

Use the existing Brevo provider, with open/click tracking **disabled** for these
messages. Confirm tracking is disabled in the Brevo account configuration before
release: confirmation/unsubscribe capabilities must not go through tracking URLs.
The API does not offer a reliable per-message tracking opt-out. Brevo may add its
own unsubscribe header; verify that it does not globally disable essential SMTP
emails. If the account's unsubscribe behavior is global, isolate marketing using
a Brevo subaccount or dedicated marketing account/key. Do not release until this
behavior is tested with the actual provider configuration.

Register a Brevo transactional webhook for hard/soft bounces, spam, blocked,
invalid and unsubscribed events. URL: the backend `/api/marketing/webhook`.
Configure custom authentication header `X-Marketing-Webhook-Secret` with the secret
above. Do not put the secret in the URL. Backfill any known provider suppressions
with `MarketingService.suppress` before the first campaign; never import CSV rows
as subscriptions. Events only suppress marketing, never alter account preferences.

Create a Cloud Scheduler job every minute, authenticated with Google OIDC, POSTing
to `/api/marketing/worker/retry`. Set its audience and service account to the values
above, a deadline of 180 seconds, and disallow overlapping invocations. Only that
verified Google identity is accepted. An admin can also POST `/api/marketing/retry`
with their Firebase bearer token for manual recovery. Alert on failed scheduler
runs and outbox states `failed` / `uncertain`; do not log message payloads.

Deploy the backend, website and Firestore rules together after tests. New records
are accessible only through the backend Admin SDK, including when a browser user
is an administrator. No client may edit consent, history, tokens or outbox state.

## Confirmation and unsubscribe

- Confirmation tokens are purpose-bound HMAC capabilities; only their SHA-256
  hashes are stored as lookup keys. Outbox IDs plus the environment key allow safe
  reconstruction without storing plaintext tokens. Links expire after 24 hours,
  are single-use, and are superseded on resend.
- Requests/resends are limited atomically to three per day per UID **and** normalized
  email, with two minutes between messages. A request operation ID is idempotent.
- Normal links use URL fragments, not request paths or query strings. Dedicated
  standalone Next route handlers bypass the site layout, analytics, ads and other
  third-party scripts. They clear the fragment and use no-store, no-referrer and a
  nonce-based CSP. Opening a link does not change preferences; submitting its form
  POSTs the token in the body. Confirmation does not require login.
- Unsubscribe capabilities stay valid and repeatable. An old link suppresses only
  its original address. Address-wide suppression protects duplicate accounts.
  Resubscription requires a request newer than the last unsubscribe and fresh
  confirmation; it cannot override a bounce or complaint.
- No consent IP addresses are collected. Existing generic in-memory API rate
  limiting remains unchanged. Restrict infrastructure logging of POST bodies and
  webhook headers; never enable HTTP debug logging for the provider client.

## RFC 8058 one-click support

One-click is implemented but deliberately gated off until infrastructure/provider
checks are complete. Regular email-body unsubscribe works independently.

1. Exclude `/api/marketing/one-click/` URLs from Cloud Run/App Hosting request logs
   and any load-balancer, CDN or error-tracker logs. RFC 8058 capabilities must be
   in the URL; leaving normal access logging enabled would store bearer tokens.
2. Verify Brevo preserves `List-Unsubscribe` and `List-Unsubscribe-Post` and signs
   both in DKIM. Verify its own suppression behavior cannot stop billing email.
3. Set `MARKETING_ONE_CLICK_ENABLED=true` on both the backend and App Hosting.
4. Test a real delivered message: GET/HEAD are inert; only a POST containing
   `List-Unsubscribe=One-Click` unsubscribes, without cookies or login.

References: https://www.rfc-editor.org/rfc/rfc8058,
https://developers.brevo.com/docs/secured-webhooks,
https://developers.brevo.com/changelog/2021/11/10.

## Sending and retry guarantees

The admin-only POST `/api/marketing/campaign-delivery` accepts uid, campaignId (UUID),
subject and text. It derives the email from Firebase Auth and requires confirmed
server consent. Use one campaign UUID for all recipients and retries. It cannot
accept an arbitrary email or use a CSV as consent evidence. It is a delivery API,
not an automatic content generator or weekly scheduler.

Consent, the current account address, account-disabled state and suppression are
rechecked immediately before every provider call, including retries. Campaigns
queued against an older consent generation are cancelled. Duplicate accounts use
one idempotent campaign/address delivery. Provider-accepted mail cannot be recalled
if the user unsubscribes while it is already in transit.

The durable Firestore outbox uses a 60-second transaction lease. The worker takes
the oldest due delivery first, with at most five deliveries per run to limit
work during a provider outage. Terminal records remove
their due timestamp; the retry query needs only Firestore's built-in single-field
index on `nextAttemptAt`. Brevo requests use
the same idempotency key on every retry. Brevo deduplicates for 15 minutes; the
worker stops after 10 minutes and marks the delivery uncertain rather than risking
another send outside that window. Reconcile uncertain deliveries in Brevo, never
blindly reset them. A user may explicitly request a fresh confirmation, subject to
the resend limits. Permanent rejections remain failed and need investigation.

Records/audits contain UID, email, status, source, exact wording/version and server
timestamps. Audits are append-only through this API. Unsubscribe and account
deletion stop marketing but retain minimal consent evidence and suppression.
Define an approved retention period for this evidence; do not delete suppression
records while that address remains in a sending system. Protect Firestore IAM and
backups: Admin SDK/service-account access can bypass client security rules.

## Release checklist

- Run frontend tests/typecheck/build, backend tests and Firestore rule tests.
- Use a controlled test inbox: unchecked signup sends no marketing confirmation;
  checked signup sends confirmation but no campaign until confirmed.
- Verify Google/existing-user prompt, dismissal and settings on desktop/mobile.
- Verify expired, repeated and superseded links; unsubscribe and resubscribe.
- Inspect actual delivered headers, fragments, provider tracking and webhook auth.
- Trigger a provider bounce/complaint and confirm all subsequent marketing stops.
- Verify welcome/password/billing delivery remains independent of unsubscribe.
- Test worker retries with the same operation/campaign IDs, without real customer
  sends. No live campaigns or provider configuration changes were made by tests.
