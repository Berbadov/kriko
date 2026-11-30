#!/usr/bin/env bash
set -euo pipefail

HOST_NAME="cc.kriko.agents"
FIREFOX_ID="kriko@kriko.cc"
EXTENSION_ID=""
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

while [ $# -gt 0 ]; do
  case "$1" in
    --extension-id) EXTENSION_ID="${2:-}"; shift 2 ;;
    --extension-id=*) EXTENSION_ID="${1#*=}"; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

if ! [[ "$EXTENSION_ID" =~ ^[a-p]{32}$ ]]; then
  echo "Pass --extension-id <the 32-letter id Kriko shows in Settings > Agents>." >&2
  exit 2
fi
NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ]; then
  echo "Node.js 20 or newer was not found on PATH." >&2
  exit 1
fi

cat > "$HERE/kriko-agent-host.sh" <<EOF
#!/usr/bin/env bash
exec "$NODE_BIN" "$HERE/kriko-agent-host.mjs" "\$@"
EOF
chmod +x "$HERE/kriko-agent-host.sh"

write_manifest() {
  local browser="$1" origin="$2" path="$3" dir="$4" allowed="$5"
  mkdir -p "$dir"
  cat > "$path" <<EOF
{
  "name": "$HOST_NAME",
  "description": "Kriko agent host: runs an installed AI agent for the Kriko extension.",
  "path": "$HERE/kriko-agent-host.sh",
  "type": "stdio",
  "$allowed": ["$origin"]
}
EOF
  echo "Wrote $path"
}

if [ "$(uname -s)" = "Darwin" ]; then
  SUPPORT="$HOME/Library/Application Support"
  chrome_dirs=("$SUPPORT/Google/Chrome" "$SUPPORT/Microsoft Edge" "$SUPPORT/BraveSoftware/Brave-Browser" "$SUPPORT/Chromium")
  firefox_dirs=("$SUPPORT/Mozilla")
else
  chrome_dirs=("$HOME/.config/google-chrome" "$HOME/.config/microsoft-edge" "$HOME/.config/BraveSoftware/Brave-Browser" "$HOME/.config/chromium")
  firefox_dirs=("$HOME/.mozilla")
fi

for base in "${chrome_dirs[@]}"; do
  write_manifest chrome "chrome-extension://$EXTENSION_ID" "$HERE/$HOST_NAME-chrome.json" "$base/NativeMessagingHosts" allowed_origins
done
for base in "${firefox_dirs[@]}"; do
  write_manifest firefox "$FIREFOX_ID" "$HERE/$HOST_NAME-firefox.json" "$base/native-messaging-hosts" allowed_extensions
done

config="$HOME/.kriko/agents.config.json"
mkdir -p "$HOME/.kriko"
node -e '
const fs = require("node:fs");
const [file, id] = process.argv.slice(1);
let current = { origins: [] };
try { current = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
const origins = [...new Set([...(Array.isArray(current.origins) ? current.origins : []), "chrome-extension://" + id])];
fs.writeFileSync(file, JSON.stringify({ origins }, null, 2) + "\n");
' "$config" "$EXTENSION_ID"

echo "Installed $HOST_NAME. Paired $EXTENSION_ID in $config."
echo "Run the HTTP bridge with: node \"$HERE/cli.mjs\" serve"
