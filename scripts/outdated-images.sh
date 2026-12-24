#!/usr/bin/env bash
#
# Compares the digest pinned in the Dockerfile for each base image with the
# digest its tag has in the registry today. A difference means the publisher
# rebuilt the image, usually for security fixes.
#
# It does not look for newer version tags. Check those on the registry page.

set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

status=0
while IFS= read -r reference; do
  image="${reference%@*}"
  pinned="${reference#*@}"
  current="$(docker buildx imagetools inspect "${image}" --format '{{.Manifest.Digest}}')"
  if [ "${current}" = "${pinned}" ]; then
    echo "current   ${image}"
  else
    echo "outdated  ${image}"
    echo "          pinned ${pinned}"
    echo "          now    ${current}"
    status=1
  fi
done < <(sed -nE 's/^ARG [A-Z_]+_IMAGE=(.+@sha256:[0-9a-f]+)$/\1/p' Dockerfile)

exit "${status}"
