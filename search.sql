CREATE TABLE IF NOT EXISTS search_queue (
  id INTEGER PRIMARY KEY,
  version BIGINT NOT NULL DEFAULT 1
);

CREATE OR REPLACE FUNCTION queue_search() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO search_queue (id) VALUES (COALESCE(NEW.id, OLD.id))
  ON CONFLICT (id) DO UPDATE SET version = search_queue.version + 1;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER comment_search_event
  AFTER INSERT OR UPDATE OR DELETE ON comments
  FOR EACH ROW EXECUTE FUNCTION queue_search();
