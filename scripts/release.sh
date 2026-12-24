#!/usr/bin/env bash
#
# Creates the Git tag and the GitHub release of the version in package.json,
# with the changelog entry of that version as the release notes.
#
# It refuses to run unless `main` is checked out, clean and pushed, so a
# release always points at a commit that is on GitHub. It does nothing when
# the release exists already.
#
# Needs the GitHub CLI: https://cli.github.com/

set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

fail() {
  echo "error: $1" >&2
  exit 1
}

command -v gh >/dev/null || fail "the GitHub CLI (gh) is not installed"

version="$(sed -nE 's/^  "version": "([^"]+)",$/\1/p' package.json | head -n 1)"
[ -n "${version}" ] || fail "package.json has no version"
tag="v${version}"

[ "$(git branch --show-current)" = "main" ] || fail "check out main first"
[ -z "$(git status --porcelain)" ] || fail "commit or discard your changes first"

git fetch --quiet origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] ||
  fail "main differs from origin/main, push or pull first"

if gh release view "${tag}" >/dev/null 2>&1; then
  echo "Release ${tag} exists already. Nothing to do."
  exit 0
fi

notes="$(scripts/release-notes.sh "${version}")"

echo "==> Creating the tag and the release ${tag}"
gh release create "${tag}" \
  --target "$(git rev-parse HEAD)" \
  --title "${version}" \
  --notes "${notes}"
