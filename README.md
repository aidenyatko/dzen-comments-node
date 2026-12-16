# Margin · Express

A React discussion board with live nested replies, optional accounts, attachments and full-text search. The backend uses Express and Sequelize with a Node.js API gateway. PostgreSQL stores posts, Redis caches pages, RabbitMQ carries notifications, and Elasticsearch indexes public text.

## Source languages and checks

Server code, workers and server tests use strict TypeScript. Run npm ci and npm run typecheck in the repository root and again in edge. Docker compiles both packages to dist. The UI is shared React JSX. Browser automation and external API checks run on Node.js.

Install dependencies inside e2e with npm ci. From the root, run node e2e/node_modules/prettier/bin/prettier.cjs --check . and ruff format --check . to repeat the formatting checks. Run the browser suite only against disposable data.

## Run

Use Docker Desktop or Docker Engine with recent Compose v2. The first build downloads the service images. Elasticsearch needs additional RAM and may take a few minutes to start. From the repository root run

    docker compose up --build

Open http://localhost:3101. For a background start use `docker compose up -d --build --wait --wait-timeout 420`. Inspect `docker compose ps` and `docker compose logs --tail 50`. Stop with `docker compose down`. Adding -v deletes project data. Local ports differ between repositories. Keep the Compose projects separate.

Only the web port is published on loopback. Defaults are for disposable local use. Set DB_PASSWORD, SEARCH_PASSWORD and BROKER_PASSWORD before first startup on another host. Do not change them in place on existing volumes without rotating the underlying credentials. See [HTTPS](HTTPS.md) for local TLS, [AWS](aws/README.md) for optional hosting and [migration](POSTGRES.md) before upgrading an older checkout.

## Try it

1. Post as a guest or choose Sign in → Create account. Use test data. Comment emails are public.
2. Enter an alphanumeric name, email, optional HTTP(S) homepage and text. Select a word for formatting, then preview it. Use &amp; for a literal ampersand. Enter the five characters in the image. Click the image for a new code.
3. Attach a UTF-8 text file up to 100 KiB or a JPEG, GIF or PNG. The browser caps images at 5 MiB and the server at 20 megapixels. The first frame becomes a PNG within 320 × 240. Open files in the viewer.
4. Open a second tab. Publish a reply and observe the update. Expand a thread to load 20 direct replies at a time. Use the parent link or collapse a discussion. Sort roots by author, email or date. Pages contain 25 discussions, newest first by default.
5. Search by author or body. The index updates asynchronously. Clear search to return to discussions.

## Local load test

[PostgreSQL measurements](BENCHMARK.txt) use 1,000,000 rows, 100,000 synthetic authors, 100,000 reads and 20 virtual users. The 95th percentile was 32.08 ms. Both public traffic and search were excluded. These are local measurements, not service guarantees. [Previous SQLite baseline](BENCHMARK-sqlite.txt) used a different server stack.

## Verification

    docker compose run --rm app sh test.sh

Run the full integration suite only on disposable volumes. It inserts data and exercises rate limits. CI includes these checks. Use a current Node 22 runtime for the external test client scripts.

    docker compose exec -T -e TEST_DATA=disposable worker node integration.js
    node session-test.cjs 3101
    node http-test.cjs 3101
    node search-test.cjs 3101

- [REST, WebSocket and GraphQL](API.md)
- [Session lifecycle](ACCOUNTS.md)
- [Search](SEARCH.md)
- [Privacy and quotas](PRIVACY.md)
- [Design decisions](DECISIONS.md)
- [Reproducible benchmark](BENCHMARK.md)
- [PostgreSQL DDL](postgres.sql) and [MySQL Workbench equivalent](schema.sql)

In MySQL Workbench import schema.sql via File → Import → Reverse Engineer MySQL Create Script. The running service uses PostgreSQL.

## Browser suite

The Test workflow runs Playwright against the Compose stack on each push. For local execution use a disposable Compose project, start the stack, then run npm ci and npm test inside e2e with TEST_DATA=disposable in the environment. Use installed Chrome locally. CI installs Chromium. The suite writes test accounts and fixture discussions to PostgreSQL, checks live reply delivery, pagination, search and session persistence, and simulates a lost network response to check retry keys. Do not run it against production.
