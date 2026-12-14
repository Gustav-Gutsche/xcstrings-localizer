#!/usr/bin/env bash
set -euo pipefail
MODE="${1:-run}"
case "$MODE" in
  run|--debug|--logs|--telemetry|--verify|--build-only) ;;
  *) echo "usage: $0 [--debug|--logs|--telemetry|--verify|--build-only]" >&2; exit 2 ;;
esac
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_BUNDLE="$ROOT_DIR/src-tauri/target/release/bundle/macos/XCStrings Localizer.app"
cd "$ROOT_DIR"
if [[ "$MODE" != --build-only ]]; then
  pkill -f "^${APP_BUNDLE}/Contents/MacOS/app([[:space:]]|$)" 2>/dev/null || true
fi
npm run tauri:build -- --bundles app --config '{"build":{"beforeBuildCommand":"npm run build"}}' -- --locked
SOURCE_COMMIT="$(git rev-parse HEAD)"
/usr/libexec/PlistBuddy -c "Delete :XCStringsSourceCommit" "$APP_BUNDLE/Contents/Info.plist" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :XCStringsSourceCommit string $SOURCE_COMMIT" "$APP_BUNDLE/Contents/Info.plist"
/usr/bin/codesign --force --deep --sign - "$APP_BUNDLE"
if [[ "$MODE" == --build-only ]]; then
  echo "Built $APP_BUNDLE (source $SOURCE_COMMIT)"
  exit 0
fi
if [[ "$MODE" == --debug ]]; then
  exec lldb -- "$APP_BUNDLE/Contents/MacOS/app"
fi
/usr/bin/open -n "$APP_BUNDLE"
case "$MODE" in
  --verify) sleep 2; pgrep -fl "^${APP_BUNDLE}/Contents/MacOS/app([[:space:]]|$)" ;;
  --logs) exec /usr/bin/log stream --info --style compact --predicate 'process == "app"' ;;
  --telemetry) exec /usr/bin/log stream --info --style compact --predicate 'subsystem == "com.xcstrings.localizer"' ;;
esac
