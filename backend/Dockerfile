
# syntax=docker/dockerfile:1

# ---------- Stage 1: deps ----------
FROM node:22-alpine3.24 AS deps

WORKDIR /app

COPY package.json package-lock.json* ./

RUN npm ci --omit=dev --ignore-scripts


# ---------- Stage 2: runtime ----------
FROM node:22-alpine3.24 AS runtime

# Apply available Alpine security updates
RUN apk upgrade --no-cache

# Remove npm and npx (not required at runtime)
RUN rm -rf /usr/local/lib/node_modules/npm \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx

# Create a dedicated non-root user/group
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src

RUN chown -R appuser:appgroup /app

USER appuser

EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD ["node", "src/healthcheck.js"]

CMD ["node", "src/server.js"]
