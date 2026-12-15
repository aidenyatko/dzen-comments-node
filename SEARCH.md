# Full-text search

GET /search?q=hello&page=1 returns up to 25 matching root posts or replies ranked by relevance. Terms are matched against the author name and message body. The query is limited to 150 characters and the first 10,000 hits. Use PostgreSQL to retrieve public display fields. Email, IP, browser category and attachment fields are not copied into the index. Users may still type sensitive information into a comment.

Elasticsearch 8 is an internal Compose service. Change SEARCH_PASSWORD before initial startup outside development. The indexer retries pending PostgreSQL records after restart. An insert, update or deletion schedules a revision in search_queue. A bulk response acknowledges only the revision that was indexed. Search is eventually consistent. Creating or reading comments works independently of the search endpoint.

For an existing PostgreSQL volume apply search.sql using psql before the first start. Fresh databases run postgres.sql. A missing index is populated from comments. If an interrupted import needs reconciliation run the following statement in PostgreSQL.

    INSERT INTO search_queue(id) SELECT id FROM comments ON CONFLICT DO NOTHING;

Use the original database as the source of truth. Index data and backups have the same retention requirements as public messages. The internal search service uses HTTP on the private Compose network. Before a multi-host rollout enable transport encryption and issue least-privilege service credentials.
