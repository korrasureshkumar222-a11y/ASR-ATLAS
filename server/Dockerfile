FROM node:20.20.0-bookworm-slim AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:20.20.0-bookworm-slim AS server-build
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/ ./

FROM node:20.20.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY --from=server-build /app/server ./
COPY --from=client-build /app/client/dist /app/client/dist
EXPOSE 443
CMD ["node", "src/server.js"]
