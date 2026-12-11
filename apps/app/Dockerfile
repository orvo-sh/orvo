FROM node:22-alpine AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable

WORKDIR /repo

FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/app/package.json apps/app/package.json
COPY packages/analytics/package.json packages/analytics/package.json
COPY packages/cache/package.json packages/cache/package.json
COPY packages/components/package.json packages/components/package.json
COPY packages/clickhouse/package.json packages/clickhouse/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/encryption/package.json packages/encryption/package.json
COPY packages/eslint-config/package.json packages/eslint-config/package.json
COPY packages/logger/package.json packages/logger/package.json
COPY packages/storage/package.json packages/storage/package.json
COPY packages/typescript-config/package.json packages/typescript-config/package.json
COPY packages/utils/package.json packages/utils/package.json

RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build

COPY . .

RUN pnpm --filter @repo/components exec svelte-kit sync
RUN pnpm --filter app build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm --ignore-scripts --filter app deploy --prod /out/app \
  && cp apps/app/package.json /out/app/package.json \
  && cp -R apps/app/build /out/app/build

FROM base AS runner

ARG ORVO_BUILD_SHA
ENV ORVO_BUILD_SHA=$ORVO_BUILD_SHA

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV BODY_SIZE_LIMIT=100M

COPY --from=build /out/app /app

WORKDIR /app

EXPOSE 3000

CMD ["node", "build"]
