CREATE TABLE accounts (
  id INTEGER PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(256) NOT NULL
);

CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTO_INCREMENT,
  publication_key VARCHAR(64) UNIQUE,
  publication_hash VARCHAR(64),
  author_id INTEGER,
  parent INTEGER,
  root INTEGER,
  name VARCHAR(64) NOT NULL,
  email VARCHAR(254) NOT NULL,
  home VARCHAR(500) NOT NULL,
  body TEXT NOT NULL,
  created BIGINT NOT NULL,
  ip VARCHAR(64) NOT NULL,
  agent VARCHAR(512) NOT NULL,
  attachment LONGTEXT NOT NULL,
  INDEX comment_parent_cursor(parent, id),
  INDEX comment_created(root, created, id),
  INDEX comment_name(root, name, id),
  INDEX comment_email(root, email, id),
  FOREIGN KEY (author_id) REFERENCES accounts (id) ON DELETE SET NULL,
  FOREIGN KEY (parent) REFERENCES comments (id) ON DELETE CASCADE,
  FOREIGN KEY (root) REFERENCES comments (id) ON DELETE CASCADE
);

CREATE TABLE comment_events (
  id INTEGER PRIMARY KEY,
  FOREIGN KEY (id) REFERENCES comments (id) ON DELETE CASCADE
);

CREATE TABLE search_queue (
  id INTEGER PRIMARY KEY,
  version BIGINT NOT NULL DEFAULT 1
);
