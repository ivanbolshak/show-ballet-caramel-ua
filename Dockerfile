# syntax=docker/dockerfile:1
# Образ збирається в CI (GitHub Actions → GHCR). На VPS виконуються лише pull і up -d, див. ADR 0002.

FROM ghcr.io/amacneil/dbmate:2.36.0 AS dbmate
FROM litestream/litestream:0.5.17 AS litestream

FROM node:24.21.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# --ignore-scripts: better-sqlite3 13 везе готові бінарники в prebuilds/, але npm 11.19
# все одно запускає node-gyp rebuild, а в slim-образі немає python і g++. Компілювати нічого не треба.
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:24.21.0-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_URL=sqlite:/data/caramel.db \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# Обидва бінарники статично злінковані, тож працюють на glibc-образі.
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate
COPY --from=litestream /usr/local/bin/litestream /usr/local/bin/litestream
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY migrations ./migrations
COPY litestream.yml /etc/litestream.yml
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
