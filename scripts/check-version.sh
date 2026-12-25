#!/usr/bin/env bash
#
# Fails when the version of the application is not ready to be released:
#
# - package.json and package-lock.json name different versions, or
# - CHANGELOG.md has no section for that version.
#
# The release workflow creates the tag and the release from them after the
# site is deployed. Without this check, a version without a changelog
# section would fail there, with the new version already online.

set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

fail() {
  echo "error: $1" >&2
  exit 1
}

version_of() {
  sed -nE 's/^  "version": "([^"]+)",$/\1/p' "$1" | head -n 1
}

version="$(version_of package.json)"
[ -n "${version}" ] || fail "package.json has no version"

locked="$(version_of package-lock.json)"
[ "${version}" = "${locked}" ] ||
  fail "package.json says ${version} and package-lock.json says ${locked}: run 'just npm install'"

scripts/release-notes.sh "${version}" >/dev/null ||
  fail "CHANGELOG.md has no section for version ${version}"

echo "ok: version ${version} has a changelog section"
