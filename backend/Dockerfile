# SCMS backend (TypeScript + Express + PostgreSQL + MongoDB + Redis)
FROM node:22-alpine

WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@12.18.0 --activate

# Install dependencies (devDeps needed for TypeScript build)
COPY package.json pnpm-lock.yaml* ./
ENV CI=false
ENV PNPM_ENABLE_PRE_POST_SCRIPTS=true
RUN echo "enable-pre-post-scripts=true" > .npmrc
RUN pnpm install --no-frozen-lockfile --ignore-scripts

# Copy application source
COPY . .

# Build TypeScript
RUN pnpm run build

# Set production env after build
ENV NODE_ENV=production

EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=12 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/ready', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "dist/server.js"]
