FROM node:22-bookworm AS web
WORKDIR /web
RUN npm install --no-audit --no-fund react@19.2.3 react-dom@19.2.3 esbuild@0.27.2
COPY client.jsx .
RUN ./node_modules/.bin/esbuild client.jsx --bundle --minify --outfile=bundle.js

FROM node:22-bookworm
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
COPY --from=web /web/bundle.js public/bundle.js
CMD ["node","server.js"]
