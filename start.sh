#!/usr/bin/env bash
# Launch ambientWeaver, building it first when there is no binary or the sources changed.
#
#   ./start.sh          build quietly if needed, then run the app in the foreground
#   ./start.sh -v       the same, but stream the build and print a startup report
#
# The app runs in the foreground: its window stays open until you close it or press
# Ctrl-C, which is why the terminal stops printing and looks busy. For the hot-reload
# loop (Vite + rebuild on save) use `npm run tauri dev`.
set -euo pipefail
cd "$(dirname "$0")"

verbose=0
app_args=()
for arg in "$@"; do
  case "$arg" in
    -v | --verbose) verbose=1 ;;
    *) app_args+=("$arg") ;;
  esac
done

binary=target/debug/ambientweaver
frontend=build/index.html
build_log="${TMPDIR:-/tmp}/ambientweaver-build.log"
# Marks a binary built by this script, i.e. one with the frontend embedded. `tauri dev` writes
# target/debug/ambientweaver too, but in dev mode (it loads http://localhost:1420), so a binary newer
# than this stamp means something else rebuilt it and we must build again.
stamp=target/debug/.ambientweaver-embedded-frontend

if [ ! -d node_modules ]; then
  echo "installing frontend dependencies…"
  npm install
fi

stale=0
if [ ! -x "$binary" ] || [ ! -f "$frontend" ] || [ ! -f "$stamp" ]; then
  stale=1
elif [ "$binary" -nt "$stamp" ]; then
  stale=1
elif [ -n "$(find src src-tauri/src src-tauri/Cargo.toml src-tauri/tauri.conf.json \
  src-tauri/capabilities crates Cargo.toml Cargo.lock package.json package-lock.json \
  svelte.config.js tsconfig.json -newer "$stamp" -print -quit 2>/dev/null)" ]; then
  stale=1
fi

if [ "$stale" = 1 ]; then
  echo "building ambientWeaver (the first build takes a minute or two)…"
  if [ "$verbose" = 1 ]; then
    npm run tauri build -- --debug --no-bundle
  elif ! npm run tauri build -- --debug --no-bundle >"$build_log" 2>&1; then
    echo "build failed — last lines of $build_log:" >&2
    tail -n 25 "$build_log" >&2
    exit 1
  fi
  touch "$stamp"
fi

echo "ambientWeaver is starting. Its window stays open until you close it or press Ctrl-C."

if [ "$verbose" = 1 ]; then
  echo "  binary:  $binary"
  echo "  display: session=${XDG_SESSION_TYPE:-?} wayland=${WAYLAND_DISPLAY:-none} x11=${DISPLAY:-none}"
  echo "  build:   $([ "$stale" = 1 ] && echo "rebuilt just now" || echo "up to date")"
  echo "  log:     $build_log"
else
  echo "No window? Look for it in the compositor (hyprctl clients | grep -i ambientweaver), and"
  echo "if the webview is blank or frozen retry with: WEBKIT_DISABLE_DMABUF_RENDERER=1 ./start.sh"
fi

exec "$binary" ${app_args[@]+"${app_args[@]}"}
