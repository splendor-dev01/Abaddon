# ABADDON: the game and the City War server on one URL.
# The server (server/citywar-server.ts) serves the built game from dist/ and takes WebSocket connections on the
# same port, so pages it serves join online play by themselves.
FROM node:22-slim AS build
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 CITYWAR_DATA=/data/citywar-state.json
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/public/data ./public/data
COPY --from=build /app/src/conflict ./src/conflict
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "server/citywar-server.ts"]
