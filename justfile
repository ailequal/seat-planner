# Seat planner: every command of the project.
#
# Run `just` to list the recipes. Each recipe runs its work in a container, so
# the only tools needed on the machine are Docker, just, Git and curl.
# `just release` also needs the GitHub CLI.

set shell := ["bash", "-euo", "pipefail", "-c"]

# Runs one command in the development image, rebuilt first when the lockfile
# or the Dockerfile changed.
run := "docker compose run --rm --build dev"

# The end-to-end tests use their own Compose project and a random host port,
# so they never disturb a container started with `just up`.
e2e_compose := "WEB_PORT=0 docker compose --project-name seat-planner-e2e --profile e2e"

hadolint_image := "hadolint/hadolint:v2.17.0@sha256:fcfb13bca1f605f3eb57d6afe57feb3451d1d4cbdfee1d3bdeeb3e7275b0f569"

# List the recipes
default:
    @just --list --unsorted

# Start the development server on http://localhost:5173
dev:
    docker compose up --build --renew-anon-volumes dev

# Build and start the production image on http://localhost:8080
up:
    docker compose up --build --detach --wait web
    @echo "Seat planner is running on http://localhost:8080"

# Stop the containers of this project
down:
    docker compose down --remove-orphans

# Follow the container logs
logs:
    docker compose logs --follow

# Run ESLint, the Prettier check, the check for personal details and the check of the version
lint:
    {{ run }} npm run lint
    scripts/check-home-paths.sh
    scripts/check-version.sh

# Format the code and the Markdown files
format:
    {{ run }} npm run format

# Run the TypeScript compiler without output
typecheck:
    {{ run }} npm run typecheck

# Run the unit tests; extra arguments go to Vitest
test *args:
    {{ run }} npm run test -- {{ args }}

# Run the Playwright tests against the production image; extra arguments go to Playwright
e2e *args:
    #!/usr/bin/env bash
    set -euo pipefail
    trap '{{ e2e_compose }} down --remove-orphans >/dev/null 2>&1' EXIT
    {{ e2e_compose }} up --build --detach --wait web
    {{ e2e_compose }} run --rm --build e2e npx playwright test {{ args }}

# Print how long interactions take with 400 guests and 50 tables
perf:
    #!/usr/bin/env bash
    set -euo pipefail
    trap '{{ e2e_compose }} down --remove-orphans >/dev/null 2>&1' EXIT
    {{ e2e_compose }} up --build --detach --wait web
    {{ e2e_compose }} run --rm --build --env PERF=1 e2e npx playwright test --workers 1

# Take the screenshots of the help again, in every language, into src/assets/help,
# and the picture of a shared link into public
screenshots:
    #!/usr/bin/env bash
    set -euo pipefail
    trap '{{ e2e_compose }} down --remove-orphans >/dev/null 2>&1' EXIT
    {{ e2e_compose }} up --build --detach --wait web
    {{ e2e_compose }} run --rm --build --env SHOTS=1 e2e npx playwright test --workers 1
    rm -rf src/assets/help
    mkdir -p src/assets/help
    cp -R test-results/help/. src/assets/help/
    cp test-results/social/social-preview.png public/social-preview.png
    echo "The screenshots are in src/assets/help"

# Run `docker build --check` and hadolint on the Dockerfile
docker-lint:
    docker build --check .
    docker run --rm --interactive {{ hadolint_image }} < Dockerfile

# Build the production image for the current platform
build:
    docker compose build web

# Start the image of the current platform and check its pages, headers and user
smoke:
    scripts/smoke.sh "linux/$(docker version --format '{{{{.Server.Arch}}')"

# Do the same for both supported platforms, one of them under emulation
smoke-all:
    scripts/smoke.sh linux/arm64
    scripts/smoke.sh linux/amd64

# Run every check: lint, typecheck, test, e2e, docker-lint and smoke
check: lint typecheck test e2e docker-lint smoke

# Build the static files into dist/, as GitHub Pages serves them
site:
    rm -rf dist
    docker buildx build --target site --output type=local,dest=dist .

# Print the changelog entry of a version, for example: just release-notes 0.1.0
release-notes version:
    scripts/release-notes.sh {{ version }}

# Create the tag and the GitHub release of the version in package.json
release:
    scripts/release.sh

# List newer npm packages and base images whose pinned digest changed
outdated:
    -{{ run }} npm outdated
    scripts/outdated-images.sh

# Run an npm command in the development container, for example: just npm install zod
npm *args:
    {{ run }} npm {{ args }}

# Remove the containers, volumes, images and build output of this project
clean:
    docker compose down --volumes --remove-orphans --rmi local
    {{ e2e_compose }} down --volumes --remove-orphans --rmi local
    docker image rm --force seat-planner:smoke-arm64 seat-planner:smoke-amd64 >/dev/null 2>&1 || true
    rm -rf dist test-results playwright-report
