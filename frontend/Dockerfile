FROM node:24-alpine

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

EXPOSE 3000

CMD ["npx", "next", "start", "--hostname", "0.0.0.0"]
