FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4180
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY backend ./backend
COPY shared ./shared
COPY package*.json ./
USER node
EXPOSE 4180
CMD ["node","--import","tsx","backend/src/server.ts","--built"]
