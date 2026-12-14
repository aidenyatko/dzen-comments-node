# HTTPS

For local TLS, use recent Docker Compose v2 with !reset support.

    docker compose -f compose.yaml -f local-https.yaml up -d --build --wait
    docker compose -f compose.yaml -f local-https.yaml cp tls:/data/caddy/pki/authorities/local/root.crt ./local-ca.crt
    curl --cacert local-ca.crt https://localhost:3441/health

The dedicated override publishes only the TLS loopback port. Caddy uses its own local CA. Browsers will show a warning unless they trust this CA. Do not distribute or commit its private key. HTTP-only development remains available with plain compose.yaml. Stop the previous stack before switching modes. Session cookies require HTTPS whenever BEHIND_CADDY=1.

The AWS override uses a real domain and automatic certificate issuance. Never expose the app or data services directly. DNS must resolve to the host before certificate issuance. Test /health and wss after deployment.
