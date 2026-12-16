FROM node:22-bookworm
WORKDIR /edge
COPY package*.json ./
RUN npm ci
COPY *.ts tsconfig.json ./
RUN npm run build && npm prune --omit=dev
WORKDIR /edge/dist
CMD ["node","index.js"]
