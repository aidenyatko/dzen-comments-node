# Optional accounts

POST /auth/register with name, email and password (12 to 128 characters). POST /auth/login with email and password. Both return account details and set HttpOnly SameSite=Strict cookies. The HTTPS deployment enables Secure. Use GET /auth/me, POST /auth/refresh and POST /auth/logout. Send an empty JSON object on refresh and logout. Refresh tokens rotate and revoke the previous session. Access lasts 15 minutes, refresh seven days. Redis stores only an opaque session reference. The signing key persists in the signing volume. Set JWT_SIGNING_KEY to the same high-entropy value (at least 48 characters) on every replica before launching a multi-host installation. Recreating the volume, rotating the key or resetting Redis invalidates sessions. Never commit the key. Email ownership is not verified.

Guest comments remain available. For members the server uses the account identity and records author_id. A guest can type a matching display name. Do not infer identity from a name. Email is displayed on comments. CAPTCHA remains required for posting.

New PostgreSQL volumes initialize automatically. To upgrade an earlier PostgreSQL checkout run docker compose exec -T db psql -v ON_ERROR_STOP=1 -U margin -d margin < accounts.sql in a POSIX shell before updating the app.
