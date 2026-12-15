# PostgreSQL read benchmark

Requires Docker Compose with !reset support. Use an unused test project name. Never apply this overlay to a public server. Its internal network publishes no ports, raises the per-source read quota and excludes search. Default API write limits remain unchanged. The test runs 20 virtual users making 100,000 requests across cached REST (80%) and GraphQL (20%). The generated data contains 200,000 root discussions, each with four children, and 100,000 synthetic author names. This is not a daily active user count.

    docker compose -p reviewbench -f compose.yaml -f benchmark.yaml build
    docker compose -p reviewbench -f compose.yaml -f benchmark.yaml up -d --wait db redis
    docker compose -p reviewbench -f compose.yaml -f benchmark.yaml run --rm --no-deps -e TEST_DATA=disposable worker node seed.js
    docker compose -p reviewbench -f compose.yaml -f benchmark.yaml up -d --wait
    docker compose -p reviewbench -f compose.yaml -f benchmark.yaml run --rm --no-deps k6
    docker compose -p reviewbench -f compose.yaml -f benchmark.yaml down -v

Use VISITS and VUS environment variables to change the run size. This does not measure uploads, high write concurrency, notification fan-out, search, TLS or a 24-hour soak. Only remove test volumes.
