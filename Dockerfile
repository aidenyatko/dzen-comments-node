FROM node:22-bookworm AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client.jsx .
RUN ./node_modules/.bin/esbuild client.jsx --bundle --minify --outfile=bundle.js

FROM node:22-bookworm
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
COPY --from=web /web/bundle.js public/bundle.js
CMD ["node","server.js"]
