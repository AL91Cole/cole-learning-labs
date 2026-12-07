# Reviewed upstream image digests. Refresh deliberately with dependency checks.
FROM docker:29-cli@sha256:4e60c31615e83523afbb59773b25d055c0da9edcd5f80a4c6a6eebad49de1a25 AS dockercli
# Build stage: node-pty is a native dependency, so its reviewed install/build
# scripts need a compiler. The compiler stays in this stage.
FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
RUN node -e "require('node-pty')"

# Runtime stage: the same base image, without compilers or build tools.
FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c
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
