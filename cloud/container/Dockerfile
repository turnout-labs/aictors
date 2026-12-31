# The build context is the repository root (cloud/wrangler.jsonc).
FROM node:24-trixie-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY src ./src
COPY cloud/container ./cloud/container
RUN pnpm exec esbuild cloud/container/main.ts --bundle --platform=node --format=esm \
      --external:playwright-core --outfile=/out/main.mjs \
  && mkdir -p /out/node_modules \
  && cp -rL node_modules/playwright-core /out/node_modules/playwright-core

FROM node:24-trixie-slim
WORKDIR /app
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/browsers
COPY --from=build /out ./
RUN node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/*
USER node
EXPOSE 8080
CMD ["node", "main.mjs"]
