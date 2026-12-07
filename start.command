#!/bin/bash
# J.A.R.V.I.S. HUD launcher — double-click in Finder, or run ./start.command
cd "$(dirname "$0")"
if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js 18+ is required. Install it from https://nodejs.org (or: brew install node) and run this again."; read -r; exit 1
fi
mkdir -p public/models
if [ ! -s public/models/hand_landmarker.task ]; then
  echo "Downloading hand-tracking model (~7.5 MB)..."
  curl -fsSL -o public/models/hand_landmarker.task \
    https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task \
    || { rm -f public/models/hand_landmarker.task; echo "Model download failed — the app will fall back to the bundled offline tracker."; }
fi
npm install --no-audit --no-fund
npm run dev
