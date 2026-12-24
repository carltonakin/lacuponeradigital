# Alianza vendor inventory

The standalone `/inventory` page uses a dedicated Alianza vendor identity boundary. It does not use the marketplace dashboard, the standard password session, or host/admin authorization.

## Route map

- `POST /api/alianza-enroll` — validates the email, applies shared email/IP limits, optionally verifies Turnstile, checks Alianza read-only, and queues a one-use link.
- `GET /api/auth/verify?token=...` — rechecks active membership, consumes the token atomically, creates the dedicated vendor session, and redirects to `/inventory`.
- `GET /api/inventory/session` — returns the server-validated vendor session state and CSRF token.
- `GET /api/inventory` — lists only the authenticated vendor's items.
- `POST /api/inventory` — creates an item with ownership assigned from the vendor session.
- `PUT|PATCH /api/inventory/:id` — updates an item only when both its ID and authenticated vendor ownership match.
- `POST /api/alianza-auth/logout` — revokes and clears only the Alianza vendor session.

`POST /api/auth/logout` already belongs to the standard password session. The dedicated `/api/alianza-auth/logout` path avoids changing that handler or clearing unrelated sessions.

## Configuration and deployment

1. Apply local migration `012_alianza_vendor_inventory.sql` with `npm run db:migrate`. Do not run migrations against the Alianza project.
2. Set `ALIANZA_SUPABASE_URL` to the Alianza Supabase project URL. Set `ALIANZA_SUPABASE_SERVICE_ROLE_KEY` to its service-role or secret key in the Lacuponera Digital server environment.
3. Alianza Auth accounts qualify when the email matches exactly after normalization, the role is `authenticated`, and the account has a confirmed email and is enabled. Anonymous accounts, deleted accounts, and accounts with an active ban are ineligible. Verify enrollment and redemption with an authorized Alianza test account before launch.
4. For Resend, set `SMTP_HOST=smtp.resend.com`, `SMTP_PASSWORD` to the sending key, and `SMTP_FROM` to a verified sender in the web app environment. The web app sends Magic Links through the Resend HTTPS API with these settings. With another SMTP host, the existing worker handles Magic Link delivery.
5. Set `PUBLIC_ORIGIN=https://lacuponeradigital.com` in production. The email link is derived from this server setting.
6. Optionally set both Turnstile keys. If a Turnstile secret is set without a site key, the UI intentionally blocks enrollment.

The Alianza helper uses filtered `GET /auth/v1/admin/users` requests with one five-second timeout across up to four pages. It rejects wildcard email characters and redirects. The Auth Admin key is privileged and stays on the server. This lookup uses Supabase Auth directly, so the previous membership table settings are obsolete.

## Operations

The web app attempts direct Resend delivery after the enrollment transaction commits and retries transient failures while the app is running. Each queued email uses a stable Resend idempotency key. A `sent` state with a Resend email ID means Resend accepted the message. The Resend dashboard shows its delivery status. Expired, redeemed, or superseded links are skipped, and finished direct jobs discard the link body from the queue. The regular worker handles other transactional emails and background jobs.

The worker removes expired or revoked Alianza tokens, sessions, and old rate-limit rows. Magic Link tokens and session IDs are stored as SHA-256 hashes in their authentication tables. Inventory responses are marked `no-store`. Cookie-authenticated mutations retain the existing same-origin and CSRF checks.
