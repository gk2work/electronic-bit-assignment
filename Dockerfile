FROM node:26-bookworm-slim AS build
WORKDIR /srv/crm
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app app
COPY lib lib
COPY next.config.mjs tsconfig.json instrumentation.ts ./
RUN npm run build && npm prune --omit=dev --no-audit
FROM node:26-bookworm-slim
WORKDIR /srv/crm
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 EB_CONTAINER=1
COPY --from=build /srv/crm ./
RUN mkdir -p data .next/cache && chown -R node:node data .next/cache
USER node
EXPOSE 3000
CMD ["sh","-c","node --import tsx lib/migrate.ts && exec node node_modules/next/dist/bin/next start -H 0.0.0.0"]
