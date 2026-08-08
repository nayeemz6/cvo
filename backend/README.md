# CVOPTIMIZER API

FastAPI backend used by the CVOPTIMIZER web and mobile clients.

## Local development

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Runtime credentials and API keys must be provided through environment variables or Google Secret Manager. Do not commit them to this directory.

Stripe uses separate server-only configuration for each environment:

```text
STRIPE_TEST_SECRET_KEY
STRIPE_TEST_WEBHOOK_SECRET
STRIPE_TEST_PREMIUM_PRODUCT_ID
STRIPE_LIVE_SECRET_KEY
STRIPE_LIVE_WEBHOOK_SECRET
STRIPE_LIVE_PREMIUM_PRODUCT_ID=prod_V0KihdQnJCaZ4P
```

The admin panel stores only `stripeMode` (`test` or `live`) in Firestore. Never store Stripe secret keys in Firestore or expose them to the web client.

## Cloud Run

The production service is `cvoptimizer-api` in project `cvo-2-9e72a`, region `us-central1`.

```powershell
gcloud run deploy cvoptimizer-api --source . --region us-central1 --project cvo-2-9e72a
```

Preserve the existing Cloud Run environment variables and secret bindings when deploying. Verify `/health`, `/openapi.json`, Stripe checkout, and webhook processing before removing the previous revision.

## Premium pricing

Premium pricing and the active Stripe environment are read from Firestore document `site_config/premium_settings`, which is maintained by the web admin panel. The backend supports `weekly`, `monthly`, and `yearly` Stripe recurring prices. Existing subscriptions retain the Stripe environment in which they were created.
