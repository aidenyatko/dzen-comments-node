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
