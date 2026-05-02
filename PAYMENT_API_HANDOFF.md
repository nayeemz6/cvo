# CVOPTIMIZER Stripe Subscription API Handoff

This document defines the backend contract for Stripe subscription payments so it can be integrated into the existing frontend once ready.

## Current live app defaults

- Plan name: `CVOPTIMIZER Pro`
- Currency: `GBP`
- Monthly price: `4.99`
- Yearly discount: `50%`
- Yearly price: `29.94`
- Default selected interval in UI: `monthly`

Stripe minor-unit amounts:

- Monthly: `499`
- Yearly: `2994`

## Frontend source of truth

The current frontend expects premium settings shaped like this:

```ts
type PremiumSettings = {
  premiumEnabled: boolean
  premiumPrice: number
  premiumMonthlyPrice: number
  premiumYearlyPrice: number
  premiumYearlyDiscountPercentage: number
  cvOptimizerDailyLimitEnabled: boolean
  atsCheckerDailyLimitEnabled: boolean
  freeDailyToolLimit: number
  premiumCurrency: 'GBP' | 'USD' | 'EUR'
  premiumInterval: 'monthly' | 'yearly'
  premiumName: string
  premiumDescription: string
  premiumFeatures: string[]
  premiumCategories: string[]
  freeCategories: string[]
  adsEnabled: boolean
  premiumUsersAdFree: boolean
  premiumFaqs: { question: string; answer: string }[]
}
```

Current defaults are defined in:

- [premium.ts](/c:/VS%20CODE%20PROJECTS/cvo/lib/premium.ts)

## User document fields expected by the frontend

After successful payment, the frontend expects the Firebase `users/{uid}` document to contain:

```ts
{
  isPremium: true,
  premiumSince: Timestamp,
  premiumExpiry: Timestamp,
  premiumInterval: 'monthly' | 'yearly',
  subscriptionId: string,
  subscriptionStatus: 'active' | 'cancelled' | 'manual' | null,
  updatedAt: Timestamp
}
```

Related optional fields that are already used in the app:

```ts
{
  email?: string,
  uid?: string
}
```

## Expiry rules currently used by the app

- Monthly plan: `now + 30 days`
- Yearly plan: `now + 365 days`

If backend billing periods come directly from Stripe timestamps, prefer those Stripe timestamps over local calculations.

## Recommended backend endpoints

### 1. Create Stripe Checkout Session

Use this when the frontend starts a new subscription purchase.

`POST /api/payments/subscriptions/checkout`

Request:

```json
{
  "uid": "firebase-user-id",
  "email": "user@example.com",
  "interval": "monthly",
  "currency": "GBP"
}
```

Response:

```json
{
  "checkout_url": "https://checkout.stripe.com/...",
  "customer_id": "cus_123",
  "subscription_id": "sub_123",
  "price_id": "price_123"
}
```

Validation rules:

- `uid` required
- `email` required
- `interval` must be `monthly` or `yearly`
- `currency` should currently be `GBP`

Server-side price mapping:

- `monthly` -> `499`
- `yearly` -> `2994`

### 2. Stripe webhook

`POST /api/payments/stripe/webhook`

Required Stripe events to handle:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`

Recommended behavior:

- verify Stripe signature
- locate the user by metadata passed during checkout
- update Firebase user premium fields based on Stripe subscription state

Recommended Stripe metadata on checkout session:

```json
{
  "uid": "firebase-user-id",
  "interval": "monthly",
  "product": "cvoptimizer_pro"
}
```

### 3. Get current subscription status

Useful for frontend sync/debugging.

`GET /api/payments/subscriptions/status`

Query:

- authenticated user, or explicit `uid` if backend is admin-only

Response:

```json
{
  "isPremium": true,
  "premiumInterval": "monthly",
  "subscriptionId": "sub_123",
  "subscriptionStatus": "active",
  "premiumExpiry": "2026-05-04T12:00:00.000Z",
  "customerId": "cus_123"
}
```

### 4. Cancel subscription

`POST /api/payments/subscriptions/cancel`

Request:

```json
{
  "uid": "firebase-user-id"
}
```

Response:

```json
{
  "success": true,
  "subscriptionStatus": "cancelled"
}
```

Expected frontend behavior after cancel:

- user remains premium until `premiumExpiry`
- `subscriptionStatus` becomes `cancelled`

### 5. Change plan

Optional but recommended.

`POST /api/payments/subscriptions/change-plan`

Request:

```json
{
  "uid": "firebase-user-id",
  "interval": "yearly"
}
```

Response:

```json
{
  "success": true,
  "subscriptionId": "sub_123",
  "premiumInterval": "yearly"
}
```

## Firestore write contract

On successful activation or renewal, backend should update:

`users/{uid}`

Example:

```json
{
  "uid": "firebase-user-id",
  "email": "user@example.com",
  "isPremium": true,
  "premiumSince": "<server timestamp>",
  "premiumExpiry": "<stripe current_period_end timestamp>",
  "premiumInterval": "monthly",
  "subscriptionId": "sub_123",
  "subscriptionStatus": "active",
  "updatedAt": "<server timestamp>"
}
```

On cancellation:

```json
{
  "subscriptionStatus": "cancelled",
  "updatedAt": "<server timestamp>"
}
```

On full expiry or failed termination handling:

```json
{
  "isPremium": false,
  "premiumInterval": null,
  "subscriptionStatus": null,
  "updatedAt": "<server timestamp>"
}
```

Only clear `premiumExpiry` if the subscription is fully over and the user should immediately lose access.

## Stripe product recommendation

Use a single Stripe product:

- Product name: `CVOPTIMIZER Pro`

With two recurring prices:

- `price_cvoptimizer_pro_monthly_gbp`
- `price_cvoptimizer_pro_yearly_gbp`

Suggested internal mapping:

```ts
const PRICE_MAP = {
  GBP: {
    monthly: 'price_cvoptimizer_pro_monthly_gbp',
    yearly: 'price_cvoptimizer_pro_yearly_gbp',
  },
}
```

## Frontend integration plan after backend is ready

Once the payment API exists, frontend integration should replace the current self-activation flow in:

- [premium-dialog.tsx](/c:/VS%20CODE%20PROJECTS/cvo/components/premium/premium-dialog.tsx)

Current behavior:

- directly writes premium fields into Firestore from the client

Desired behavior:

1. call backend checkout endpoint
2. redirect user to Stripe Checkout
3. webhook updates Firestore user premium fields
4. frontend listens to profile updates and refreshes automatically

## Notes for backend developer

- Do not trust frontend price values.
- Backend should choose Stripe price IDs based on `interval` and server config.
- Prefer Stripe subscription timestamps for expiry over local date math.
- Always verify Stripe webhook signatures.
- Write user premium state to Firebase only from the backend webhook or secure backend endpoints.

## Minimal backend payload summary

### Checkout request

```json
{
  "uid": "firebase-user-id",
  "email": "user@example.com",
  "interval": "monthly",
  "currency": "GBP"
}
```

### Webhook result should end up as

```json
{
  "isPremium": true,
  "premiumInterval": "monthly",
  "subscriptionId": "sub_123",
  "subscriptionStatus": "active",
  "premiumExpiry": "stripe-period-end"
}
```

