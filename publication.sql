ALTER TABLE comments ADD COLUMN IF NOT EXISTS publication_key VARCHAR(64);

ALTER TABLE comments ADD COLUMN IF NOT EXISTS publication_hash VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS publication_key_unique ON comments (publication_key);
