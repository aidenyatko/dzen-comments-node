# HTTP and WebSocket API

All paths share the UI origin. Use application/json for requests. Validation errors return HTTP 400.

- GET /captcha returns token (JWT), id and image (PNG data URL). One submission per challenge, valid for three minutes.
- POST /preview validates name, email, optional home and body. Returns body. Allowed XML elements are i, code, strong and a with an HTTP(S) href and optional title.
- POST /comments requires Authorization: Bearer <token> from the same challenge. Invalid, expired or replayed tokens return 401. The JSON body accepts the preview fields plus id, code, optional integer parent and optional attachment (base64 data URL for image/png, image/jpeg, image/gif or text/plain). Returns HTTP 201 and the new integer id.
- GET /comments?page=1&sort=created&direction=desc returns count of root posts and up to 25 root rows with hasReplies flags. Sort by name, email or created with asc or desc. Timestamps are Unix milliseconds.
- GET /replies/{parent}?before={id} returns up to 20 direct children, newest first. Omit before on the first call and use the next cursor until it is null.
- GET /files/{id} returns data as a data URL or HTTP 404.
- WS /ws accepts a JSON subscription such as {"roots":[12,45],"listing":true}. Up to 25 visible thread IDs are supported. A root of 0 in an event indicates a listing update. For reply events refresh only expanded parents in the parents array. Notifications for the same thread are grouped over 300 ms. Resubscribe and reconcile after reconnecting.

Example preview request

    {"name":"Jane","email":"jane@example.org","body":"<strong>Hello</strong>"}

- GET /health reports application and worker readiness. GET /comments reports Redis hits via X-Cache.

## GraphQL

POST /graphql accepts JSON containing query, optional variables and operationName. It exposes public read-only fields. IDs are decimal strings. Select up to 50 records per connection, newest IDs first. Pass next as before to continue and stop at null. One operation per request. Named fragment spreads are disabled. Queries are limited to 4096 characters, 400 tokens and 40 fields.

    {"query":"{ threads(first:2) { items { id name body } next } }"}
    {"query":"query Replies($id:ID!){ comment(id:$id){ name } replies(parent:$id,first:10){ items { id body } next } }","variables":{"id":"1"}}

Use REST for writes and the existing sortable React table. GraphQL offers a read-only query schema backed by PostgreSQL.

## Accounts, search and errors

- [Account API](ACCOUNTS.md) describes registration, login, GET /auth/me, refresh and logout. Set member to true on an authenticated comment to require a valid session. The server uses account identity for signed-in users.
- GET /search?q=hello&page=1 returns count and rows for matches, including replies, in relevance order. See [Search](SEARCH.md).
- Errors contain error, code and requestId. Match requestId to the X-Request-ID header and server logs. HTTP 429 includes Retry-After. See [Privacy and quotas](PRIVACY.md).

## Publication retries

POST /comments accepts Idempotency-Key (16–128 ASCII letters, digits, underscores or hyphens). Use a fresh UUID per intended post. The UI reuses a UUID after a network failure until the draft changes or succeeds. Existing callers can omit the key. A retry of a committed post returns HTTP 201 and its original ID. A changed payload with the same key returns HTTP 409. A first attempt still needs a valid CAPTCHA. A replay does not consume a new challenge or insert another outbox event. The key is scoped to the account, or the anonymous namespace for guests. It must be unguessable. Only hashes are stored. They expire when the comment is removed.

For pre-existing PostgreSQL volumes apply publication.sql before this release using docker compose exec -T db psql -v ON_ERROR_STOP=1 -U margin -d margin < publication.sql from a POSIX shell. Fresh volumes include it.
