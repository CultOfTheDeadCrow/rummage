#!/usr/bin/env bash
# Tests for data-alias.sh against a fake `docker` on PATH: a directory of "tag -> digest" files
# stands in for the registry, and every command is logged. No network.
set -u

cd "$(dirname "$0")"

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

BIN=$(mktemp -d)
REG="$BIN/registry"
LOG="$BIN/docker.log"
mkdir "$REG"
trap 'rm -rf "$BIN"' EXIT

cat >"$BIN/docker" <<'EOF'
#!/usr/bin/env bash
echo "docker $*" >>"$DOCKER_LOG"
[ "$1 $2" = "buildx imagetools" ] || exit 1
case "$3" in
  inspect)
    f="$FAKE_REGISTRY/${4##*:}"
    [ -f "$f" ] || exit 1
    printf '{"digest":"%s"}\n' "$(cat "$f")" ;;
  create)
    # create --prefer-index=false -t IMAGE:alias IMAGE:source
    dst="${6##*:}"
    src="${7##*:}"
    [ -f "$FAKE_REGISTRY/$src" ] || exit 1
    cp "$FAKE_REGISTRY/$src" "$FAKE_REGISTRY/$dst" ;;
  *) exit 1 ;;
esac
EOF
chmod +x "$BIN/docker"

alias_run() {
  PATH="$BIN:$PATH" DOCKER_LOG="$LOG" FAKE_REGISTRY="$REG" bash data-alias.sh "$@"
}
digest_of() { cat "$REG/$1" 2>/dev/null || true; }

A=2026-11-28-aaaaaaaaaaaa
B=2026-11-29-bbbbbbbbbbbb
C=2026-11-30-cccccccccccc
echo sha256:aaa >"$REG/$A"
echo sha256:bbb >"$REG/$B"
echo sha256:ccc >"$REG/$C"

# First promotion: no production alias yet, so no production-prev is made.
alias_run mark-next "$A" >/dev/null || fail "mark-next failed"
[ "$(digest_of production-next)" = sha256:aaa ] || fail "production-next did not follow the tag"
[ -z "$(digest_of production)" ] || fail "mark-next moved production"
alias_run promote "$A" >/dev/null || fail "first promote failed"
[ "$(digest_of production)" = sha256:aaa ] || fail "production not on A"
[ -z "$(digest_of production-prev)" ] || fail "first promote invented a production-prev"
echo "ok first promote"

# Nothing to roll back to yet.
if alias_run rollback-check "$A" >/dev/null 2>&1; then fail "rollback-check passed with no production-prev"; fi
echo "ok no rollback target before a second promote"

# Second promotion: production moves to B, A becomes the rollback target. The production alias
# is untouched until promote runs.
alias_run mark-next "$B" >/dev/null || fail "mark-next B failed"
[ "$(digest_of production)" = sha256:aaa ] || fail "mark-next moved production before the deploy was verified"
alias_run promote "$B" >/dev/null || fail "second promote failed"
[ "$(digest_of production)" = sha256:bbb ] || fail "production not on B"
[ "$(digest_of production-prev)" = sha256:aaa ] || fail "production-prev not on A"
echo "ok second promote keeps the previous version as the rollback target"

# Rollback target is accepted, anything else is refused.
alias_run rollback-check "$A" >/dev/null || fail "rollback-check refused the previous version"
if alias_run rollback-check "$C" >/dev/null 2>&1; then fail "rollback-check accepted a tag that was never on production"; fi
if alias_run rollback-check 2026-01-01-000000000000 >/dev/null 2>&1; then fail "rollback-check accepted a tag that does not exist"; fi
echo "ok rollback-check accepts only production-prev"

# Rolling back swaps them, so the rolled-back version can be rolled forward again.
alias_run mark-next "$A" >/dev/null && alias_run promote "$A" >/dev/null || fail "rollback promote failed"
[ "$(digest_of production)" = sha256:aaa ] || fail "production not back on A"
[ "$(digest_of production-prev)" = sha256:bbb ] || fail "production-prev not on B after rollback"
echo "ok rollback swaps production and production-prev"

# Promoting what production already serves leaves production-prev alone.
alias_run promote "$A" >/dev/null || fail "re-promote failed"
[ "$(digest_of production-prev)" = sha256:bbb ] || fail "re-promoting the running tag overwrote production-prev"
echo "ok re-promote is idempotent"

for bad in latest sha-abc1234 '2026-11-30-XYZ' '2026-11-30-cccccccccccc;x' ''; do
  if alias_run promote "$bad" >/dev/null 2>&1; then fail "accepted tag '$bad'"; fi
done
if alias_run frobnicate "$A" >/dev/null 2>&1; then fail "accepted an unknown command"; fi
if alias_run promote >/dev/null 2>&1; then fail "accepted a missing tag"; fi
echo "ok bad input rejected"

echo "data-alias tests ok"
