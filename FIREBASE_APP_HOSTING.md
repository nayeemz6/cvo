# Firebase App Hosting Setup

This repo should be deployed to Firebase App Hosting, not plain Firebase Hosting with an `index.html` rewrite.

Why:
- the app uses Next.js App Router
- it has route handlers under `app/api/*`
- it has dynamic routes such as `/jobs/[slug]`, `/blog/[slug]`, and `/pages/[slug]`
- it reads server-side config in `app/layout.tsx`

Do not use:
- `output: "export"`
- a `firebase.json` rewrite from `**` to `/index.html`

Those settings are for static sites and would break this app.

## Files Added

- [apphosting.yaml](c:/VS%20CODE%20PROJECTS/cvo/apphosting.yaml)

## Required Environment Variables

Configure these in Firebase App Hosting before deploying:

Public runtime/build variables:
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_GA_MEASUREMENT_ID`

Server runtime variables:
- `BACKEND_API_URL`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_STORAGE_BUCKET`
- `GA_PROPERTY_ID`
- `STRIPE_CHECKOUT_SUCCESS_URL`
- `STRIPE_CHECKOUT_CANCEL_URL`

Secrets:
- `firebase-client-email`
- `firebase-private-key`
- `ga-client-email`
- `ga-private-key`

## Notes On Secrets

The app uses Firebase Admin and Google Analytics credentials on the server. Those should be stored as App Hosting secrets, not plain env vars.

The private key value must be stored exactly as a usable private key. If Firebase stores it with escaped `\n`, keep the same format your current server code expects.

## Deploy Checklist

1. Replace placeholder values in [apphosting.yaml](c:/VS%20CODE%20PROJECTS/cvo/apphosting.yaml).
2. Add the secrets in Firebase App Hosting.
3. Make sure Firebase Auth authorized domains include your App Hosting domain.
4. Make sure your backend allows the App Hosting domain if any origin restrictions exist.
5. Make sure Stripe success and cancel URLs match your App Hosting domain.
6. Create the App Hosting backend in Firebase and connect this repo/branch.

## Local Validation Before Deploy

Run:

```powershell
npm run typecheck
npm run build
```

Both should pass before you trigger a deploy.

## What To Test After Deploy

Check these routes directly in the browser after hosting:

- `/`
- `/cvoptimizer`
- `/jobs`
- `/blog`
- `/premium`
- `/billing/success`
- `/billing/cancel`
- `/api/public/premium-settings`
- `/api/public/footer-config`

Also test:

- login/logout
- admin access
- CV optimizer flow
- ATS checker flow
- cover letter generation flow
- profile subscription display

## Production Notes

- This repo now builds with real TypeScript enforcement during Next production builds.
- The Google Analytics measurement ID is read from `NEXT_PUBLIC_GA_MEASUREMENT_ID`, with the current `G-2WEQ8CNZNT` value as a fallback.
- No static-export Firebase rewrite has been added, because that would be the wrong deployment model for this app.
