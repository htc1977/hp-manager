# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"
# Postinstall von @prisma/engines lädt die Engine dieses Basis-Images.
# Der Generator in schema.prisma setzt denselben binaryTargets-Wert zusätzlich zu native.
ENV PRISMA_CLI_BINARY_TARGETS=debian-openssl-3.0.x

RUN corepack enable && corepack prepare pnpm@10.33.4 --activate

WORKDIR /src
COPY . .
ENV DATABASE_URL=mysql://placeholder:placeholder@127.0.0.1:3306/onex
RUN pnpm install --frozen-lockfile
RUN pnpm build
RUN pnpm --filter @onex/api --legacy deploy --prod /out
RUN set -eu; \
  src=$(find /src/node_modules/.pnpm -type d -path '*/node_modules/.prisma/client' | head -n 1); \
  test -n "$src"; \
  mkdir -p /out/node_modules/.prisma; \
  cp -a "$src" /out/node_modules/.prisma/client
# Eine Query-Engine und eine Schema-Engine bleiben. Der Rest der Prisma-CLI entfällt.
RUN sh /src/docker/prune-prisma.sh /out

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV TZ=Europe/Berlin
ENV ONEX_CONFIG_EXAMPLE=/opt/onex/config.example.yaml
ENV ONEX_WEB_ROOT=/opt/onex/web
# Dieselben zwei Dateien, die docker/prune-prisma.sh ablegt.
# Der Client nutzt die Query-Engine, `prisma migrate deploy` die Schema-Engine.
ENV PRISMA_QUERY_ENGINE_LIBRARY=/opt/onex/api/prisma-engines/libquery_engine-debian-openssl-3.0.x.so.node
ENV PRISMA_SCHEMA_ENGINE_BINARY=/opt/onex/api/prisma-engines/schema-engine-debian-openssl-3.0.x

RUN apt-get update \
  && apt-get install -y --no-install-recommends tzdata ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && ln -snf /usr/share/zoneinfo/Europe/Berlin /etc/localtime \
  && echo Europe/Berlin > /etc/timezone

WORKDIR /opt/onex/api
COPY --from=build /out/ ./
# Schema und Migrationen liegen nicht in dist. Der Start ruft damit prisma migrate deploy auf.
COPY --from=build /src/apps/api/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=build /src/apps/api/prisma/migrations ./prisma/migrations
RUN test -f node_modules/prisma/build/index.js \
  && test -f node_modules/prisma/build/prisma_schema_build_bg.wasm \
  && test -f prisma-engines/libquery_engine-debian-openssl-3.0.x.so.node \
  && test -x prisma-engines/schema-engine-debian-openssl-3.0.x
COPY --from=build /src/apps/web/dist /opt/onex/web
COPY config/config.example.yaml /opt/onex/config.example.yaml
COPY docker/entrypoint.sh /opt/onex/entrypoint.sh

RUN chmod +x /opt/onex/entrypoint.sh \
  && mkdir -p /config /invoices /documents /data

EXPOSE 3000

ENTRYPOINT ["/opt/onex/entrypoint.sh"]
