#!/usr/bin/env bash
#
# Fails when a tracked file contains a path inside someone's home directory,
# such as a macOS or Linux user folder. Those paths leak a personal detail and
# work on one machine only.
#
# The home folders of the container users `node` and `pwuser` are allowed.

set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

pattern='/(Users|home)/[A-Za-z0-9._-]+'
allowed='/home/(node|pwuser)([^A-Za-z0-9._-]|$)'

# `git grep` exits with 1 when nothing matches, which is the good case here.
matches="$(git grep --cached -nIE "${pattern}" -- . ':!package-lock.json' | grep -vE "${allowed}" || true)"

if [ -n "${matches}" ]; then
  echo "error: tracked files contain a home directory path:" >&2
  echo "${matches}" >&2
  exit 1
fi

echo "ok: no home directory path in tracked files"
