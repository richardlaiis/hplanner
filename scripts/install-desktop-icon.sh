#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ICONS_SRC="${REPO_ROOT}/src-tauri/icons"

ICON_BASE="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor"
APP_BASE="${XDG_DATA_HOME:-$HOME/.local/share}/applications"

mkdir -p \
  "${ICON_BASE}/32x32/apps" \
  "${ICON_BASE}/128x128/apps" \
  "${ICON_BASE}/256x256/apps" \
  "${ICON_BASE}/512x512/apps" \
  "${ICON_BASE}/scalable/apps" \
  "${APP_BASE}"

for app_id in com.hateplanner.app hate_planner; do
  cp "${ICONS_SRC}/32x32.png" "${ICON_BASE}/32x32/apps/${app_id}.png"
  cp "${ICONS_SRC}/128x128.png" "${ICON_BASE}/128x128/apps/${app_id}.png"
  cp "${ICONS_SRC}/128x128@2x.png" "${ICON_BASE}/256x256/apps/${app_id}.png"
  cp "${ICONS_SRC}/icon.png" "${ICON_BASE}/512x512/apps/${app_id}.png"
  cp "${ICONS_SRC}/icon.svg" "${ICON_BASE}/scalable/apps/${app_id}.svg"
done

EXEC_BIN="${REPO_ROOT}/src-tauri/target/release/hate_planner"
if [ ! -x "${EXEC_BIN}" ]; then
  EXEC_BIN="${REPO_ROOT}/src-tauri/target/debug/hate_planner"
fi

cat > "${APP_BASE}/com.hateplanner.app.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Hate Planner
Comment=Personal time & context-aware notes app
Exec=${EXEC_BIN}
Icon=com.hateplanner.app
Terminal=false
Categories=Utility;Office;
StartupWMClass=com.hateplanner.app
EOF

cat > "${APP_BASE}/hate_planner.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Hate Planner
Comment=Personal time & context-aware notes app
Exec=${EXEC_BIN}
Icon=com.hateplanner.app
Terminal=false
NoDisplay=true
StartupWMClass=hate_planner
EOF

if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${ICON_BASE}" >/dev/null 2>&1 || true
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${APP_BASE}" >/dev/null 2>&1 || true
fi
if command -v kbuildsycoca6 >/dev/null 2>&1; then
  kbuildsycoca6 >/dev/null 2>&1 || true
fi

echo "Installed Hate Planner dock icons and .desktop entries into ${ICON_BASE} and ${APP_BASE}."
