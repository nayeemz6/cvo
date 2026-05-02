Add SMTP-backed email delivery support to the existing CVOPTIMIZER backend API.

Context:
- Frontend already has:
  - Admin App Settings -> Email Delivery section
  - user notification preferences with:
    - emailEnabled
    - pushEnabled
    - jobAlertsEnabled
  - welcome/account/admin-event notifications
  - job publishing can call backend job-alert dispatch
- Existing backend should become the source of truth for email sending.
- SMTP server must be swappable later from admin without frontend code changes.
- Initial SMTP provider:
  - host: smtp-relay.brevo.com
  - port: 587
  - username: a77056001@smtp-brevo.com
  - password: use secure secret storage, not frontend
  - encryption: tls
  - fromEmail: support@cvoptimizer.com
  - fromName: CVOPTIMIZER

Implement these endpoints:

1. GET /api/admin/settings/email-delivery
Auth:
- admin only

Response shape:
{
  "success": true,
  "data": {
    "smtpHost": "smtp-relay.brevo.com",
    "smtpPort": 587,
    "smtpUsername": "a77056001@smtp-brevo.com",
    "smtpPassword": "",
    "smtpEncryption": "tls",
    "fromEmail": "support@cvoptimizer.com",
    "fromName": "CVOPTIMIZER",
    "welcomeEmailEnabled": true,
    "adminActionEmailsEnabled": true,
    "jobAlertEmailsEnabled": true
  },
  "error": null,
  "meta": {}
}

Rules:
- never return the real SMTP password
- return empty string or masked placeholder for smtpPassword

2. PATCH /api/admin/settings/email-delivery
Auth:
- admin only

Request body:
{
  "smtpHost": "smtp-relay.brevo.com",
  "smtpPort": 587,
  "smtpUsername": "a77056001@smtp-brevo.com",
  "smtpPassword": "optional-new-password",
  "smtpEncryption": "tls",
  "fromEmail": "support@cvoptimizer.com",
  "fromName": "CVOPTIMIZER",
  "welcomeEmailEnabled": true,
  "adminActionEmailsEnabled": true,
  "jobAlertEmailsEnabled": true
}

Rules:
- validate with schema
- if smtpPassword is blank, preserve existing stored secret
- store secrets securely server-side (Secret Manager / env / encrypted store), not in public Firestore
- return the same response shape as GET, with smtpPassword blanked

3. POST /api/admin/settings/email-delivery/test
Auth:
- admin only

Request body:
{
  "to": "support@cvoptimizer.com"
}

Behavior:
- send a test email using the currently saved SMTP config
- fail loudly on invalid SMTP auth or connection errors

Response shape:
{
  "success": true,
  "data": {
    "queued": true
  },
  "error": null,
  "meta": {}
}

4. POST /api/notifications/dispatch
Auth:
- authenticated app user or admin

Request body:
{
  "userId": "firebase_uid",
  "email": "user@example.com",
  "type": "signup_welcome" | "email_verification" | "premium_started" | "premium_cancelled" | "premium_plan_changed" | "premium_extended" | "premium_terminated" | "job_alert" | "account_suspended" | "account_deleted",
  "title": "Email subject",
  "message": "Plain text body",
  "preferences": {
    "emailEnabled": true,
    "pushEnabled": false,
    "jobAlertsEnabled": false
  },
  "metadata": {}
}

Behavior:
- validate payload
- if type == job_alert and preferences.jobAlertsEnabled != true, skip sending
- if preferences.emailEnabled != true, skip email sending
- render HTML email template server-side
- send through active SMTP config
- optionally enqueue async instead of sending inline if preferred

Response shape:
{
  "success": true,
  "data": {
    "queued": true,
    "skipped": false
  },
  "error": null,
  "meta": {}
}

5. POST /api/admin/notifications/job-alerts
Auth:
- admin only

Request body:
{
  "title": "Senior Backend Engineer",
  "company": "Example Corp",
  "location": "Remote",
  "slug": "senior-backend-engineer",
  "category": "engineering"
}

Behavior:
- read users from datastore
- target only:
  - active users
  - users with valid email
  - notificationPreferences.emailEnabled == true
  - notificationPreferences.jobAlertsEnabled == true
- send or queue one job alert email per recipient

Response shape:
{
  "success": true,
  "data": {
    "queued": 37
  },
  "error": null,
  "meta": {}
}

Delivery rules:
- welcome emails respect:
  - welcomeEmailEnabled backend setting
- admin action emails respect:
  - adminActionEmailsEnabled backend setting
- job alerts respect:
  - jobAlertEmailsEnabled backend setting
  - per-user jobAlertsEnabled preference

Templates required:
- signup_welcome
- email_verification
- premium_started
- premium_extended
- premium_terminated
- account_suspended
- account_deleted
- job_alert

Use one email service layer:
- services/email_service.py or equivalent
- one SMTP config loader
- one template renderer
- one send_email() function

Operational requirements:
- never expose SMTP password to the frontend
- log failures without logging secrets
- add exponential backoff for transient SMTP failures if queueing
- return consistent API envelopes:
  { success: true, data: {}, error: null, meta: {} }
- use correct status codes

Acceptance criteria:
- admin can update SMTP host/port/user/from fields
- admin can rotate SMTP password securely
- admin can send a test email
- signup welcome email sends
- admin suspend/delete/premium actions send emails
- new jobs email only opted-in users
- switching SMTP provider later requires only admin config changes
