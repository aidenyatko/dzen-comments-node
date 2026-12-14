CREATE TABLE comments (
 id INTEGER PRIMARY KEY AUTO_INCREMENT,
 parent INTEGER,
 root INTEGER,
 name VARCHAR(64) NOT NULL,
 email VARCHAR(254) NOT NULL,
 home VARCHAR(500) NOT NULL,
 body TEXT NOT NULL,
 created BIGINT NOT NULL,
 ip VARCHAR(64) NOT NULL,
 agent VARCHAR(512) NOT NULL,
 attachment MEDIUMTEXT NOT NULL,
 INDEX(parent, id), INDEX(root, created), INDEX(root, name), INDEX(root, email),
 FOREIGN KEY (parent) REFERENCES comments(id)
);

