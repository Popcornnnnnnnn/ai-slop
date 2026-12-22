#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "Running unit tests..."
node --test tests/ai-slop.test.mjs

echo "Checking JS syntax..."
find . -maxdepth 3 -name '*.js' -not -path './dist/*' -not -path './.git/*' -print0 | xargs -0 -n1 node --check

echo "Verifying CWS / Edge / Safari manifest constraints & 128x128 icon..."
node -e "
  const fs = require('fs');
  const m = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
  if (m.default_locale !== 'en' || m.name !== '__MSG_name__' || m.description !== '__MSG_description__' || m.action.default_title !== '__MSG_title__') throw new Error('Expected localized manifest');
  for (const locale of ['en', 'zh_CN', 'zh_TW']) {
    const path = '_locales/' + locale + '/messages.json';
    const messages = JSON.parse(fs.readFileSync(path, 'utf8'));
    if (messages.name.message !== 'SlopStamp' || !messages.title.message || !messages.description.message || messages.description.message.length > 112) throw new Error('Invalid store metadata: ' + locale);
    if (!fs.readFileSync(path).equals(fs.readFileSync('safari/SlopStamp/SlopStamp Extension/Resources/' + path))) throw new Error('Safari locale mismatch: ' + locale);
  }
  const safariPath = 'safari/SlopStamp/SlopStamp Extension/Resources/manifest.json';
  if (fs.existsSync(safariPath)) {
    const sm = JSON.parse(fs.readFileSync(safariPath, 'utf8'));
    if (sm.version !== m.version) throw new Error('Safari manifest version mismatch: ' + sm.version + ' vs ' + m.version);
    if (sm.description !== m.description || sm.default_locale !== m.default_locale) throw new Error('Safari locale mismatch');
  }
  const icon128 = fs.readFileSync('icons/icon128.png');
  const w = icon128.readUInt32BE(16);
  const h = icon128.readUInt32BE(20);
  if (w !== 128 || h !== 128) throw new Error('icon128.png must be 128x128, got ' + w + 'x' + h);
  console.log('Store manifest check OK: version=' + m.version + ', localized descriptions <= 112, icon128=' + w + 'x' + h);
"

VERSION="$(node -e "console.log(JSON.parse(require('fs').readFileSync('manifest.json','utf8')).version)")"
OUT_DIR="$ROOT_DIR/dist"
OUT_ZIP="$OUT_DIR/slopstamp-v${VERSION}.zip"
FIREFOX_ZIP="$OUT_DIR/slopstamp-firefox-v${VERSION}.zip"
STORE_ASSETS_DIR="$OUT_DIR/store-assets"
mkdir -p "$OUT_DIR" "$STORE_ASSETS_DIR"

STAGE_DIR="$(mktemp -d)"
FIREFOX_STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR" "$FIREFOX_STAGE_DIR"' EXIT

for item in manifest.json background.js popup.html popup.js LICENSE core channels icons _locales; do
  cp -R "$ROOT_DIR/$item" "$STAGE_DIR/$item"
  cp -R "$ROOT_DIR/$item" "$FIREFOX_STAGE_DIR/$item"
done

# Generate Firefox AMO MV3 manifest (gecko ID, mandatory data_collection_permissions, module event page)
node -e "
  const fs = require('fs');
  const p = process.argv[1];
  const m = JSON.parse(fs.readFileSync(p, 'utf8'));
  m.background = {
    scripts: ['background.js'],
    type: 'module'
  };
  m.browser_specific_settings = {
    gecko: {
      id: 'slopstamp@popcornnn.xyz',
      strict_min_version: '142.0',
      data_collection_permissions: {
        required: ['websiteContent']
      }
    }
  };
  fs.writeFileSync(p, JSON.stringify(m, null, 2) + '\n', 'utf8');
" "$FIREFOX_STAGE_DIR/manifest.json"

for dir in "$STAGE_DIR" "$FIREFOX_STAGE_DIR"; do
  find "$dir" -name '.DS_Store' -delete

  if find "$dir" -name 'local-config*' | grep -q .; then
    echo "ERROR: local-config file found in staged build!" >&2
    exit 1
  fi

  if grep -rqE 'AIza[0-9A-Za-z_-]{20,}' "$dir"; then
    echo "ERROR: API key literal detected in staged build!" >&2
    exit 1
  fi
done

rm -f "$OUT_ZIP" "$FIREFOX_ZIP"
(
  cd "$STAGE_DIR"
  zip -rq "$OUT_ZIP" .
)
(
  cd "$FIREFOX_STAGE_DIR"
  zip -rq "$FIREFOX_ZIP" .
)

# Generate crisp 300x300 Edge Add-ons store icon if assets/project-logo-256.png exists
if command -v sips >/dev/null 2>&1 && [ -f "$ROOT_DIR/assets/project-logo-256.png" ]; then
  sips -z 300 300 "$ROOT_DIR/assets/project-logo-256.png" --out "$STORE_ASSETS_DIR/edge-logo-300.png" >/dev/null
fi

echo "Built $OUT_ZIP (Chrome / Edge / Opera)"
unzip -l "$OUT_ZIP"
shasum -a 256 "$OUT_ZIP"

echo "Built $FIREFOX_ZIP (Firefox AMO)"
unzip -l "$FIREFOX_ZIP"
shasum -a 256 "$FIREFOX_ZIP"
