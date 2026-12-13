#!/usr/bin/env bash
set -euo pipefail

zip=$1
xpi=$2
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/built" "$work/signed"
unzip -qq "$zip" -d "$work/built"
unzip -qq "$xpi" -d "$work/signed"
test -f "$work/signed/META-INF/mozilla.rsa" || test -f "$work/signed/META-INF/cose.sig"
rm -rf "$work/signed/META-INF"
diff -r "$work/built" "$work/signed"
echo "signed xpi matches the built zip file for file"
