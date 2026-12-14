# Stage 1: Build
FROM node:24-alpine AS builder

WORKDIR /app

RUN npm install -g pnpm@12.18.0

ENV PNPM_VERIFY_DEPS_BEFORE_RUN=false

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY frontend/package.json ./frontend/package.json
COPY packages/schemas/package.json ./packages/schemas/package.json

RUN pnpm install --node-linker=hoisted

COPY frontend ./frontend
COPY packages/schemas ./packages/schemas

ENV GATEWAY_URL=http://backend:4000
WORKDIR /app/frontend
RUN npx next build

# Stage 2: Runtime
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PNPM_VERIFY_DEPS_BEFORE_RUN=false
ENV GATEWAY_URL=http://backend:4000

RUN npm install -g pnpm@12.18.0

COPY --from=builder /app/frontend/.next ./frontend/.next
COPY --from=builder /app/frontend/package.json ./frontend/package.json
COPY --from=builder /app/frontend/next.config.ts ./frontend/next.config.ts
COPY --from=builder /app/frontend/public ./frontend/public
COPY --from=builder /app/node_modules ./frontend/node_modules

WORKDIR /app/frontend
# next start writes its image cache here
RUN mkdir -p .next/cache && chown -R node:node .next/cache
USER node

EXPOSE 3000

CMD ["node_modules/.bin/next", "start", "--hostname", "0.0.0.0"]