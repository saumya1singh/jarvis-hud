import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const CYAN = new THREE.Color('#00e5ff');
const GOLD = new THREE.Color('#ffb43c');
const RED = new THREE.Color('#ff3b4e');
const WHITE = new THREE.Color('#e8fbff');

// ---------- Holographic surface shader (fresnel rim + scanlines) ----------
function holoMaterial(color, opacity = 0.55) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: color.clone() }, uTime: { value: 0 }, uOpacity: { value: opacity } },
    vertexShader: `
      varying vec3 vN; varying vec3 vView; varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vN = normalize(normalMatrix * normal);
        vec4 mv = viewMatrix * wp;
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uTime; uniform float uOpacity;
      varying vec3 vN; varying vec3 vView; varying vec3 vWorld;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 2.2);
        float scan = 0.55 + 0.45 * sin(vWorld.y * 60.0 - uTime * 4.0);
        float band = smoothstep(0.0, 0.02, abs(fract(vWorld.y * 0.6 - uTime * 0.25) - 0.5) - 0.47);
        float a = (f * 1.1 + 0.03) * scan + (1.0 - band) * 0.12;
        gl_FragColor = vec4(uColor * (0.6 + f * 1.4), a * uOpacity);
      }`,
  });
}
const lineMat = (color, opacity = 0.8) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });

// ---------- Hologram builders (original designs) ----------
function buildArcCore() {
  const g = new THREE.Group(); g.userData.anim = [];
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshBasicMaterial({ color: WHITE, wireframe: true }));
  g.add(core);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 32), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.55 }));
  g.add(glow);
  g.userData.anim.push((t) => { core.rotation.set(t * 0.7, t * 0.9, 0); glow.scale.setScalar(1 + Math.sin(t * 4) * 0.06); });

  // Triangular inner frame
  const tri = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 6, 3), new THREE.MeshBasicMaterial({ color: CYAN }));
  tri.rotation.z = Math.PI / 2; g.add(tri);
  // Segmented coil rings
  const coil = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const seg = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.09, 8, 12, Math.PI * 2 / 10 * 0.72), holoMaterial(CYAN, 0.9));
    seg.rotation.z = (i / 10) * Math.PI * 2; coil.add(seg);
  }
  g.add(coil);
  const ring = (r, tube, color, segs = 128) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, segs), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  const outer = ring(1.25, 0.012, CYAN); g.add(outer);
  const outer2 = ring(1.42, 0.006, GOLD); g.add(outer2);
  // Tick ring
  const ticks = new THREE.Group();
  for (let i = 0; i < 72; i++) {
    const long = i % 6 === 0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, long ? 0.12 : 0.05, 0.01), new THREE.MeshBasicMaterial({ color: long ? GOLD : CYAN }));
    const a = (i / 72) * Math.PI * 2; m.position.set(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 0); m.rotation.z = a - Math.PI / 2; ticks.add(m);
  }
  g.add(ticks);
  // Gyroscopic orbit rings
  const gyro1 = ring(1.85, 0.008, CYAN), gyro2 = ring(1.95, 0.006, CYAN);
  g.add(gyro1, gyro2);
  g.userData.anim.push((t) => {
    coil.rotation.z = -t * 0.6; tri.rotation.z = Math.PI / 2 + t * 0.3; ticks.rotation.z = t * 0.12; outer2.rotation.z = -t;
    gyro1.rotation.set(t * 0.5, t * 0.3, 0); gyro2.rotation.set(-t * 0.35, 0, t * 0.4);
  });
  return g;
}

function buildEarthNet() {
  const g = new THREE.Group(); g.userData.anim = [];
  const R = 1.35;
  const shell = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 64), holoMaterial(CYAN, 0.3)); g.add(shell);
  const grid = new THREE.Group();
  for (let lat = -75; lat <= 75; lat += 15) {
    const r = R * Math.cos(THREE.MathUtils.degToRad(lat)), y = R * Math.sin(THREE.MathUtils.degToRad(lat));
    const pts = []; for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
    grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat(CYAN, lat === 0 ? 0.9 : 0.35)));
  }
  for (let lon = 0; lon < 180; lon += 15) {
    const pts = []; for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat(CYAN, 0.3)); l.rotation.y = THREE.MathUtils.degToRad(lon); grid.add(l);
  }
  g.add(grid);
  // Pseudo-continents: fibonacci points masked by noise
  const pos = [];
  const N = 4200;
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.39996323;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    const n = Math.sin(x * 3.1 + 1.3) * Math.cos(z * 2.7 - 0.4) + Math.sin(y * 4.2 + x * 1.7) * 0.6 + Math.cos(z * 5.1 + y * 2.2) * 0.3;
    if (n > 0.35) pos.push(x * R * 1.005, y * R * 1.005, z * R * 1.005);
  }
  const land = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ color: GOLD, size: 0.022, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(land);
  // Data arcs between random nodes
  const arcs = new THREE.Group();
  const rnd = () => { const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u); return new THREE.Vector3(s * Math.cos(a), u, s * Math.sin(a)).multiplyScalar(R); };
  for (let i = 0; i < 14; i++) {
    const a = rnd(), b = rnd();
    const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(R * (1.25 + a.distanceTo(b) * 0.18));
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(64));
    const line = new THREE.Line(geo, lineMat(i % 3 ? CYAN : GOLD, 0.9));
    line.userData.offset = Math.random() * 64; geo.setDrawRange(0, 0);
    arcs.add(line);
    const dot = (p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), new THREE.MeshBasicMaterial({ color: WHITE })); m.position.copy(p); arcs.add(m); };
    dot(a); dot(b);
  }
  g.add(arcs);
  const halo = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 1.37, 128), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  halo.rotation.x = Math.PI / 2.3; g.add(halo);
  g.userData.anim.push((t) => {
    grid.rotation.y = land.rotation.y = arcs.rotation.y = shell.rotation.y = t * 0.15;
    halo.rotation.z = t * 0.2;
    arcs.children.forEach((c) => { if (c.isLine) { const k = Math.floor((t * 40 + c.userData.offset) % 110); c.geometry.setDrawRange(Math.max(0, k - 46), Math.min(k, 65)); } });
  });
  return g;
}

function buildNanoLattice() {
  const g = new THREE.Group(); g.userData.anim = [];
  const geo = new THREE.TorusKnotGeometry(0.95, 0.28, 220, 24, 2, 3);
  const surf = new THREE.Mesh(geo, holoMaterial(GOLD, 0.3)); g.add(surf);
  const wire = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.TorusKnotGeometry(0.95, 0.28, 110, 10, 2, 3)), lineMat(GOLD, 0.18)); g.add(wire);
  const pts = new THREE.Points(new THREE.TorusKnotGeometry(0.95, 0.42, 300, 12, 2, 3),
    new THREE.PointsMaterial({ color: CYAN, size: 0.014, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(pts);
  const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshBasicMaterial({ color: WHITE, wireframe: true })); g.add(inner);
  g.userData.anim.push((t) => {
    surf.rotation.z = wire.rotation.z = t * 0.25; pts.rotation.z = -t * 0.18;
    inner.rotation.set(t, t * 1.3, 0); surf.material.uniforms.uOpacity.value = 0.26 + Math.sin(t * 2) * 0.07;
  });
  return g;
}

function buildTesseract() {
  const g = new THREE.Group(); g.userData.anim = [];
  // 4D hypercube projected to 3D, rotated in XW and ZW planes.
  const verts4 = [];
  for (let i = 0; i < 16; i++) verts4.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
  const edges = [];
  for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) { const j = i ^ (1 << b); if (i < j) edges.push([i, j]); }
  const posArr = new Float32Array(edges.length * 6);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  const lines = new THREE.LineSegments(geo, lineMat(CYAN, 0.7)); g.add(lines);
  const nodeGeo = new THREE.BufferGeometry(); const nodeArr = new Float32Array(48); nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodeArr, 3));
  const nodes = new THREE.Points(nodeGeo, new THREE.PointsMaterial({ color: GOLD, size: 0.06, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(nodes);
  const shellA = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), holoMaterial(CYAN, 0.18)); g.add(shellA);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.006, 6, 160), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.7 }));
  orbit.rotation.x = Math.PI / 2; g.add(orbit);
  g.userData.anim.push((t) => {
    const a = t * 0.6, b = t * 0.37;
    const P = verts4.map(([x, y, z, w]) => {
      let x1 = x * Math.cos(a) - w * Math.sin(a), w1 = x * Math.sin(a) + w * Math.cos(a);
      let z1 = z * Math.cos(b) - w1 * Math.sin(b), w2 = z * Math.sin(b) + w1 * Math.cos(b);
      const k = 1.5 / (2.6 - w2);
      return [x1 * k * 0.95, y * k * 0.95, z1 * k * 0.95];
    });
    edges.forEach(([i, j], e) => { posArr.set(P[i], e * 6); posArr.set(P[j], e * 6 + 3); });
    P.forEach((p, i) => nodeArr.set(p, i * 3));
    geo.attributes.position.needsUpdate = true; nodeGeo.attributes.position.needsUpdate = true;
    shellA.rotation.set(t * 0.2, t * 0.3, 0); orbit.rotation.z = t * 0.4;
  });
  return g;
}

export const HOLOGRAMS = [
  { name: 'ARC CORE', desc: 'Miniaturised reactor lattice', build: buildArcCore },
  { name: 'EARTH NET', desc: 'Global satellite uplink', build: buildEarthNet },
  { name: 'NANO LATTICE', desc: 'Self-assembling nanostructure', build: buildNanoLattice },
  { name: 'TESSERACT', desc: '4D hypercube projection', build: buildTesseract },
];

// ---------- Particle field ----------
const PARTICLE_COUNT = 14000;
function buildParticles() {
  const pos = new Float32Array(PARTICLE_COUNT * 3), home = new Float32Array(PARTICLE_COUNT * 3), vel = new Float32Array(PARTICLE_COUNT * 3);
  const col = new Float32Array(PARTICLE_COUNT * 3), seed = new Float32Array(PARTICLE_COUNT);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    // Spiral galaxy disc + a sparse halo
    let x, y, z;
    if (i % 5) {
      const arm = i % 3, r = 2.3 + Math.pow(Math.random(), 0.8) * 4.3;
      const a = r * 0.55 + (arm / 3) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      x = Math.cos(a) * r; z = Math.sin(a) * r; y = (Math.random() - 0.5) * 0.35 * (1 + r * 0.08);
    } else {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = 3 + Math.random() * 3.5, s = Math.sqrt(1 - u * u);
      x = s * Math.cos(th) * r; y = u * r * 0.7; z = s * Math.sin(th) * r;
    }
    { const ca = Math.cos(0.42), sa = Math.sin(0.42), ty = y * ca - z * sa, tz = y * sa + z * ca; y = ty; z = tz; } // tilt disc toward viewer
    home.set([x, y, z], i * 3); pos.set([x, y, z], i * 3); seed[i] = Math.random();
    const c = CYAN.clone().lerp(WHITE, Math.random() * 0.4); col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    uniforms: { uTime: { value: 0 }, uBoost: { value: 0 }, uPixel: { value: Math.min(window.devicePixelRatio, 2) } },
    vertexShader: `
      attribute float seed; varying vec3 vColor; varying float vTw; uniform float uTime; uniform float uPixel; uniform float uBoost;
      void main() {
        vColor = color;
        vTw = 0.55 + 0.45 * sin(uTime * (1.5 + seed * 3.0) + seed * 40.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = min((1.1 + seed * 2.2) * (1.0 + uBoost * 0.9) * uPixel * (6.0 / -mv.z), 9.0 * uPixel);
        vTw = mix(vTw, 1.0, uBoost * 0.7);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vTw;
      void main() {
        float dd = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, dd);
        gl_FragColor = vec4(vColor * (0.55 + a * 0.6), a * vTw * 0.6);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, pos, home, vel, col, mat };
}

// ---------- Ground grid ----------
function buildGrid() {
  const g = new THREE.Group();
  const mat = (o) => lineMat(CYAN, o);
  for (let r = 1; r <= 9; r++) {
    const pts = []; for (let i = 0; i <= 128; i++) { const a = (i / 128) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat(0.22 - r * 0.018)));
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), new THREE.Vector3(Math.cos(a) * 9, 0, Math.sin(a) * 9)]), mat(0.08)));
  }
  const sweep = new THREE.Mesh(new THREE.CircleGeometry(9, 64, 0, 0.5), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.06, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  sweep.rotation.x = -Math.PI / 2; g.add(sweep); g.userData.sweep = sweep;
  g.position.y = -2.6;
  return g;
}

// ---------- Final-look shader: chromatic aberration, vignette, scanlines, grain ----------
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAberration: { value: 0.0015 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uAberration; uniform vec2 uRes; varying vec2 vUv;
    float rand(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float dist = length(c);
      vec2 off = c * uAberration * (1.0 + dist * 4.0);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 0.93 + 0.07 * sin(vUv.y * uRes.y * 1.6 + uTime * 8.0);
      col += (rand(vUv * uRes + uTime) - 0.5) * 0.035;
      col *= smoothstep(0.95, 0.25, dist);
      col += vec3(0.0, 0.025, 0.04) * (1.0 - dist);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class HoloScene {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x01060b, 1);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x01060b, 0.04);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    this.camera.position.set(0, 0.8, 8.2);

    this.stage = new THREE.Group(); this.scene.add(this.stage); // user-controlled transform
    this.holoRoot = new THREE.Group(); this.holoRoot.scale.setScalar(1.2); this.stage.add(this.holoRoot);
    this.holograms = HOLOGRAMS.map((h) => { const g = h.build(); g.visible = false; this.holoRoot.add(g); return g; });
    this.current = 0; this.holograms[0].visible = true; this.transition = 1;

    this.grid = buildGrid(); this.scene.add(this.grid);
    this.particles = buildParticles(); this.scene.add(this.particles.points);
    this.particleSpin = 0;

    // Bright core point light look via sprite glow
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,229,255,0.55)'); gr.addColorStop(1, 'rgba(0,229,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glow.scale.setScalar(4.5); this.scene.add(this.glow);

    // Hand force markers in 3D
    this.forceMarkers = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.31, 48), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.scene.add(m); return m;
    });

    // Interaction state (targets are smoothed toward)
    this.rot = new THREE.Euler(0.25, 0, 0); this.rotVel = new THREE.Vector2(0, 0); this.roll = 0;
    this.scale = 1; this.targetScale = 1; this.autoSpin = true;
    this.forces = []; // {pos: Vector3, strength: +repel/-attract}
    this.energy = 0;

    // Post processing
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.8, 0.45, 0.22);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader); this.composer.addPass(this.final);
    this.composer.addPass(new OutputPass());

    this.time = 0;
    this.raycastPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.final.uniforms.uRes.value.set(w, h);
  }

  setHologram(i) {
    i = ((i % this.holograms.length) + this.holograms.length) % this.holograms.length;
    if (i === this.current) return i;
    this.prev = this.current; this.current = i; this.transition = 0;
    this.holograms[i].visible = true;
    this.burst(0.6);
    return i;
  }

  // Pull the particle field into a shape (array of {x,y,r,g,b} in world units) for `seconds`.
  morphTo(points, seconds = 4, z = 1.2) {
    if (!points.length) return;
    const N = PARTICLE_COUNT, tgt = new Float32Array(N * 3), tc = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const p = points[(Math.random() * points.length) | 0];
      tgt[i * 3] = p.x + (Math.random() - 0.5) * 0.05; tgt[i * 3 + 1] = p.y + (Math.random() - 0.5) * 0.05; tgt[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      tc[i * 3] = p.r; tc[i * 3 + 1] = p.g; tc[i * 3 + 2] = p.b;
    }
    this.morph = { tgt, tc, until: this.time + seconds, k: 0 };
    this.energy = Math.min(1, this.energy + 0.5);
  }
  extendMorph(seconds) { if (this.morph) this.morph.until = Math.max(this.morph.until, this.time + seconds); }

  rotateBy(dx, dy) { this.rotVel.x += dy; this.rotVel.y += dx; }
  reset() { this.targetScale = 1; this.rotVel.set(0, 0); this.rot.set(0.25, 0, 0); this.roll = 0; this.stage.position.set(0, 0, 0); }

  burst(power = 1) {
    const { pos, vel } = this.particles;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], l = Math.hypot(x, y, z) || 1;
      const k = (0.12 + Math.random() * 0.25) * power;
      vel[i * 3] += (x / l) * k; vel[i * 3 + 1] += (y / l) * k + (Math.random() - 0.5) * 0.05; vel[i * 3 + 2] += (z / l) * k;
    }
    this.energy = Math.min(1, this.energy + 0.6 * power);
  }

  // Screen px -> world point on the z=0 plane
  screenToWorld(x, y) {
    const v = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(v, this.camera);
    const out = new THREE.Vector3(); ray.ray.intersectPlane(this.raycastPlane, out); return out;
  }

  updateParticles(dt) {
    const { pos, home, vel, col, points } = this.particles;
    this.particleSpin += dt * 0.05;
    const cs = Math.cos(this.particleSpin), sn = Math.sin(this.particleSpin);
    const forces = this.forces;
    let energy = 0;
    const M = this.morph, morphing = M && this.time < M.until;
    if (M && !morphing) { this.morph = null; this.burst(0.5); }
    if (morphing) M.k = Math.min(1, M.k + dt * 1.5);
    const mk = morphing ? M.k : 0, mSpring = 2.6 * dt;
    const damp = Math.pow(0.9, dt * 60);
    const spring = 0.9 * dt;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const hx = home[i3] * cs - home[i3 + 2] * sn, hy = home[i3 + 1], hz = home[i3] * sn + home[i3 + 2] * cs;
      let px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
      let vx, vy, vz;
      if (morphing) {
        // staggered: some particles join the shape later for a sweeping assemble
        const s = mk > (i % 7) / 9 ? mSpring : spring * 0.3;
        const tx = M.tgt[i3], ty = M.tgt[i3 + 1], tz = M.tgt[i3 + 2];
        vx = vel[i3] + (tx - px) * s; vy = vel[i3 + 1] + (ty - py) * s; vz = vel[i3 + 2] + (tz - pz) * s;
      } else { vx = vel[i3] + (hx - px) * spring; vy = vel[i3 + 1] + (hy - py) * spring; vz = vel[i3 + 2] + (hz - pz) * spring; }
      for (let f = 0; f < forces.length; f++) {
        const F = forces[f];
        const dx = px - F.pos.x, dy = py - F.pos.y, dz = (pz - F.pos.z) * 0.6;
        const d2 = dx * dx + dy * dy + dz * dz + 0.05;
        if (F.strength > 0) { // repel
          if (d2 < 9) { const k = (F.strength * dt * 1.4) / d2; vx += dx * k; vy += dy * k; vz += dz * k; }
        } else { // attract + swirl (vortex)
          const dd = Math.sqrt(d2), k = (-F.strength * dt * 0.9) / (dd + 0.4);
          vx -= dx * k / dd * 1.6; vy -= dy * k / dd * 1.6; vz -= dz * k / dd * 1.6;
          vx += -dy * k * 1.3; vy += dx * k * 1.3;
        }
      }
      vx *= damp; vy *= damp; vz *= damp;
      vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
      pos[i3] = px + vx; pos[i3 + 1] = py + vy; pos[i3 + 2] = pz + vz;
      const sp = Math.min(1, Math.max(0, Math.sqrt(vx * vx + vy * vy + vz * vz) - 0.016) * 16);
      energy += sp;
      // cyan -> gold -> white with speed
      if (morphing) {
        const w = Math.min(1, mk * 1.5);
        col[i3] = (M.tc[i3] * w + sp * (1 - w)) * 1.3; col[i3 + 1] = (M.tc[i3 + 1] * w + 0.9 * (1 - w)) * 1.3; col[i3 + 2] = (M.tc[i3 + 2] * w + (1 - w)) * 1.3;
      } else { col[i3] = 0.0 + sp * 1.0; col[i3 + 1] = 0.9 - sp * 0.2; col[i3 + 2] = 1.0 - sp * 0.75; }
    }
    points.geometry.attributes.position.needsUpdate = true;
    points.geometry.attributes.color.needsUpdate = true;
    this.energy += (Math.min(1, (energy / PARTICLE_COUNT) * 3) - this.energy) * 0.1;
  }

  update(dt) {
    this.time += dt; const t = this.time;
    // Rotation with inertia
    if (this.autoSpin) this.rotVel.y += 0.08 * dt;
    this.rot.x += this.rotVel.x * dt; this.rot.y += this.rotVel.y * dt;
    this.rotVel.multiplyScalar(Math.pow(0.12, dt));
    this.rot.x = THREE.MathUtils.clamp(this.rot.x, -1.4, 1.4);
    this.scale += (this.targetScale - this.scale) * Math.min(1, dt * 10);
    this.stage.rotation.set(this.rot.x, this.rot.y, this.roll);
    this.focus = (this.focus ?? 1) + (((this.morph ? 0.35 : 1)) - (this.focus ?? 1)) * Math.min(1, dt * 4);
    this.stage.scale.setScalar(this.scale * this.focus);
    this.stage.position.y = Math.sin(t * 0.8) * 0.06;

    // Hologram transition: materialise / dematerialise
    if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + dt * 1.6);
      const e = 1 - Math.pow(1 - this.transition, 3);
      const cur = this.holograms[this.current], prev = this.holograms[this.prev];
      cur.scale.setScalar(0.01 + e * 0.99); cur.rotation.y = (1 - e) * Math.PI;
      if (prev !== undefined && prev !== cur) { prev.scale.setScalar(Math.max(0.001, 1 - e * 1.2)); if (this.transition >= 1) prev.visible = false; }
      this.final.uniforms.uAberration.value = 0.0015 + (1 - e) * 0.02;
    } else this.final.uniforms.uAberration.value = 0.0015 + this.energy * 0.004;

    this.holograms.forEach((h) => { if (h.visible) { h.userData.anim.forEach((fn) => fn(t)); h.traverse((o) => { if (o.material?.uniforms?.uTime) o.material.uniforms.uTime.value = t; }); } });
    this.glow.material.opacity = (this.current === 0 ? 0.28 : 0.12) + Math.sin(t * 2) * 0.05;

    this.grid.userData.sweep.rotation.z = -t * 0.8;
    this.updateParticles(dt);
    this.particles.mat.uniforms.uTime.value = t;
    const ub = this.particles.mat.uniforms.uBoost; ub.value += ((this.morph ? 1 : 0) - ub.value) * Math.min(1, dt * 3);

    // Force markers
    this.forceMarkers.forEach((m, i) => {
      const F = this.forces[i];
      if (F) { m.position.copy(F.pos); m.material.opacity += (0.8 - m.material.opacity) * 0.2; m.material.color.copy(F.strength > 0 ? CYAN : RED); m.scale.setScalar(1 + Math.sin(t * 10) * 0.12 + (F.strength < 0 ? -0.3 : 0.4)); m.rotation.z = t * 2; }
      else m.material.opacity *= 0.85;
    });

    // Subtle camera parallax
    this.camera.position.x = Math.sin(t * 0.1) * 0.4; this.camera.lookAt(0, 0, 0);
    this.bloom.strength = 0.75 + Math.min(this.energy, 1) * 0.35;
    this.final.uniforms.uTime.value = t;
    this.composer.render();
  }
}
