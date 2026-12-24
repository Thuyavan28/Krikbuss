FROM node:24-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY shared /app/shared
COPY frontend ./
RUN VITE_API_URL=/ npm run build

FROM node:24-bookworm-slim AS backend
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci
COPY shared /app/shared
COPY backend ./
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app/backend
ENV NODE_ENV=production PORT=4180
COPY --from=backend /app/backend/node_modules ./node_modules
COPY --from=frontend /app/frontend/dist /app/frontend/dist
COPY backend/package.json ./
COPY backend/src ./src
COPY shared /app/shared
USER node
EXPOSE 4180
CMD ["node","--import","tsx","src/runtime.ts","--built"]
