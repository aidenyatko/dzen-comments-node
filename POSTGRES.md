# PostgreSQL cutover

For a new deployment run docker compose up -d --build --wait. Configure DB_PASSWORD and BROKER_PASSWORD before the first start. Only the web port is published. postgres.sql initializes PostgreSQL 16 on a new volume. schema.sql describes the equivalent logical model for Workbench. Foreign keys, nullable relationships and required values agree. MySQL LONGTEXT corresponds to PostgreSQL text. The trigger is PostgreSQL-specific.

To keep old SQLite data, stop the old stack without -v. Take a consistent backup with SQLite backup while no process writes to it. Retain the old data volume. Before starting the application, run sh import-sqlite.sh /path/to/snapshot.sqlite from a shell with Python 3 and Docker Compose. Only a fresh empty destination is supported. IDs and relationships are preserved. A constraint failure rolls back the import. Start the new stack, allow the queue to drain and compare counts. Restore the previous release with the original volumes for rollback.

Each comment creates a pending event in the same database transaction. The worker deletes it after broker confirmation. Delivery is at least once with per-ID deduplication in Redis. Different transactions can finish in any order.
