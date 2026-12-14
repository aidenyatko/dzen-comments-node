# Design decisions

React constructs elements from an XML allowlist. No raw HTML is injected. Server validation runs independently. ORM queries use an allowlist for ordering. Binary uploads are decoded and images re-encoded before storage.

SQLite and one application process keep local startup simple. Parent stores the direct relation. Root groups descendants for a single batched lookup. Compound indexes support root ordering. Attachments are fetched on demand. CAPTCHA state and live notifications are process-local.

## Capacity planning

This version targets a single host. At one million posts and 100,000 daily visitors, measure peak reads, writes and socket concurrency separately. Move to PostgreSQL with cursor pagination, paginate replies in large threads, store files in object storage and use shared TTL storage for CAPTCHA with atomic consumption. Publish committed changes through an outbox and a broker to WebSocket workers. Cache first-page results with invalidation. Rate-limit submissions and CAPTCHA issuance before public exposure. Terminate TLS at a reverse proxy, forward WebSocket upgrades and restrict allowed hosts. Configure trusted proxy addresses before relying on recorded IPs.

Run k6 run -e BASE=http://localhost:3101 load.js against disposable test data. The test measures read traffic only. It does not establish production capacity.
