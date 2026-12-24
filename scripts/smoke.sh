#!/usr/bin/env bash
#
# Builds the production image for one platform, starts it and checks that it
# answers. A platform counts as supported only when this passes.
#
# Usage: scripts/smoke.sh <os/arch>     for example: scripts/smoke.sh linux/arm64

set -euo pipefail

platform="${1:?usage: smoke.sh <os/arch>}"
arch="${platform#*/}"
tag="seat-planner:smoke-${arch}"

echo "==> Building the production image for ${platform}"
docker buildx build --platform "${platform}" --target runtime --load --tag "${tag}" .

built_arch="$(docker image inspect "${tag}" --format '{{.Architecture}}')"
if [ "${built_arch}" != "${arch}" ]; then
  echo "error: the image is ${built_arch}, expected ${arch}" >&2
  exit 1
fi

echo "==> Starting it with a read-only file system"
container="$(docker run --detach --rm --platform "${platform}" \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
  --publish 127.0.0.1::8080 "${tag}")"
trap 'docker stop "${container}" >/dev/null' EXIT

port="$(docker port "${container}" 8080/tcp | head -n 1 | sed 's/.*://')"
base="http://127.0.0.1:${port}"

ready=""
for _ in $(seq 1 30); do
  if curl --fail --silent --output /dev/null "${base}/healthz"; then
    ready="yes"
    break
  fi
  sleep 1
done
if [ -z "${ready}" ]; then
  echo "error: ${base}/healthz did not answer within 30 seconds" >&2
  docker logs "${container}" >&2
  exit 1
fi

# The application must load at the root and under the GitHub Pages path.
for path in / /seat-planner/; do
  body="$(curl --fail --silent --show-error "${base}${path}")"
  case "${body}" in
    *'<div id="root">'*) echo "ok ${path}" ;;
    *)
      echo "error: ${base}${path} did not return the application page" >&2
      exit 1
      ;;
  esac
done

# The headers that keep the application out of another site's frame.
headers="$(curl --fail --silent --show-error --head "${base}/")"
for header in "x-frame-options: DENY" "x-content-type-options: nosniff"; do
  if ! printf '%s' "${headers}" | grep -qi "^${header}"; then
    echo "error: ${base}/ does not send the header ${header}" >&2
    exit 1
  fi
done
echo "ok headers"

user="$(docker exec "${container}" id -u)"
if [ "${user}" = "0" ]; then
  echo "error: the container runs as root" >&2
  exit 1
fi

echo "==> ${platform} passed (${built_arch}, user ${user})"
