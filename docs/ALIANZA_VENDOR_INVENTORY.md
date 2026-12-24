# Alianza sign-in and vendor inventory

On `/account`, customers and vendors can use their email and password or request a 6-digit email code. Verified Alianza members can use a code to start a Lacuponera account. Existing accounts are matched by email so members keep their identity, role, and store. Host accounts use their existing password sign-in.

On `/inventory`, Alianza members enter their emailed code on the same page. Alianza membership is checked before sending and before issuing a dedicated vendor session. Members with an existing owned store use it subject to its approval status. A new store is provisioned when the verified Alianza profile has a business name and bio.

## Routes

- `POST /api/auth/code/request` and `POST /api/auth/code/verify` issue and redeem codes for the standard marketplace session.
- `POST /api/alianza-enroll` and `POST /api/alianza-auth/code/verify` issue and redeem codes for the inventory session.
- `GET /api/inventory/session` returns the current inventory session, store, and CSRF token.
- `POST /api/alianza-auth/logout` revokes the current inventory session.
- `GET /api/auth/verify` from an old inventory email opens the new code sign-in screen.

## Configuration and deployment

1. Run `npm run db:migrate` against the Lacuponera SQL Server before deploying. Migration `013_sign_in_codes.sql` introduces code challenges, retires outstanding inventory links, and preserves existing sessions.
2. Keep `ALIANZA_SUPABASE_URL` and `ALIANZA_SUPABASE_SERVICE_ROLE_KEY` in the server configuration. Membership checks use the read-only Supabase Auth Admin lookup and require an exact, confirmed, active member email.
3. With Resend, use the existing `SMTP_HOST=smtp.resend.com`, `SMTP_PASSWORD`, and verified `SMTP_FROM` values. The web app sends and retries via the Resend API. Other SMTP hosts use the worker and require a shared, server-only `SIGN_IN_CODE_KEY` of at least 32 random characters. Resend deployments can set that key to make codes independent of mail key rotation.
4. In a cross-site frame, keep the trusted enclosing origin in `APP_EMBED_ORIGINS`. Inventory uses separate secure, partitioned session and CSRF cookies there. Test page loading, sign-in, and reload in the app's browser.
5. Set both Turnstile values if inventory requests require bot verification.

## Operations

Codes expire after 10 minutes, are scoped to the browser and sign-in form that requested them, and can be used once. A new code supersedes the earlier code for that email and scope. Verification allows five attempts per code, and requests are limited by email and IP address.

The outbox stores the delivery address and code scope. The code is generated from the request ID and a server-only key when the email is sent. Resend jobs use a stable idempotency key and skip expired or redeemed challenges. A `sent` job with a Resend email ID means the provider accepted the message.
