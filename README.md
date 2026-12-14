# Margin · Node

A React discussion board powered by Express and Sequelize and SQLite. Run from the repository root with Docker Compose v2.

    docker compose up --build

Open http://localhost:3101. The first build downloads dependencies. No account or local runtime is required. Stop with docker compose down. Add -v only to erase all posts and attachments.

Click a column to sort root comments. Each page contains 25 threads, newest first by default. Reply at any depth. Select text and click a formatting button, then preview. Use XML escapes such as &amp; for literal ampersands. Click the CAPTCHA to refresh it. Email addresses are public. Only the server stores the client IP and user agent.

Upload a UTF-8 TXT up to 100 KiB or a JPEG, GIF or PNG up to 5 MiB and 20 megapixels. The first frame becomes a PNG thumbnail within 320 × 240. Open attachments in the viewer. Changes appear in other tabs over WebSocket.

## Checks

    docker compose build
    docker compose run --rm app sh test.sh

Import schema.sql into MySQL Workbench via File → Import → Reverse Engineer MySQL Create Script. It describes the equivalent MySQL model. The application initializes SQLite automatically.

See [API](API.md) and [decisions](DECISIONS.md).

## Services

Compose starts the application, an HTTP and WebSocket gateway, a worker, Redis and RabbitMQ. Only the gateway binds to loopback. Wait for GET /health to return 200. Use docker compose up -d --build --wait for a background start. Set BROKER_PASSWORD to a random value before the first start outside local development. Keep all three volumes together during backup and restore.

## Million-row benchmark

Run only with a fresh, isolated Compose project on a free application port. Stop the regular stack first. The fixture creates 200,000 threads with four replies each by 100,000 synthetic authors. Historical IDs are marked as delivered before the worker starts. The generator refuses a populated database.

    docker compose -p marginbench build
    docker compose -p marginbench up -d --wait app redis
    docker compose -p marginbench run --rm --no-deps -e TEST_DATA=disposable worker node seed.js
    docker compose -p marginbench up -d --wait

Run k6 from this directory, using the port in compose.yaml.

    k6 run -e BASE=http://127.0.0.1:3101 load-million.js

The default is 100,000 visits with 20 concurrent virtual users. Set VISITS and VUS to adjust the run. Each visit makes one request, 80% REST and 20% GraphQL. This is an accelerated read test. It excludes registration, publishing, persistent sockets and a full 24-hour soak. Remove only the disposable project after the run.

    docker compose -p marginbench down -v

See BENCHMARK.txt for the local k6 summary.


## Deployment

See [AWS](aws/README.md) for offline planning and a manual EC2 release. No AWS resources are created by CI.
