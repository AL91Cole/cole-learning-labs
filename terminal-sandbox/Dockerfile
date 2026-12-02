# Reviewed upstream image digests. Refresh deliberately with dependency checks.
FROM docker:29-cli@sha256:6fae2214c3121a28d5aa639d09032f61310b7c9c75ffbad1025f261a1b621800 AS dockercli
# Build stage: node-pty is a native dependency, so its reviewed install/build
# scripts need a compiler. The compiler stays in this stage.
FROM node:25-bookworm-slim@sha256:81db02c4b671288a03915da9534dbd54f96d0e7c24d80ccc54f5b36b2e684370 AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
RUN node -e "require('node-pty')"

# Runtime stage: the same base image, without compilers or build tools.
FROM node:25-bookworm-slim@sha256:81db02c4b671288a03915da9534dbd54f96d0e7c24d80ccc54f5b36b2e684370
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /app
COPY package.json package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
# The native module must load on the image that runs it.
RUN node -e "require('node-pty')"
COPY server.js cloud-sandboxes.js controller-state.js generated-labs.js linux-labs.js cyber-labs.js online-steps.js ./
# Checks online labs on Docker Cloud before LAB_INTERNET is turned on (see README).
COPY scripts/check-online-labs.mjs ./scripts/
COPY public ./public
# Sample lab seed written into each Docker Cloud Sandbox at start (SANDBOX_SEED_DIRS).
COPY sandbox-seed ./sandbox-seed
# CONTROLLER_STATE_FILE lives on a volume mounted here; a new named volume takes this ownership.
RUN mkdir /state && chown node:node /state
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 SANDBOX_ENABLED=false
EXPOSE 8080
CMD ["node", "server.js"]
