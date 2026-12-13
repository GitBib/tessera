#!/usr/bin/env bash
set -euo pipefail

zip=$1
xpi=$2
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/built" "$work/signed"
unzip -qq "$zip" -d "$work/built"
unzip -qq "$xpi" -d "$work/signed"
test -f "$work/signed/META-INF/mozilla.rsa" || test -f "$work/signed/META-INF/cose.sig" || {
  echo "the xpi carries no Mozilla signature" >&2
  exit 1
}
rm -rf "$work/signed/META-INF"
node -e '
  const fs = require("fs");
  const [built, signed] = process.argv.slice(1).map((file) => JSON.stringify(JSON.parse(fs.readFileSync(file, "utf8"))));
  if (built !== signed) {
    console.error("manifest.json differs between the built zip and the signed xpi");
    process.exit(1);
  }
' "$work/built/manifest.json" "$work/signed/manifest.json"
rm "$work/built/manifest.json" "$work/signed/manifest.json"
diff -r "$work/built" "$work/signed"
echo "signed xpi matches the built zip: same files, same manifest data"
