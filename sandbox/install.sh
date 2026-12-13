#!/usr/bin/env bash
# Install the launcher, config example and desktop entry into the user's profile.
# The files live outside LM Studio's install tree, so app updates cannot remove them.

set -euo pipefail

HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/agentic-lmstudio"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"

mkdir -p "$BIN_DIR" "$CONFIG_DIR" "$APP_DIR"

install -m 0755 "$HERE/lmstudio-sandbox" "$BIN_DIR/lmstudio-sandbox"
echo "installed  $BIN_DIR/lmstudio-sandbox"

install -m 0755 "$HERE/lmstudio-toolbox-config" "$BIN_DIR/lmstudio-toolbox-config"
echo "installed  $BIN_DIR/lmstudio-toolbox-config"

if [ ! -f "$CONFIG_DIR/sandbox.conf" ]; then
  install -m 0644 "$HERE/sandbox.conf.example" "$CONFIG_DIR/sandbox.conf"
  echo "created    $CONFIG_DIR/sandbox.conf"
else
  echo "kept       $CONFIG_DIR/sandbox.conf (already exists)"
fi

cat > "$APP_DIR/lmstudio-sandbox.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=LM Studio (sandboxed, offline)
Comment=LM Studio inside a bubblewrap cage with no network access
Exec=$BIN_DIR/lmstudio-sandbox
Icon=lm-studio
Terminal=false
Categories=Development;Utility;
DESKTOP
echo "created    $APP_DIR/lmstudio-sandbox.desktop"

cat > "$APP_DIR/lmstudio-sandbox-online.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=LM Studio (sandboxed, online)
Comment=LM Studio in a bubblewrap cage with network for web search and fetches
Exec=$BIN_DIR/lmstudio-sandbox --online
Icon=lm-studio
Terminal=false
Categories=Development;Utility;
DESKTOP
echo "created    $APP_DIR/lmstudio-sandbox-online.desktop"

echo
echo "Plugin install (from the repository root):"
echo "  npm ci --ignore-scripts && npm run build"
echo "  lms dev --install -y"
echo
echo "Then close LM Studio and start it through:"
echo "  lmstudio-sandbox            # offline"
echo "  lmstudio-sandbox --online   # web tools enabled"
echo "  lmstudio-sandbox --doctor   # host check"
echo
echo "Settings without the LM Studio UI (quit the app first):"
echo "  lmstudio-toolbox-config list"
echo "  lmstudio-toolbox-config set toolProfile core"
echo "  lmstudio-toolbox-config set contextGuardEnabled false"
echo
exec "$BIN_DIR/lmstudio-sandbox" --doctor
