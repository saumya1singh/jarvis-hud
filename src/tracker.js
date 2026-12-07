// Hand tracking: MediaPipe Tasks Vision (GPU) with automatic fallback to the
// fully-offline legacy MediaPipe Hands solution. Both produce the same shape:
//   [{ landmarks: [{x,y,z} x21], handedness: 'Left'|'Right', score }]
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const BASE = import.meta.env.BASE_URL;
const LOCAL_MODEL = `${BASE}models/hand_landmarker.task`;
const REMOTE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

async function urlExists(url) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    const type = r.headers.get('content-type') || '';
    return r.ok && !type.includes('text/html');
  } catch { return false; }
}

function withTimeout(p, ms, label) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timed out`)), ms))]);
}

export class HandTracker {
  constructor(video, log = () => {}) {
    this.video = video;
    this.log = log;
    this.name = 'NONE';
    this.latest = [];
    this.lastVideoTime = -1;
    this.busy = false;
    this.inferenceMs = 0;
  }

  async init({ preferLegacy = false } = {}) {
    if (!preferLegacy) {
      try {
        await withTimeout(this.#initTasks(), 20000, 'Tasks Vision');
        return this.name;
      } catch (e) {
        this.log(`Tasks Vision unavailable (${e.message}) — switching to offline engine`, 'warn');
      }
    }
    await withTimeout(this.#initLegacy(), 30000, 'Legacy Hands');
    return this.name;
  }

  async #initTasks() {
    const fileset = await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
    const modelPath = (await urlExists(LOCAL_MODEL)) ? LOCAL_MODEL : REMOTE_MODEL;
    this.log(`Loading hand model: ${modelPath.startsWith('http') ? 'Google CDN' : 'local'}`);
    let lastErr;
    for (const delegate of ['GPU', 'CPU']) {
      try {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelPath, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        this.name = `TASKS·${delegate}`;
        this.mode = 'tasks';
        return;
      } catch (e) { lastErr = e; }
    }
    throw lastErr;
  }

  async #initLegacy() {
    if (!window.Hands) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = `${BASE}mediapipe/hands/hands.js`;
        s.onload = res; s.onerror = () => rej(new Error('hands.js failed to load'));
        document.head.appendChild(s);
      });
    }
    const hands = new window.Hands({ locateFile: (f) => `${BASE}mediapipe/hands/${f}` });
    hands.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5, selfieMode: false });
    hands.onResults((r) => {
      const out = [];
      (r.multiHandLandmarks || []).forEach((lm, i) => {
        const h = r.multiHandedness?.[i];
        out.push({ landmarks: lm, handedness: h?.label || 'Right', score: h?.score ?? 1 });
      });
      this.latest = out;
    });
    await hands.initialize();
    this.legacy = hands;
    this.name = 'HANDS·WASM';
    this.mode = 'legacy';
  }

  // Call every animation frame. Returns the most recent hand set.
  update() {
    const v = this.video;
    if (!v || v.readyState < 2 || v.currentTime === this.lastVideoTime) return this.latest;
    this.lastVideoTime = v.currentTime;
    const t0 = performance.now();
    if (this.mode === 'tasks') {
      const r = this.landmarker.detectForVideo(v, t0);
      this.latest = (r.landmarks || []).map((lm, i) => ({
        landmarks: lm,
        handedness: r.handedness?.[i]?.[0]?.categoryName || 'Right',
        score: r.handedness?.[i]?.[0]?.score ?? 1,
      }));
      this.inferenceMs = performance.now() - t0;
    } else if (this.mode === 'legacy' && !this.busy) {
      this.busy = true;
      this.legacy.send({ image: v }).then(() => {
        this.inferenceMs = performance.now() - t0;
        this.busy = false;
      }).catch(() => { this.busy = false; });
    }
    return this.latest;
  }
}

export async function startCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user', frameRate: { ideal: 60 } },
    audio: false,
  });
  video.srcObject = stream;
  await new Promise((res) => (video.readyState >= 1 ? res() : (video.onloadedmetadata = res)));
  await video.play();
  return stream;
}
