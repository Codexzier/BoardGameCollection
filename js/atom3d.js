/* 3D-Hintergrund des OS Designs „Atomdiesel“ (Atompunk & Dieselpunk)
   Art-déco-Skyline in der Abenddämmerung, ein Reaktorturm mit schwebendem Atom,
   kreisende Elektronen, Suchscheinwerfer und ein Zeppelin.
   Wird nur geladen, wenn das Design aktiv ist; läuft gedrosselt (~30 fps) und pausiert,
   wenn der Tab verborgen ist oder ein Fenster die ganze Seite füllt. */
import * as THREE from '../assets/lib/three/three.module.min.js';

let renderer, scene, camera, canvas, raf = 0, running = false, built = false;
let last = 0, acc = 0, t = 0;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const P = {}; // bewegliche Teile

const rand = (() => { let s = 1337; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function glowTex(inner, outer) {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, inner); gr.addColorStop(0.25, outer); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
function glowSprite(tex, size, color = 0xffffff) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  s.scale.set(size, size, 1);
  return s;
}

/* ---------- Himmel: Verlauf mit Art-déco-Sonne und Strahlenkranz ---------- */
const SUN_DIR = new THREE.Vector3(-0.16, 0.07, -1).normalize();
function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR }, time: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 sunDir; uniform float time;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 top = vec3(0.020,0.050,0.065), mid = vec3(0.075,0.150,0.160), rust = vec3(0.42,0.18,0.10), glow = vec3(0.95,0.52,0.20), ground = vec3(0.10,0.06,0.04);
        vec3 c = mix(glow, rust, smoothstep(0.0, 0.12, h));
        c = mix(c, mid, smoothstep(0.10, 0.38, h));
        c = mix(c, top, smoothstep(0.38, 0.85, h));
        c = mix(ground, c, smoothstep(-0.03, 0.0, h));
        // Strahlenkranz um die Sonne
        vec3 sd = normalize(sunDir); vec3 right = normalize(cross(sd, vec3(0.0,1.0,0.0))); vec3 up = cross(right, sd);
        vec2 p = vec2(dot(d, right), dot(d, up)); float r = length(p); float ang = atan(p.y, p.x);
        float front = step(0.0, dot(d, sd));
        float rays = smoothstep(0.35, 1.0, 0.5 + 0.5 * cos(ang * 22.0 + time * 0.05)) * smoothstep(0.75, 0.10, r) * step(-0.01, h);
        c += vec3(1.0,0.62,0.28) * rays * 0.16 * front;
        // Sonne mit waagrechten Schlitzen in der unteren Hälfte
        float disk = smoothstep(0.155, 0.148, r) * front;
        float slit = (p.y < 0.0) ? step(0.38, fract(p.y * 34.0)) : 1.0;
        vec3 sunC = mix(vec3(1.0,0.80,0.42), vec3(1.0,0.45,0.18), smoothstep(0.15, -0.15, p.y));
        c = mix(c, sunC, disk * slit);
        c += vec3(1.0,0.55,0.2) * smoothstep(0.5, 0.0, r) * 0.22 * front;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), mat);
}

/* ---------- Umgebung für Spiegelungen auf Messing ---------- */
function envTex() {
  const tex = canvasTex(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#0a1c20'); gr.addColorStop(0.42, '#2a3d3c'); gr.addColorStop(0.5, '#f0a050');
    gr.addColorStop(0.56, '#6a3a22'); gr.addColorStop(1, '#140c08');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,230,170,.85)';
    for (let i = 0; i < 6; i++) g.fillRect(i * 90 + 20, 40 + (i % 3) * 20, 34, 10);
  });
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

/* ---------- Art-déco-Hochhäuser ---------- */
function windowTex() {
  const tex = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h - 4; y += 8) for (let x = 3; x < w - 3; x += 8) {
      const r = rand();
      if (r < 0.32) { g.fillStyle = r < 0.06 ? '#ffe4a8' : r < 0.2 ? '#ffb85c' : '#c9782e'; g.fillRect(x, y, 4, 5); }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
function skyline(group) {
  const winT = windowTex();
  const bodyMat = (rw, rh) => {
    const m = winT.clone(); m.repeat.set(rw, rh); m.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ color: 0x1b1a18, roughness: 0.75, metalness: 0.25, emissive: 0xffffff, emissiveMap: m, emissiveIntensity: 0.6 });
  };
  const trim = new THREE.MeshStandardMaterial({ color: 0x8a6a35, roughness: 0.35, metalness: 0.9 });
  const lamps = [];
  const rows = [{ z: -80, n: 24, s: 1.5 }, { z: -58, n: 18, s: 1.1 }, { z: -38, n: 10, s: 0.8, sides: true }];
  for (const row of rows) {
    for (let i = 0; i < row.n; i++) {
      const x = -110 + (220 / row.n) * (i + rand() * 0.7);
      if (row.sides && Math.abs(x) < 46) continue; // Mitte frei: Blick auf Sonne und Reaktor
      const w = (3 + rand() * 4) * row.s, d = w * (0.8 + rand() * 0.4);
      let h = (6 + rand() * 14) * row.s, y = 0, cw = w, cd = d;
      const tower = new THREE.Group();
      const steps = 2 + Math.floor(rand() * 2);
      for (let k = 0; k < steps; k++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(cw, h, cd), bodyMat(Math.max(1, cw / 3), Math.max(1, h / 10)));
        seg.position.y = y + h / 2; tower.add(seg);
        const band = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.25, 0.35, cd + 0.25), trim);
        band.position.y = y + h; tower.add(band);
        y += h; h *= 0.38 + rand() * 0.2; cw *= 0.68; cd *= 0.68;
      }
      if (rand() < 0.6) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(cw * 0.45, 3 + rand() * 6 * row.s, 4), trim);
        sp.position.y = y + sp.geometry.parameters.height / 2; sp.rotation.y = Math.PI / 4; tower.add(sp);
        y += sp.geometry.parameters.height;
      }
      if (rand() < 0.5) {
        const l = glowSprite(P.redGlow, 1.6 * row.s, 0xff3a22); l.position.y = y + 0.3; tower.add(l);
        lamps.push({ s: l, ph: rand() * 6.28 });
      }
      tower.position.set(x, 0, row.z + (rand() - 0.5) * 6);
      group.add(tower);
    }
  }
  P.lamps = lamps;
}

/* ---------- Zahnrad ---------- */
function gear(r, teeth, depth, mat) {
  const s = new THREE.Shape();
  const inner = r * 0.84;
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2, a1 = a0 + Math.PI / teeth * 0.45, a2 = a0 + Math.PI / teeth, a3 = a2 + Math.PI / teeth * 0.45;
    const pts = [[inner, a0], [r, a1], [r, a2], [inner, a3]];
    pts.forEach(([rr, a], k) => (i === 0 && k === 0 ? s.moveTo : s.lineTo).call(s, Math.cos(a) * rr, Math.sin(a) * rr));
  }
  s.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.3, 0, Math.PI * 2, true); s.holes.push(hole);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2, h = new THREE.Path();
    h.absarc(Math.cos(a) * r * 0.57, Math.sin(a) * r * 0.57, r * 0.13, 0, Math.PI * 2, true); s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.15, bevelSize: depth * 0.12, bevelSegments: 2, curveSegments: 10 });
  g.center();
  return new THREE.Mesh(g, mat);
}

/* ---------- Reaktorturm mit Atom ---------- */
function reactor(brass, chrome) {
  const root = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.45, metalness: 0.7 });
  // Sockel in Stufen
  [[7, 1.2], [5.6, 1.2], [4.4, 1.2]].reduce((y, [r, h]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 48), y === 0 ? dark : brass);
    m.position.y = y + h / 2; root.add(m); return y + h;
  }, 0);
  // Schaft mit Rippen
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.6, 9, 40), chrome);
  shaft.position.y = 3.6 + 4.5; root.add(shaft);
  for (let i = 0; i < 8; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.35, 9.6, 1.6), brass);
    const a = (i / 8) * Math.PI * 2;
    fin.position.set(Math.cos(a) * 2.35, 3.6 + 4.8, Math.sin(a) * 2.35); fin.rotation.y = -a; root.add(fin);
  }
  // Schale oben
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 1.6, 1.4, 48, 1, true), brass);
  dish.material = brass; dish.position.y = 13.4; root.add(dish);
  const ringTop = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.22, 12, 64), chrome);
  ringTop.rotation.x = Math.PI / 2; ringTop.position.y = 14.1; root.add(ringTop);
  // Zahnräder am Sockel
  const g1 = gear(2.2, 14, 0.5, brass), g2 = gear(1.45, 9, 0.5, brass);
  g1.position.set(-3.9, 4.9, 4.7); g2.position.set(-1.4, 4.1, 4.9);
  root.add(g1, g2); P.gears = [g1, g2];

  // Atom
  const atom = new THREE.Group(); atom.position.y = 21; root.add(atom);
  const nuc = new THREE.Group(); atom.add(nuc);
  const teal = new THREE.MeshStandardMaterial({ color: 0x46e0cc, emissive: 0x18a894, emissiveIntensity: 1.1, roughness: 0.25, metalness: 0.3 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xff9a4a, emissive: 0xb14a0c, emissiveIntensity: 1.0, roughness: 0.3, metalness: 0.3 });
  const sg = new THREE.SphereGeometry(0.62, 24, 16);
  const N = 16;
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2, rr = Math.sqrt(1 - y * y), a = i * 2.39996;
    const m = new THREE.Mesh(sg, i % 2 ? teal : orange);
    m.position.set(Math.cos(a) * rr * 0.95, y * 0.95, Math.sin(a) * rr * 0.95);
    nuc.add(m);
  }
  const core = glowSprite(P.tealGlow, 9, 0x7ff6e6); atom.add(core); P.core = core;
  P.nucleus = nuc;

  const orbitMat = new THREE.MeshStandardMaterial({ color: 0xe8c47c, roughness: 0.22, metalness: 1, emissive: 0x3a2a10 });
  const orbits = [];
  const tilts = [[Math.PI / 2, 0, 0], [Math.PI / 2, Math.PI / 3, 0], [Math.PI / 2, -Math.PI / 3, 0]];
  tilts.forEach((rot, i) => {
    const o = new THREE.Group(); o.rotation.set(...rot);
    const outer = new THREE.Group(); outer.add(o); atom.add(outer);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.11, 10, 160), orbitMat);
    o.add(ring);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), new THREE.MeshBasicMaterial({ color: 0xc8fff6 }));
    const eg = glowSprite(P.tealGlow, 3.6, 0x6ff0e0); e.add(eg);
    // kurze Leuchtspur
    const trail = [];
    for (let k = 1; k <= 7; k++) { const tr = glowSprite(P.tealGlow, 2.4 - k * 0.26, 0x3fd8c8); tr.material.opacity = 0.55 - k * 0.07; o.add(tr); trail.push(tr); }
    o.add(e);
    orbits.push({ o, outer, e, trail, speed: 0.9 + i * 0.28, ph: i * 2.1 });
  });
  P.orbits = orbits;
  // Energiewelle
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 96), new THREE.MeshBasicMaterial({ color: 0x7ff6e6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  atom.add(wave); P.wave = wave;
  P.atom = atom;
  return root;
}

/* ---------- Zeppelin ---------- */
function zeppelin(brass) {
  const z = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.55, metalness: 0.55 }));
  hull.scale.set(8.5, 2, 2); z.add(hull);
  for (const x of [-5, -1.5, 2, 5.2]) {
    const k = 1 - (x / 8.5) ** 2, r = 2 * Math.sqrt(Math.max(k, 0.05));
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.005, 0.06, 8, 48), brass);
    band.rotation.y = Math.PI / 2; band.position.x = x; z.add(band);
  }
  const finMat = new THREE.MeshStandardMaterial({ color: 0x8e1c14, roughness: 0.6, metalness: 0.3 });
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 1.6), finMat);
    f.position.set(-7.4, 0, 0); f.rotation.x = (i * Math.PI) / 2;
    f.geometry.translate(0, 0, 1.3); z.add(f);
  }
  const gondola = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.6, 0.8), brass);
  gondola.position.set(1, -2.1, 0); z.add(gondola);
  const light = glowSprite(P.redGlow, 1.4, 0xff4030); light.position.set(-8.6, 0, 0); z.add(light);
  P.zepLight = light;
  z.position.set(-80, 27, -34);
  return z;
}

/* ---------- Suchscheinwerfer ---------- */
function searchlights(group) {
  const grad = canvasTex(4, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.6, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const beams = [];
  [[-34, -30, 0.35], [-6, -40, -0.25], [40, -32, 0.15]].forEach(([x, z, ph], i) => {
    const geo = new THREE.CylinderGeometry(4.2, 0.35, 70, 32, 1, true); geo.translate(0, 35, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff0c8, alphaMap: grad, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const b = new THREE.Mesh(geo, mat); b.position.set(x, 0, z); group.add(b);
    beams.push({ b, ph: ph * 10 + i, sp: 0.18 + i * 0.05 });
  });
  P.beams = beams;
}

function build() {
  canvas = document.createElement('canvas');
  canvas.id = 'bg3d';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x6a3a24, 50, 170);
  scene.environment = envTex();
  camera = new THREE.PerspectiveCamera(42, 1, 0.5, 700);

  P.tealGlow = glowTex('rgba(220,255,250,1)', 'rgba(90,230,210,.45)');
  P.redGlow = glowTex('rgba(255,230,200,1)', 'rgba(255,70,40,.5)');

  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a15a, roughness: 0.32, metalness: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd8dee0, roughness: 0.18, metalness: 1 });

  const sky = skyDome(); scene.add(sky); P.sky = sky;
  scene.add(new THREE.HemisphereLight(0x5fb8b0, 0x40220f, 0.9));
  const sun = new THREE.DirectionalLight(0xffb070, 2.2); sun.position.copy(SUN_DIR).multiplyScalar(100); scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9fe8ff, 0.6); fill.position.set(20, 30, 40); scene.add(fill);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0x17110c, roughness: 0.85, metalness: 0.2 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const grid = new THREE.GridHelper(600, 120, 0x8a6a35, 0x4a3820);
  grid.material.transparent = true; grid.material.opacity = 0.28; grid.position.y = 0.02; scene.add(grid);

  const city = new THREE.Group(); scene.add(city);
  skyline(city);
  searchlights(city);
  const rx = reactor(brass, chrome); scene.add(rx); P.reactor = rx;
  const nucLight = new THREE.PointLight(0x5fe3d0, 140, 45, 2); P.atom.add(nucLight); P.nucLight = nucLight;
  const zep = zeppelin(brass); scene.add(zep); P.zep = zep;

  // Sterne
  const sp = [];
  for (let i = 0; i < 380; i++) {
    const a = rand() * Math.PI * 2, h = 0.25 + rand() * 0.75, r = 260;
    sp.push(Math.cos(a) * Math.sqrt(1 - h * h) * r, h * r, Math.sin(a) * Math.sqrt(1 - h * h) * r);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xfff1d0, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false }));
  scene.add(stars); P.stars = stars;

  window.addEventListener('resize', layout);
  document.addEventListener('visibilitychange', () => { if (running && !document.hidden) kick(); });
  reduce.addEventListener?.('change', () => { if (running) kick(); });
  layout();
  built = true;
}

/** Kamera und Reaktor an das Seitenformat anpassen (Symbole links frei lassen) */
function layout() {
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight, asp = w / h;
  renderer.setSize(w, h, false);
  camera.aspect = asp;
  const portrait = asp < 0.9;
  camera.fov = portrait ? 62 : 42;
  P.reactor.position.set(portrait ? 2 : Math.min(18, 7 + asp * 6), 0, portrait ? -10 : -6);
  camera.position.set(0, portrait ? 9 : 7, portrait ? 44 : 36);
  camera.lookAt(portrait ? 1 : 2, portrait ? 15 : 12, -10);
  camera.updateProjectionMatrix();
  if (running && reduce.matches) frame(0);
}

function animate(dt) {
  t += dt;
  P.sky.material.uniforms.time.value = t;
  P.nucleus.rotation.y += dt * 0.55; P.nucleus.rotation.x += dt * 0.2;
  P.atom.position.y = 21 + Math.sin(t * 0.8) * 0.35;
  P.atom.rotation.y = t * 0.12;
  const pulse = 0.85 + Math.sin(t * 2.4) * 0.15;
  P.core.scale.setScalar(9 * pulse); P.nucLight.intensity = 120 + pulse * 40;
  for (const o of P.orbits) {
    const a = t * o.speed + o.ph;
    o.e.position.set(Math.cos(a) * 6.4, Math.sin(a) * 6.4, 0);
    o.trail.forEach((tr, k) => { const b = a - (k + 1) * 0.07; tr.position.set(Math.cos(b) * 6.4, Math.sin(b) * 6.4, 0); });
    o.outer.rotation.y = Math.sin(t * 0.15 + o.ph) * 0.12;
  }
  // Energiewelle alle 4 s
  const wp = (t % 4) / 4;
  P.wave.scale.setScalar(1 + wp * 11); P.wave.material.opacity = (1 - wp) * 0.35 * (wp > 0.02 ? 1 : 0);
  P.wave.lookAt(camera.position);
  P.gears[0].rotation.z = t * 0.4; P.gears[1].rotation.z = -t * 0.4 * (14 / 9) + 0.2;
  for (const b of P.beams) { b.b.rotation.z = Math.sin(t * b.sp + b.ph) * 0.55; b.b.rotation.x = Math.cos(t * b.sp * 0.7 + b.ph) * 0.25 - 0.08; }
  for (const l of P.lamps) l.s.material.opacity = 0.35 + 0.65 * (Math.sin(t * 2 + l.ph) > 0.2 ? 1 : 0.15);
  const zx = ((t * 1.3) % 190) - 95;
  P.zep.position.set(zx, 27 + Math.sin(t * 0.3) * 0.8, -34); P.zep.rotation.z = Math.sin(t * 0.25) * 0.03;
  P.zepLight.material.opacity = Math.sin(t * 3) > 0.6 ? 1 : 0.1;
  P.stars.material.opacity = 0.65 + Math.sin(t * 1.7) * 0.1;
}

function frame(dt) {
  animate(dt);
  renderer.render(scene, camera);
}

function loop(now) {
  raf = 0;
  if (!running || document.hidden) return;
  const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
  acc += dt;
  if (!document.body.classList.contains('has-filled') && acc >= 1 / 31) { frame(acc); acc = 0; }
  if (!reduce.matches) raf = requestAnimationFrame(loop);
}
function kick() {
  if (raf) cancelAnimationFrame(raf);
  last = 0; acc = 0;
  if (reduce.matches) { frame(0); return; } // bewegungsarm: ein ruhiges Standbild
  raf = requestAnimationFrame(loop);
}

export function start() {
  if (!built) {
    t = 6; // mit bereits kreisenden Elektronen beginnen
    try { build(); } catch (e) { canvas?.remove(); return; }
  }
  running = true;
  canvas.style.display = '';
  layout();
  kick();
}
export function stop() {
  running = false;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  if (canvas) canvas.style.display = 'none';
}
