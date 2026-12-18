#!/usr/bin/env bash
# =============================================================================
# Faith Foundation Hospital - Always-On macOS Background Server Service
# =============================================================================
# Installs a native macOS launchd LaunchDaemon so the hospital backend starts
# automatically at boot, stays online 24/7 even when the Electron app is closed,
# and prevents AC sleep (while allowing the display to sleep after 15 minutes).
#
# Usage:
#   sudo bash install-mac-server-service.sh
#   sudo bash install-mac-server-service.sh --resources "/path/to/Resources"
#   sudo bash install-mac-server-service.sh --uninstall
# =============================================================================

set -euo pipefail

LABEL="com.terkage.faithfoundationhospital.backend"
PLIST_PATH="/Library/LaunchDaemons/${LABEL}.plist"
DATA_DIR="/Library/Application Support/Faith Foundation Hospital Management System"
LOG_FILE="/var/log/faith-foundation-hospital-backend.log"
UNINSTALL=false
CUSTOM_RESOURCES=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --uninstall|-u)
      UNINSTALL=true
      shift
      ;;
    --resources|-r)
      CUSTOM_RESOURCES="${2:-}"
      shift 2
      ;;
    *)
      echo "[WARN] Unknown option: $1"
      shift
      ;;
  esac
done

if [[ "$EUID" -ne 0 ]]; then
  echo "[ERROR] Please run this script with sudo:"
  echo "  sudo bash \"$0\""
  exit 1
fi

if [[ "$UNINSTALL" == true ]]; then
  echo "Stopping and removing ${LABEL}..."
  launchctl bootout system "$PLIST_PATH" 2>/dev/null || launchctl unload -w "$PLIST_PATH" 2>/dev/null || true
  rm -f "$PLIST_PATH"
  echo "[OK] macOS background service removed."
  exit 0
fi

echo "================================================================="
echo "  Faith Foundation Hospital - Always-On macOS Server Setup"
echo "================================================================="
echo ""

# 1. Locate installed app Resources directory (or fall back to local repo)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
REAL_USER="${SUDO_USER:-$USER}"
REAL_HOME="$(eval echo "~${REAL_USER}")"

CANDIDATE_RESOURCES=(
  "$CUSTOM_RESOURCES"
  "/Applications/Faith Foundation Hospital Management System.app/Contents/Resources"
  "${REAL_HOME}/Applications/Faith Foundation Hospital Management System.app/Contents/Resources"
)

RESOURCES_DIR=""
for dir in "${CANDIDATE_RESOURCES[@]}"; do
  if [[ -n "$dir" && -f "${dir}/backend/dist/server.js" ]]; then
    RESOURCES_DIR="$dir"
    break
  fi
done

if [[ -n "$RESOURCES_DIR" ]]; then
  BACKEND_DIR="${RESOURCES_DIR}/backend"
  FRONTEND_DIST="${RESOURCES_DIR}/frontend-dist"
elif [[ -f "${REPO_ROOT}/backend/dist/server.js" ]]; then
  BACKEND_DIR="${REPO_ROOT}/backend"
  FRONTEND_DIST="${REPO_ROOT}/frontend/dist"
else
  echo "[ERROR] Could not find backend/dist/server.js in /Applications or this repository."
  echo "Install the Mac app into /Applications first, or pass --resources \"/path/to/Resources\"."
  exit 1
fi

SERVER_ENTRY="${BACKEND_DIR}/dist/server.js"

# 2. Locate Node.js binary
NODE_BIN=""
for candidate in \
  "${RESOURCES_DIR:+${RESOURCES_DIR}/node}" \
  "/opt/homebrew/bin/node" \
  "/usr/local/bin/node" \
  "/usr/bin/node" \
  "$(command -v node 2>/dev/null || true)"; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    NODE_BIN="$candidate"
    break
  fi
done

if [[ -z "$NODE_BIN" ]]; then
  echo "[ERROR] Could not find Node.js binary. Please install Node.js 18+ (e.g. via Homebrew)."
  exit 1
fi

echo "[1/4] Detected installation:"
echo "      Node binary  : ${NODE_BIN}"
echo "      Backend dir  : ${BACKEND_DIR}"
echo "      Server entry : ${SERVER_ENTRY}"
echo "      Frontend dist: ${FRONTEND_DIST}"
echo ""

# 3. Disable AC sleep so the Mac stays reachable on the hospital LAN 24/7
echo "[2/4] Configuring macOS Power Settings (Disable AC Sleep)..."
pmset -c sleep 0 disksleep 0 displaysleep 15 || echo "[WARN] Could not update pmset settings."
echo "[OK] Mac will stay awake while plugged into power (display sleeps after 15 min)."
echo ""

# 4. Prepare writable data & log directories
echo "[3/4] Preparing writable data and log directories..."
mkdir -p "$DATA_DIR"
touch "$LOG_FILE"
chmod 755 "$DATA_DIR"
echo "[OK] Data dir: ${DATA_DIR}"
echo "[OK] Log file: ${LOG_FILE}"
echo ""

# 5. Write and load launchd LaunchDaemon
echo "[4/4] Installing and starting launchd service (${LABEL})..."
launchctl bootout system "$PLIST_PATH" 2>/dev/null || launchctl unload -w "$PLIST_PATH" 2>/dev/null || true

cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${SERVER_ENTRY}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${BACKEND_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>NODE_ENV</key>
    <string>production</string>
    <key>PORT</key>
    <string>3000</string>
    <key>FRONTEND_DIST_PATH</key>
    <string>${FRONTEND_DIST}</string>
    <key>TERKHEALTH_DATA_DIR</key>
    <string>${DATA_DIR}</string>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>5</integer>
  <key>StandardOutPath</key>
  <string>${LOG_FILE}</string>
  <key>StandardErrorPath</key>
  <string>${LOG_FILE}</string>
</dict>
</plist>
EOF

chown root:wheel "$PLIST_PATH"
chmod 644 "$PLIST_PATH"

launchctl bootstrap system "$PLIST_PATH" 2>/dev/null || launchctl load -w "$PLIST_PATH"
sleep 4

if curl -fsS --max-time 5 "http://127.0.0.1:3000/health" >/dev/null 2>&1; then
  echo "[SUCCESS] Hospital server is LIVE and responding on http://localhost:3000/health !"
else
  echo "[WARN] Health check did not respond yet. Inspect logs with:"
  echo "  tail -n 50 \"${LOG_FILE}\""
fi

echo ""
echo "Done! The hospital server will now start automatically when this Mac boots"
echo "and stay online for all LAN clients even if the Electron app is closed."
