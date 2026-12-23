FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY frontend/package.json ./frontend/
COPY backend/package.json ./backend/
RUN npm ci
COPY frontend ./frontend
COPY backend ./backend
COPY shared ./shared
RUN npm run build && npm prune --omit=dev --workspace backend

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4180
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/frontend/dist ./frontend/dist
COPY backend/package.json ./backend/
COPY backend/src ./backend/src
COPY shared ./shared
COPY package*.json ./
USER node
EXPOSE 4180
CMD ["node","--import","tsx","backend/src/server.ts","--built"]
