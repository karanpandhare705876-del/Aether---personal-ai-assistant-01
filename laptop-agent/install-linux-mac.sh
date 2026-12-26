#!/usr/bin/env bash
# AETHER Laptop Agent Installer for macOS & Linux
set -euo pipefail
cd "$(dirname "$0")"

echo "=== Installing AETHER Laptop Agent dependencies ==="
npm install
node setup.mjs --install-browsers || true

echo ""
echo "Setup complete! To pair with your AETHER app:"
echo '  node aether-laptop-agent.mjs --server https://YOUR-AETHER-URL --pair XXXX-YYYY --name "My Laptop"'
echo ""
echo "To run diagnostics anytime:"
echo "  node aether-laptop-agent.mjs --doctor"
