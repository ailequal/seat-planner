# syntax=docker/dockerfile:1

# Base images, pinned by version and digest. `just outdated` reports a digest
# that changed in the registry.
ARG NODE_IMAGE=node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
ARG PLAYWRIGHT_IMAGE=mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199

# --- deps: the locked dependencies ------------------------------------------
# Runs on the platform of the machine that builds. The build output is static
# files, which are the same for every target architecture.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS deps
RUN mkdir /app && chown node:node /app
WORKDIR /app
USER node
COPY --chown=node:node package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 \
    npm ci

# --- dev: development server, lint, type check and unit tests ----------------
FROM deps AS dev
COPY --chown=node:node . .
EXPOSE 5173
CMD ["npm", "run", "dev"]

# --- build: the static files --------------------------------------------------
FROM deps AS build
COPY --chown=node:node . .
RUN npm run build

# --- site: only the static files, exported by `just site` ----------------------
FROM scratch AS site
COPY --from=build /app/dist /

# --- e2e: Playwright with its browsers ----------------------------------------
FROM ${PLAYWRIGHT_IMAGE} AS e2e
WORKDIR /e2e
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci
COPY playwright.config.ts ./
# The tests read the texts of each language, so they name a button as the
# screen does and no translation is typed twice.
COPY src/locales ./src/locales
COPY e2e ./e2e
CMD ["npx", "playwright", "test"]

# --- runtime: nginx serving the static files as a non-root user ---------------
# Last stage, so a plain `docker build .` produces the production image.
FROM ${NGINX_IMAGE} AS runtime
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
