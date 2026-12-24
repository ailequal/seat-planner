#!/usr/bin/env bash
#
# Creates the Git tag and the GitHub release of the version in package.json,
# with the changelog entry of that version as the release notes.
#
# The release workflow runs it after every merge to `main`. It does nothing
# when the release exists already, which is the case for every merge that
# does not change the version.
#
# On GitHub it also does nothing unless the commit itself changed the
# version, so a tag always points at the commit that set it.
#
# On a development machine it refuses to run unless `main` is checked out,
# clean and pushed, so a release always points at a commit that is on
# GitHub. On GitHub Actions the commit comes from GitHub, so those checks
# are skipped.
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

if [ "${GITHUB_ACTIONS:-}" != "true" ]; then
  [ "$(git branch --show-current)" = "main" ] || fail "check out main first"
  [ -z "$(git status --porcelain)" ] || fail "commit or discard your changes first"

  git fetch --quiet origin main
  [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] ||
    fail "main differs from origin/main, push or pull first"
fi

if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
  # On GitHub the tag must point at the commit that set the version. If the
  # run of that commit failed and a later commit reached this step, tagging
  # it would put later changes into the release. Such a release is made by
  # running the failed run again.
  previous="$(git show HEAD~1:package.json 2>/dev/null |
    sed -nE 's/^  "version": "([^"]+)",$/\1/p' | head -n 1 || true)"
  if [ "${previous}" = "${version}" ]; then
    echo "This commit does not change the version (${version}). Nothing to do."
    exit 0
  fi
fi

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
