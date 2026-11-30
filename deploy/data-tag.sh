#!/bin/sh
# Data tag for a dumps folder at the current commit.
#
# Usage: data-tag.sh {dumps-dir}
# Prints four lines, ready to append to GITHUB_OUTPUT:
#   data_version=YYYY-MM-DD
#   dumps_sha256=<sha256 of the dump CSVs>
#   hash12=<first 12 hex of sha256(dumps_sha256 + pipeline hash)>
#   tag={data_version}-{hash12}
#
# The gate hash covers the dump CSVs (DATA_VERSION is left out, so a date change alone
# is not new data) plus the committed pipeline source, its data files, server/Cargo.lock
# and deploy/data, so a pipeline or data-image change republishes even when Rebrickable's
# data did not change (D-06).
set -eu

if [ $# -ne 1 ]; then
  echo "usage: data-tag.sh {dumps-dir}" >&2
  exit 2
fi
if [ ! -d "$1" ]; then
  echo "data-tag: $1 is not a directory" >&2
  exit 1
fi
dumps=$(cd "$1" && pwd)
root=$(cd "$(dirname "$0")/.." && pwd)

if [ ! -f "$dumps/DATA_VERSION" ]; then
  echo "data-tag: $dumps/DATA_VERSION is missing" >&2
  exit 1
fi
data_version=$(tr -d '\r\n ' <"$dumps/DATA_VERSION")
case "$data_version" in
  [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
  *)
    echo "data-tag: DATA_VERSION is not YYYY-MM-DD" >&2
    exit 1
    ;;
esac

# `ls` guards against a literal unexpanded glob when there are no CSVs.
if ! ls "$dumps"/*.csv >/dev/null 2>&1; then
  echo "data-tag: $dumps holds no *.csv files" >&2
  exit 1
fi
dumps_sha256=$(cd "$dumps" && LC_ALL=C && export LC_ALL && sha256sum *.csv | sha256sum | cut -d' ' -f1)

cd "$root"
pipe=$(git rev-parse HEAD:server/pipeline/src HEAD:server/pipeline/data HEAD:server/Cargo.lock HEAD:deploy/data | sha256sum | cut -d' ' -f1)
hash12=$(printf '%s%s\n' "$dumps_sha256" "$pipe" | sha256sum | cut -c1-12)

printf 'data_version=%s\n' "$data_version"
printf 'dumps_sha256=%s\n' "$dumps_sha256"
printf 'hash12=%s\n' "$hash12"
printf 'tag=%s-%s\n' "$data_version" "$hash12"
