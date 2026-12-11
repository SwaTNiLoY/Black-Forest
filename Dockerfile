# --- build stage: compile client + bundle server
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
RUN npm ci
RUN npm -w @bf/client run build && npm -w @bf/server run build

# --- runtime stage: server bundle + static client
FROM node:22-alpine
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/packages/server/package.json ./packages/server/package.json
RUN npm ci --omit=dev -w @bf/server --include-workspace-root=false 2>/dev/null || npm install --omit=dev --prefix packages/server express socket.io cors
COPY --from=build /app/packages/server/dist ./packages/server/dist
COPY --from=build /app/packages/client/dist ./packages/client/dist
WORKDIR /app/packages/server
EXPOSE 3001
VOLUME /data
ENV DATA_DIR=/data
CMD ["node", "dist/server.mjs"]
