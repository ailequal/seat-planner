#!/usr/bin/env bash
#
# Prints the changelog entry of one version: the lines between its heading
# and the next version heading, without the link definitions at the bottom.
#
# Usage: scripts/release-notes.sh <version>     for example: scripts/release-notes.sh 0.1.0

set -euo pipefail

version="${1:?usage: release-notes.sh <version>}"

cd "$(git rev-parse --show-toplevel)"

notes="$(awk -v heading="## [${version}]" '
  index($0, heading) == 1 { inside = 1; next }
  inside && /^## \[/ { exit }
  inside && /^\[[^]]+\]: / { exit }
  inside { print }
' CHANGELOG.md | sed -e '/./,$!d' | sed -e ':a' -e '/^\n*$/{$d;N;ba' -e '}')"

if [ -z "${notes}" ]; then
  echo "error: CHANGELOG.md has no entry for version ${version}" >&2
  exit 1
fi

printf '%s\n' "${notes}"
