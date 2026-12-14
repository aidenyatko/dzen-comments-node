# Design decisions

React constructs elements from an XML allowlist. No raw HTML is injected. Server validation runs independently. ORM queries use an allowlist for ordering. Binary uploads are decoded and images re-encoded before storage.

SQLite and one application process keep local startup simple. Parent stores the direct relation. Root groups descendants for a single batched lookup. Compound indexes support root ordering. Attachments are fetched on demand. CAPTCHA state and live notifications are process-local.

## Capacity planning

This version targets a single host. At one million posts and 100,000 daily visitors, measure peak reads, writes and socket concurrency separately. Move to PostgreSQL with cursor pagination, paginate replies in large threads, store files in object storage and use shared TTL storage for CAPTCHA with atomic consumption. Publish committed changes through an outbox and a broker to WebSocket workers. Cache first-page results with invalidation. Rate-limit submissions and CAPTCHA issuance before public exposure. Terminate TLS at a reverse proxy, forward WebSocket upgrades and restrict allowed hosts. Configure trusted proxy addresses before relying on recorded IPs.

Run k6 run -e BASE=http://localhost:3101 load.js against disposable test data. The test measures read traffic only. It does not establish production capacity.

## Event delivery and authorization

The gateway issues a three-minute HS256 guest capability bound to one challenge. Redis SET NX reserves each attempt. Restarting the gateway or app expires outstanding challenges. This is not proof of email ownership. The app is internal and trusts only the gateway to supply client addresses.

Comments are append-only. The worker reads increasing committed IDs and saves its Redis offset after RabbitMQ confirms durable messages. The consumer advances a high-water mark and publishes Redis notifications atomically before acknowledging delivery. Use one worker per database to preserve ordering. A replay after a crash is harmless. Redis stores state in AOF, including replay keys, offsets and a cache generation. A successful write immediately rotates the cache generation. Consumer notifications also invalidate cached pages and trigger WebSocket refreshes. Page entries expire in 30 seconds. Restore all volumes together.

## Large discussions

SQLite WAL allows readers to work while the application commits. The worker installs the (parent,id) index at startup. The gateway uses parameterized keyset queries for recent threads and immediate children. Unlike the compatibility REST table, these reads never fetch an entire subtree. Only one process writes user posts. Benchmark results concern reads on one machine. A popular thread with many replies still makes the legacy table expensive. Use cursor queries for large consumers. Move writes to a replicated relational store before scaling across hosts.

## AWS

One EC2 instance per board keeps SQLite local. Caddy is the only public HTTP listener. Releases transfer the committed source via SSH and keep the broker credential outside the checkout. The design favors a reproducible demonstration over multi-zone failover.
