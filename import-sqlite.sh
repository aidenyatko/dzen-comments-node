#!/bin/sh
set -eu
test "$#" = 1 || { echo "Supply a read-only SQLite snapshot"; exit 1; }
test -f "$1"
docker compose up -d --wait db
python3 - "$1" <<'PY'
import csv
import pathlib
import sqlite3
import subprocess
import sys

source = sqlite3.connect(pathlib.Path(sys.argv[1]).resolve().as_uri()+"?mode=ro", uri=True)
columns = "id,parent,root,name,email,home,body,created,ip,agent,attachment"
rows = source.execute("SELECT "+columns+" FROM comments ORDER BY id")
process = subprocess.Popen(["docker","compose","exec","-T","db","psql","-U","margin","-d","margin","-v","ON_ERROR_STOP=1"],
    stdin=subprocess.PIPE, text=True, encoding="utf-8")
with process.stdin as stream:
    stream.write("""BEGIN;
LOCK TABLE comments IN EXCLUSIVE MODE;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM comments) THEN RAISE EXCEPTION 'Target must be empty'; END IF; END $$;
COPY comments("""+columns+""") FROM STDIN WITH (FORMAT CSV, NULL '\\N');
""")
    for row in rows:
        stream.write(",".join('\\N' if v is None else '"'+str(v).replace('"','""')+'"' for v in row)+"\n")
    stream.write("""\\.
SELECT setval(pg_get_serial_sequence('comments','id'),COALESCE(MAX(id),1),COUNT(*)>0) FROM comments;
COMMIT;
""")
sys.exit(process.wait())
PY
