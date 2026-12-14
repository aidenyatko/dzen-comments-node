FROM node:22-bookworm
WORKDIR /edge
COPY package*.json ./
RUN npm ci --omit=dev
COPY *.js ./
CMD ["node","index.js"]
