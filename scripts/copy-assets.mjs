// Copies MediaPipe runtime files into public/ so the app runs fully offline.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'mediapipe');
mkdirSync(out, { recursive: true });
cpSync(join(root, 'node_modules/@mediapipe/tasks-vision/wasm'), join(out, 'wasm'), { recursive: true });
cpSync(join(root, 'node_modules/@mediapipe/hands'), join(out, 'hands'), { recursive: true });
console.log('[jarvis] MediaPipe assets ready' + (existsSync(join(root, 'public/models/hand_landmarker.task')) ? ' (+ local hand model)' : ''));
