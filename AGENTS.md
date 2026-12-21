SlopStamp flags spam and likely AI content on Xiaohongshu, Bilibili and X.

- No standalone verify command. Run `node --test tests/ai-slop.test.mjs`.
- `bash scripts/package-release.sh` runs tests and syntax checks, reads the version from `manifest.json`, and builds Chromium and Firefox ZIPs.
- Keep all `local-config*` files out of the archives. Local rules must work without API keys.
- Safari has a separate Xcode project under `safari/SlopStamp/`.
