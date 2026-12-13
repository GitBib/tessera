#!/usr/bin/env bash
set -uo pipefail

if [ -z "${LEAK_PATTERN:-}" ]; then
  echo "LEAK_PATTERN is empty: refusing to pass the leak gate without a pattern" >&2
  exit 2
fi

status=0
grep -E -- "$LEAK_PATTERN" </dev/null >/dev/null || status=$?
if [ "$status" -gt 1 ]; then
  echo "LEAK_PATTERN is not a valid extended regular expression" >&2
  exit 2
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
hits=0

verdict() {
  case "$2" in
    0)
      echo "leak gate: match in $1" >&2
      hits=1
      ;;
    1) ;;
    *)
      echo "leak gate: scanning $1 failed with status $2" >&2
      exit 2
      ;;
  esac
}

run() {
  local label=$1
  shift
  local rc=0
  "$@" >/dev/null || rc=$?
  verdict "$label" "$rc"
}

run "tracked files" git grep -I -i -E -l -e "$LEAK_PATTERN"

git log -p --all --format='%H %an %ae%n%B' >"$work/history" || {
  echo "leak gate: git log failed" >&2
  exit 2
}
run "history" grep -i -E -- "$LEAK_PATTERN" "$work/history"

for archive in "$@"; do
  name=$(basename "$archive")
  dir="$work/archive"
  rm -rf "$dir"
  mkdir "$dir"
  unzip -qq "$archive" -d "$dir" || {
    echo "leak gate: cannot unpack $name" >&2
    exit 2
  }
  run "$name contents" grep -r -I -i -E -l -- "$LEAK_PATTERN" "$dir"
  unzip -Z1 "$archive" >"$work/names" || {
    echo "leak gate: cannot list $name" >&2
    exit 2
  }
  run "$name file names" grep -i -E -- "$LEAK_PATTERN" "$work/names"
done

if [ "$hits" -ne 0 ]; then
  exit 1
fi
echo "leak gate: clean"
