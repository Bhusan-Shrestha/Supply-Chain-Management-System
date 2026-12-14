# Stage 1: Build
FROM node:22-alpine AS builder

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@12.18.0 --activate

ENV CI=false
ENV PNPM_ENABLE_PRE_POST_SCRIPTS=true
RUN echo "enable-pre-post-scripts=true" > .npmrc

# Install workspace dependencies (root lockfile + backend package manifest)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY backend/package.json ./backend/package.json
COPY packages/schemas/package.json ./packages/schemas/package.json

RUN pnpm install --no-frozen-lockfile --ignore-scripts

# Copy source for workspace packages needed by backend
COPY backend ./backend
COPY packages/schemas ./packages/schemas

WORKDIR /app/backend
RUN pnpm run build

# Stage 2: Runtime
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

RUN corepack enable && corepack prepare pnpm@12.18.0 --activate

# pnpm store (root node_modules) provides the .pnpm content-addressable store.
# backend/node_modules holds symlinks to each direct dependency (e.g. dotenv).
# Those symlinks use relative paths like ../../node_modules/.pnpm/... which
# resolve correctly because root node_modules lives at /app/node_modules.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/backend/package.json ./backend/package.json
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/migrations ./backend/migrations

WORKDIR /app/backend
COPY --from=builder /app/backend/node_modules ./node_modules

EXPOSE 4000
USER node

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=12 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/ready', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "dist/server.js"]
