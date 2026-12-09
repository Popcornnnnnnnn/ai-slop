#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "Running unit tests..."
node --test tests/ai-slop.test.mjs

echo "Checking JS syntax..."
find . -maxdepth 3 -name '*.js' -not -path './dist/*' -not -path './.git/*' -print0 | xargs -0 -n1 node --check

VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('manifest.json','utf8')).version)")"
OUT_DIR="$ROOT_DIR/dist"
OUT_ZIP="$OUT_DIR/ai-slop-v${VERSION}.zip"
mkdir -p "$OUT_DIR"

STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR"' EXIT

for item in manifest.json background.js popup.html popup.js LICENSE core channels icons; do
  cp -R "$ROOT_DIR/$item" "$STAGE_DIR/$item"
done

find "$STAGE_DIR" -name '.DS_Store' -delete

if find "$STAGE_DIR" -name 'local-config*' | grep -q .; then
  echo "ERROR: local-config file found in staged build!" >&2
  exit 1
fi

if grep -rnE 'AIza[0-9A-Za-z_-]{20,}' "$STAGE_DIR"; then
  echo "ERROR: API key literal detected in staged build!" >&2
  exit 1
fi

rm -f "$OUT_ZIP"
(
  cd "$STAGE_DIR"
  zip -rq "$OUT_ZIP" .
)

echo "Built $OUT_ZIP"
unzip -l "$OUT_ZIP"
shasum -a 256 "$OUT_ZIP"
