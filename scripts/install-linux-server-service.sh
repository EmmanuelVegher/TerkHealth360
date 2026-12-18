#!/usr/bin/env bash
# =============================================================================
# Faith Foundation Hospital - Always-On Linux Background Server Service
# =============================================================================
# Installs a native Linux systemd service so the hospital backend starts
# automatically at boot, stays online 24/7 even when the Electron app is closed,
# opens TCP port 3000 in UFW/firewalld, and disables system sleep/suspend.
#
# Usage:
#   sudo bash install-linux-server-service.sh
#   sudo bash install-linux-server-service.sh --resources "/path/to/resources"
#   sudo bash install-linux-server-service.sh --uninstall
# =============================================================================

set -euo pipefail

SERVICE_NAME="faith-foundation-hospital-backend"
UNIT_PATH="/etc/systemd/system/${SERVICE_NAME}.service"
DATA_DIR="/var/lib/faith-foundation-hospital"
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
  echo "Stopping and removing ${SERVICE_NAME}..."
  systemctl stop "$SERVICE_NAME" 2>/dev/null || true
  systemctl disable "$SERVICE_NAME" 2>/dev/null || true
  rm -f "$UNIT_PATH"
  systemctl daemon-reload
  systemctl unmask sleep.target suspend.target hibernate.target hybrid-sleep.target 2>/dev/null || true
  echo "[OK] Linux systemd service removed and sleep targets restored."
  exit 0
fi

echo "================================================================="
echo "  Faith Foundation Hospital - Always-On Linux Server Setup"
echo "================================================================="
echo ""

# 1. Locate installed app resources directory (or fall back to local repo)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

CANDIDATE_RESOURCES=(
  "$CUSTOM_RESOURCES"
  "/opt/Faith Foundation Hospital Management System/resources"
  "/opt/faith-foundation-hospital/resources"
  "/usr/lib/faith-foundation-hospital/resources"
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
  echo "[ERROR] Could not find backend/dist/server.js in /opt or this repository."
  echo "Install the .deb package first, or pass --resources \"/path/to/resources\"."
  exit 1
fi

SERVER_ENTRY="${BACKEND_DIR}/dist/server.js"

# 2. Locate Node.js binary
NODE_BIN=""
for candidate in \
  "${RESOURCES_DIR:+${RESOURCES_DIR}/node}" \
  "/usr/bin/node" \
  "/usr/local/bin/node" \
  "/snap/bin/node" \
  "$(command -v node 2>/dev/null || true)"; do
  if [[ -n "$candidate" && -x "$candidate" ]]; then
    NODE_BIN="$candidate"
    break
  fi
done

if [[ -z "$NODE_BIN" ]]; then
  echo "[ERROR] Could not find Node.js binary. Please install Node.js 18+."
  exit 1
fi

echo "[1/4] Detected installation:"
echo "      Node binary  : ${NODE_BIN}"
echo "      Backend dir  : ${BACKEND_DIR}"
echo "      Server entry : ${SERVER_ENTRY}"
echo "      Frontend dist: ${FRONTEND_DIST}"
echo ""

# 3. Disable system sleep/suspend so the Linux server stays online 24/7
echo "[2/4] Disabling system sleep & suspend targets..."
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target 2>/dev/null || true
echo "[OK] System sleep/suspend disabled."
echo ""

# 4. Open TCP port 3000 in firewall (UFW or firewalld if installed & active)
echo "[3/4] Configuring firewall for TCP port 3000..."
if command -v ufw >/dev/null 2>&1 && ufw status | grep -qi "Status: active"; then
  ufw allow 3000/tcp >/dev/null 2>&1 || true
  echo "[OK] Allowed TCP port 3000 in UFW."
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  firewall-cmd --permanent --add-port=3000/tcp >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
  echo "[OK] Allowed TCP port 3000 in firewalld."
else
  echo "[INFO] No active UFW/firewalld detected (port 3000 open by default)."
fi
echo ""

# 5. Create systemd unit and start service
echo "[4/4] Installing and starting systemd service (${SERVICE_NAME})..."
mkdir -p "$DATA_DIR"
chmod 755 "$DATA_DIR"

cat > "$UNIT_PATH" <<EOF
[Unit]
Description=Faith Foundation Hospital Backend Server (Port 3000)
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${BACKEND_DIR}
ExecStart=${NODE_BIN} "${SERVER_ENTRY}"
Restart=always
RestartSec=5
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=FRONTEND_DIST_PATH=${FRONTEND_DIST}
Environment=TERKHEALTH_DATA_DIR=${DATA_DIR}
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
sleep 4

if curl -fsS --max-time 5 "http://127.0.0.1:3000/health" >/dev/null 2>&1; then
  echo "[SUCCESS] Hospital server is LIVE and responding on http://localhost:3000/health !"
else
  echo "[WARN] Health check did not respond yet. Inspect logs with:"
  echo "  sudo journalctl -u ${SERVICE_NAME} -n 50 --no-pager"
fi

echo ""
echo "Done! The hospital server will now start automatically when Linux boots"
echo "and stay online for all LAN clients even if the Electron app is closed."
