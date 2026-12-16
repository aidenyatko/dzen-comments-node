# Design decisions

## Comment model and validation

The original board used SQLite. PostgreSQL now enforces required fields and parent, root and optional account relationships. The repository owns ORM queries. The comment service combines a markup policy and attachment processor. Express or Django handles HTTP. The React client constructs explicit elements from a restricted XML fragment. The server validates it independently. This validates user fragments, not a complete XHTML document. Image decoding and conversion happen before persistence.

## Delivery and recovery

A transaction trigger records pending IDs in comment_events. A worker publishes them to RabbitMQ and deletes the pending rows after confirmation. Delivery can repeat. A Redis key deduplicates a comment for one day, rotates the page cache generation and publishes an update before consumer acknowledgement. Page entries expire after 30 seconds. Redis also holds revocable account sessions. Challenge checks are distinct from user identity.

Express handles the board and Sequelize models. The Node gateway enforces public API policy, manages session cookies, serves GraphQL and forwards WebSocket notifications.

## Search and scale

The separate PostgreSQL search queue lets writes continue during search outages. A version check protects updates made while a bulk request is in flight. Search results resolve to PostgreSQL records before display. GraphQL reads at most 50 threads or children per connection using an indexed ID cursor.

The board fetches 25 top-level comments per page. Each row includes a hasReplies flag. Expanding a thread fetches up to 20 direct replies, newest first. The next request uses the last cursor as the before parameter. This bounds the initial response even when one discussion has thousands of replies.

The client batches root list refreshes over 400 ms. For replies, it dispatches WebSocket updates to the affected parent IDs. Before a larger rollout, measure sustained writes and socket fan-out, consider server-side subscriptions, and move binary attachments to object storage.

The demo uses one host with local volumes. It does not provide multi-zone failover or automatic backup recovery.

## Release

Caddy provides local HTTPS and an optional public TLS configuration. CloudFormation describes an EC2 deployment. Creating infrastructure and uploading releases are explicit operator actions. CI runs tests and validates configuration without creating infrastructure.
