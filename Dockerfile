FROM node:22-alpine AS base
WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_PATH=/app/data/split-ledger.db

EXPOSE 3000
CMD ["npm", "start"]
