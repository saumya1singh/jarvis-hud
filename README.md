# J.A.R.V.I.S. — Holographic Gesture Interface

**▶ Live demo: https://saumya1singh.github.io/jarvis-hud/** (allow camera access, then raise your hand)

Iron Man–style HUD built with Three.js + MediaPipe. Your webcam tracks both hands in real time; no keyboard or mouse needed.

## Run
Double-click `start.command` (or `npm install && npm run dev`), then allow camera access. Opens at http://localhost:5173

## Gestures
| Gesture | Action |
|---|---|
| 🤏 Pinch + drag | Rotate the hologram (with inertia) |
| 🤏🤏 Pinch with both hands | Pull apart / push together to zoom, twist to roll |
| 🖐️ Open palm | Repulsor — pushes the particle field away |
| ✊ Fist | Gravity well — sucks particles into a vortex |
| ☝️ Point + hold on a button | Presses it (dwell ring fills in ~0.85 s); a pinch on a button presses it instantly |
| ✌️ Peace sign (hold) | Next hologram |
| 🫶 Hand heart (both hands: index tips touch on top, thumb tips touch below) | Love burst — particles form a giant heart, hearts rain across the screen |
| 👍 Thumbs up (hold) | Celebration — particles form a giant thumbs up, confetti + shockwave |
| ✍️ Air Draw mode (press AIR DRAW) | Point to paint neon light in the air; hold an open palm ~1 s to erase |

Tips: sit ~60–90 cm from the camera with your hands well lit and inside the frame.

## Under the hood
- **Tracking:** MediaPipe Tasks Vision HandLandmarker on the GPU (2 hands, 21 landmarks each). If that can't load, it falls back automatically to the bundled offline MediaPipe Hands WASM engine.
- **Gestures:** finger-extension + pinch-ratio classifier with hysteresis, frame debouncing and one-euro smoothing (`src/gestures.js`).
- **Rendering:** Three.js with UnrealBloom, a custom chromatic-aberration/scanline/vignette pass, fresnel hologram shaders, and a 14,000-particle physics field (`src/scene.js`).
- **Holograms:** Arc Core, Earth Net, Nano Lattice, Tesseract (4D hypercube projection).
- **Fallbacks:** `?sim` = mouse simulation mode (move = point, drag = grab, right-drag = gravity, shift = repulsor, wheel = zoom, space = next, H = heart, T = thumbs up, D = air draw). `?legacy` forces the offline tracker.
