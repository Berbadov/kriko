#!/usr/bin/env bash
set -euo pipefail

HOST_NAME="cc.kriko.agents"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ "$(uname -s)" = "Darwin" ]; then
  SUPPORT="$HOME/Library/Application Support"
  chrome_dirs=("$SUPPORT/Google/Chrome" "$SUPPORT/Microsoft Edge" "$SUPPORT/BraveSoftware/Brave-Browser" "$SUPPORT/Chromium")
  firefox_dirs=("$SUPPORT/Mozilla")
else
  chrome_dirs=("$HOME/.config/google-chrome" "$HOME/.config/microsoft-edge" "$HOME/.config/BraveSoftware/Brave-Browser" "$HOME/.config/chromium")
  firefox_dirs=("$HOME/.mozilla")
fi

for base in "${chrome_dirs[@]}"; do rm -f "$base/NativeMessagingHosts/$HOST_NAME.json"; done
for base in "${firefox_dirs[@]}"; do rm -f "$base/native-messaging-hosts/$HOST_NAME.json"; done
rm -f "$HERE/$HOST_NAME-chrome.json" "$HERE/$HOST_NAME-firefox.json" "$HERE/kriko-agent-host.sh"

echo "Removed $HOST_NAME. Delete $HOME/.kriko/agents.config.json to unpair every extension."
