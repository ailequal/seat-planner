#!/usr/bin/env bash
#
# Fails when a tracked file contains a personal detail:
#
# - A path inside someone's home directory, such as a macOS or Linux user
#   folder. It also works on one machine only. The home folder of the
#   container user `node` is allowed.
# - An email address. Addresses of the reserved example domains and
#   `noreply` addresses are allowed.

set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

pattern='/(Users|home)/[A-Za-z0-9._-]+'
allowed='/home/node([^A-Za-z0-9._-]|$)'

# `git grep` exits with 1 when nothing matches, which is the good case here.
matches="$(git grep --cached -nIE "${pattern}" -- . ':!package-lock.json' | grep -vE "${allowed}" || true)"

if [ -n "${matches}" ]; then
  echo "error: tracked files contain a home directory path:" >&2
  echo "${matches}" >&2
  exit 1
fi

email='[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}'
allowed_email='@(example\.(test|com|org|net)|[A-Za-z0-9.-]*noreply[A-Za-z0-9.-]*)([^A-Za-z0-9.-]|$)'

# Only the addresses are looked at, so an allowed one on the same line does
# not hide another.
addresses="$(git grep --cached -nIoE "${email}" -- . ':!package-lock.json' | grep -vE "${allowed_email}" || true)"

if [ -n "${addresses}" ]; then
  echo "error: tracked files contain an email address:" >&2
  echo "${addresses}" >&2
  exit 1
fi

echo "ok: no home directory path and no email address in tracked files"
