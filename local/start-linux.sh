#!/bin/bash
# Ascend — double-click to start on a Mac.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  Node.js is not installed on this Mac."
  echo "  Opening the download page — install the LTS version, then double-click this file again."
  echo ""
  open "https://nodejs.org/en/download"
  read -n 1 -s -r -p "  Press any key to close."
  exit 1
fi
if [ ! -f ".env" ]; then
  echo ""
  echo "  First-time setup"
  echo "  ----------------"
  echo "  Paste your Anthropic API key and press Enter."
  echo "  (Get one at https://console.anthropic.com — or just press Enter to skip"
  echo "   and add it later in the app under Settings.)"
  echo ""
  read -r -p "  API key: " KEY
  if [ -n "$KEY" ]; then
    printf 'ANTHROPIC_API_KEY=%s\n' "$KEY" > .env
    chmod 600 .env
    echo "  Saved. You won't be asked again."
  fi
fi
node server.js
