FROM mirror.gcr.io/library/node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM mirror.gcr.io/library/node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG APP_VERSION=dev
# Each deploy gets its own id: a page from an older deploy reloads instead of failing (version skew).
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_DEPLOYMENT_ID=$APP_VERSION
RUN npm run build

FROM mirror.gcr.io/library/node:24-alpine AS run
ARG APP_VERSION=dev
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 HOSTNAME=0.0.0.0 APP_VERSION=$APP_VERSION
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 8080
CMD ["node", "server.js"]
