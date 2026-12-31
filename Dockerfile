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
ENV DATABASE_URL=mysql://placeholder:placeholder@127.0.0.1:3306/hp
RUN pnpm install --frozen-lockfile
RUN pnpm build
RUN pnpm --filter @hp/api --legacy deploy --prod /out
RUN set -eu; \
  src=$(find /src/node_modules/.pnpm -type d -path '*/node_modules/.prisma/client' | head -n 1); \
  test -n "$src"; \
  mkdir -p /out/node_modules/.prisma; \
  cp -a "$src" /out/node_modules/.prisma/client
# Eine Query-Engine und eine Schema-Engine bleiben. Der Rest der Prisma-CLI entfällt.
# Source Maps lädt die Laufzeit nicht.
RUN sh /src/docker/prune-prisma.sh /out \
  && find /out -type f -name '*.map' -delete

# Starthelfer: setzt Root nur für den Einstieg, damit bestehende Volumes beschreibbar bleiben.
FROM node:22-bookworm-slim AS init
COPY docker/init.c /tmp/init.c
RUN apt-get update \
  && apt-get install -y --no-install-recommends gcc libc6-dev \
  && gcc -O2 -Wall -Werror -o /init /tmp/init.c \
  && rm -rf /var/lib/apt/lists/*

# Finale Stufe: kein pnpm, kein Quellbaum, keine Dev-Abhängigkeiten.
FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV TZ=Europe/Berlin
ENV HP_CONFIG_EXAMPLE=/opt/hp/config.example.yaml
ENV HP_WEB_ROOT=/opt/hp/web
ENV PUID=1000
ENV PGID=1000
# Dieselben zwei Dateien, die docker/prune-prisma.sh ablegt.
# Der Client nutzt die Query-Engine, `prisma migrate deploy` die Schema-Engine.
ENV PRISMA_QUERY_ENGINE_LIBRARY=/opt/hp/api/prisma-engines/libquery_engine-debian-openssl-3.0.x.so.node
ENV PRISMA_SCHEMA_ENGINE_BINARY=/opt/hp/api/prisma-engines/schema-engine-debian-openssl-3.0.x

RUN apt-get update \
  && apt-get install -y --no-install-recommends tzdata ca-certificates util-linux \
  && rm -rf /var/lib/apt/lists/* \
  && ln -snf /usr/share/zoneinfo/Europe/Berlin /etc/localtime \
  && echo Europe/Berlin > /etc/timezone \
  && rm -rf \
    /usr/local/lib/node_modules/npm \
    /usr/local/lib/node_modules/corepack \
    /opt/yarn-v1.22.22 \
  && rm -f \
    /usr/local/bin/npm \
    /usr/local/bin/npx \
    /usr/local/bin/corepack \
    /usr/local/bin/yarn \
    /usr/local/bin/yarnpkg

WORKDIR /opt/hp/api
COPY --from=build /out/ ./
# Schema und Migrationen liegen nicht in dist. Der Start ruft damit prisma migrate deploy auf.
COPY --from=build /src/apps/api/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=build /src/apps/api/prisma/migrations ./prisma/migrations
RUN test -f node_modules/prisma/build/index.js \
  && test -f node_modules/prisma/build/prisma_schema_build_bg.wasm \
  && test -f prisma-engines/libquery_engine-debian-openssl-3.0.x.so.node \
  && test -x prisma-engines/schema-engine-debian-openssl-3.0.x
COPY --from=build /src/apps/web/dist /opt/hp/web
COPY config/config.example.yaml /opt/hp/config.example.yaml
COPY docker/entrypoint.sh /opt/hp/entrypoint.sh
COPY docker/apply-database-env.mjs /opt/hp/apply-database-env.mjs
COPY --from=init /init /opt/hp/init

RUN chmod 755 /opt/hp/entrypoint.sh \
  && chown root:root /opt/hp/init /opt/hp/entrypoint.sh \
  && chmod 4755 /opt/hp/init \
  && mkdir -p /config /invoices /documents /data /_debug \
  && command -v setpriv >/dev/null

EXPOSE 3000

# Läuft als USER node. /api/health braucht weder Anmeldung noch Datenbank.
HEALTHCHECK --interval=10s --timeout=5s --start-period=40s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# docker exec und der Healthcheck laufen nicht als root. Der Starthelfer holt Root nur für den Einstieg.
USER node

ENTRYPOINT ["/opt/hp/init"]
