/* ==========================================
   BAKE MASTERS - CHRISTMAS HERO · 3D SCENE
   ES module, lazy-loaded by hero-christmas.js.
   Three.js only (no addons, no model/texture downloads):
   - Fir tree built from instanced needle sprays (alpha-tested cards)
   - Fairy lights, ornaments, gingerbread cookies, satin garland, star
   - Rounded gift boxes with contact shadows, plum cake on a stand
   - Sculpted snow ground with glints + in-scene snowfall
   - The interactive featured gift
   The render loop lives in hero-christmas.js (one rAF for the whole
   hero); this module only exposes update()/renderStatic().
   ========================================== */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const range = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (a, b, t) => { const x = range(t, a, b); return x * x * (3 - 2 * x); };
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t, s = 1.5) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);

// Deterministic randomness, so the tree looks the same on every visit
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Brand + Christmas palette (kept in sync with hero-christmas.css)
const C = {
  lemon: '#FFD21F',
  champagne: '#E9D3A3',
  red: '#A8192A',
  forest: '#174D37',
  snow: '#F4F2EC',
  cookie: '#B87440',
  plum: '#4A2216'
};

// Glow blending for points/beams on a transparent canvas: shaders output
// premultiplied colour (rgb * a, a) and both are added, so empty pixels stay clear.
const GLOW_BLEND = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor
};

// Tree dimensions (world units)
const TREE = { baseY: 0.75, height: 5.25, radius: 2.15 };

export function createChristmasScene(canvas, opts = {}) {
  const lite = !!opts.lite;
  const rnd = mulberry32(1225);

  // ============================================
  // RENDERER / SCENE / CAMERA
  // ============================================
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const camBase = new THREE.Vector3(0, 4, 15);
  const camTarget = new THREE.Vector3(0, 3, 0);
  const pointer = { x: 0, y: 0 };

  // ============================================
  // TEXTURE HELPERS (all generated on canvas: zero image requests)
  // ============================================
  function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat[0], repeat[1]);
    }
    t.anisotropy = maxAniso;
    return t;
  }

  const radial = (stops) => canvasTex(128, 128, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
  });
  const glowTex = radial([[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.6)'], [0.55, 'rgba(255,255,255,0.14)'], [1, 'rgba(255,255,255,0)']]);
  const shadowTex = radial([[0, 'rgba(0,0,0,0.85)'], [0.45, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]);

  // Long soft rays behind the star
  const raysTex = canvasTex(256, 256, (g, w) => {
    g.translate(w / 2, w / 2);
    for (let i = 0; i < 16; i++) {
      const long = i % 2 === 0;
      const len = (long ? 0.5 : 0.3) * w;
      const gr = g.createLinearGradient(0, 0, len, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, -(long ? 3 : 2));
      g.lineTo(len, 0);
      g.lineTo(0, long ? 3 : 2);
      g.fill();
      g.rotate(TAU / 16);
    }
  });

  // Needle spray: a stem with needles angled toward the tip, fresh lighter tips
  const sprayTex = canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cy = h / 2;
    g.lineCap = 'round';
    g.strokeStyle = '#3d3020';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, cy); g.lineTo(w - 6, cy); g.stroke();
    const deep = ['#0f3220', '#143d27', '#19472e', '#1f5235'];
    const mid = ['#22593a', '#286343', '#1f5537'];
    const tip = ['#3f8352', '#4b9160', '#5a9e68'];
    const needle = (x, side, len, palette, width) => {
      const ang = 0.5 + rnd() * 0.4;
      g.strokeStyle = palette[(rnd() * palette.length) | 0];
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x, cy + side * 1.5);
      g.lineTo(x + Math.cos(ang) * len * 0.75, cy + side * Math.sin(ang) * len);
      g.stroke();
    };
    for (let i = 0; i < 420; i++) {
      const u = rnd();
      const x = 3 + u * (w - 14);
      const taper = 1 - u * 0.45;
      const len = h * 0.46 * taper * (0.55 + rnd() * 0.45);
      needle(x, rnd() < 0.5 ? -1 : 1, len, u < 0.35 ? deep : mid, 1.6 + rnd() * 1.4);
    }
    for (let i = 0; i < 140; i++) {
      const u = 0.62 + rnd() * 0.36;
      const x = 3 + u * (w - 14);
      needle(x, rnd() < 0.5 ? -1 : 1, h * 0.3 * (0.5 + rnd() * 0.5), tip, 1.4 + rnd());
    }
  });

  // Snow resting on top of a spray
  const snowSprayTex = canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const u = 0.08 + rnd() * 0.62;
      const x = u * w;
      const y = h / 2 + (rnd() - 0.5) * h * 0.5 * (1 - u * 0.6);
      const r = (7 + rnd() * 9) * (1 - u * 0.5);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.9)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
  });

  // Wrapping papers (UVs are world-scaled: one repeat per unit)
  const paperLemon = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = C.lemon; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = -h; i < w; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 12, 0); g.lineTo(i + 12 + h, h); g.lineTo(i + h, h); g.fill();
    }
    g.fillStyle = 'rgba(160,110,0,0.32)';
    for (let y = 16; y < h; y += 32) {
      for (let x = (y / 32) % 2 ? 0 : 16; x < w + 16; x += 32) {
        g.beginPath(); g.arc(x, y, 2.2, 0, TAU); g.fill();
      }
    }
  }, { repeat: [2, 2] });

  const paperForest = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = C.forest; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#D9B45A'; g.lineWidth = 1.6; g.lineCap = 'round';
    for (let y = 21; y < h; y += 42) {
      for (let x = (Math.round(y / 42) % 2) ? 0 : 21; x < w + 21; x += 42) {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI;
          g.beginPath();
          g.moveTo(x - Math.cos(a) * 8, y - Math.sin(a) * 8);
          g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8);
          g.stroke();
        }
      }
    }
  }, { repeat: [2, 2] });

  const paperIvory = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#F3EBD8'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 22) {
      const red = (x / 22) % 3 === 0;
      g.fillStyle = red ? 'rgba(168,25,42,0.75)' : 'rgba(201,160,76,0.8)';
      g.fillRect(x, 0, red ? 4 : 2, h);
    }
  }, { repeat: [2, 2] });

  const paperRed = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = C.red; g.fillRect(0, 0, w, h);
    for (let y = 12; y < h; y += 24) {
      for (let x = (y / 24) % 2 ? 0 : 12; x < w + 12; x += 24) {
        g.fillStyle = 'rgba(0,0,0,0.14)';
        g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill();
        g.fillStyle = 'rgba(233,200,120,0.55)';
        g.beginPath(); g.arc(x + 12, y + 12, 1.4, 0, TAU); g.fill();
      }
    }
  }, { repeat: [2, 2] });

  const groundAlpha = canvasTex(256, 256, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, '#fff');
    gr.addColorStop(0.5, '#fff');
    gr.addColorStop(1, '#000');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }, { srgb: false });

  // ============================================
  // ENVIRONMENT (for metallic reflections, built in-scene, no HDR download)
  // ============================================
  (function buildEnvironment() {
    const pm = new THREE.PMREMGenerator(renderer);
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(
      new THREE.SphereGeometry(20, 32, 16),
      new THREE.MeshBasicMaterial({ color: 0x1c3d30, side: THREE.BackSide })
    ));
    const panel = (color, w, h, x, y, z, k) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    panel('#fff3d6', 10, 6, -8, 10, 10, 3);   // warm key softbox
    panel('#ffd36b', 6, 10, 12, 2, 4, 2);     // golden side light
    panel('#cfe6ff', 8, 4, 4, 12, -10, 1.2);  // cool sky
    panel('#ffefd0', 22, 4, 0, -6, 10, 1.1);  // snow bounce
    const dotGeo = new THREE.SphereGeometry(0.25, 8, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcc55').multiplyScalar(4) });
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(dotGeo, dotMat);
      const a = rnd() * TAU;
      const e = (rnd() - 0.3) * 1.2;
      m.position.set(Math.cos(a) * 14 * Math.cos(e), Math.sin(e) * 14, Math.sin(a) * 14 * Math.cos(e));
      env.add(m);
    }
    scene.environment = pm.fromScene(env, 0.035).texture;
    scene.environmentIntensity = 0.75;
    env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    pm.dispose();
  })();

  // ============================================
  // LIGHTS
  // ============================================
  scene.add(new THREE.HemisphereLight('#dbe8ff', '#5a4418', 0.7));

  const key = new THREE.DirectionalLight('#fff0d4', 1.8);
  key.position.set(-5, 9, 7);
  key.castShadow = !lite;
  if (!lite) {
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.left = -5; sc.right = 5; sc.top = 7.5; sc.bottom = -3; sc.near = 1; sc.far = 25;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 5;
  }
  scene.add(key);

  const rim = new THREE.DirectionalLight('#bcd6ff', 0.85);
  rim.position.set(4, 6, -6);
  scene.add(rim);

  // Warm light from the fairy lights onto ornaments and the presents below
  const treeGlows = (lite ? [[0, 2.4, 1.8]] : [[0, 1.7, 1.9], [0.3, 3.2, 1.3], [-0.2, 4.6, 0.9]])
    .map(([x, y, z]) => {
      const l = new THREE.PointLight('#ffc25a', 0, 7, 1.6);
      l.position.set(x, y, z);
      scene.add(l);
      return l;
    });
  const bounce = new THREE.PointLight('#ffcf7a', 0, 5, 1.4);
  bounce.position.set(0.2, 0.9, 2.6);
  scene.add(bounce);

  // ============================================
  // GEOMETRY HELPERS
  // ============================================
  // Minimal geometry merge (position/normal/uv), avoids pulling in BufferGeometryUtils
  function mergeGeometries(geos) {
    let vCount = 0;
    let iCount = 0;
    geos.forEach((g) => {
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    });
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const idx = new Uint32Array(iCount);
    let vo = 0;
    let io = 0;
    geos.forEach((g) => {
      const p = g.attributes.position;
      pos.set(p.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, vo * 2);
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo;
        io += g.index.count;
      } else {
        for (let i = 0; i < p.count; i++) idx[io + i] = vo + i;
        io += p.count;
      }
      vo += p.count;
      g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }

  // Box with softly rounded edges (extruded rounded rectangle + bevel)
  function roundedBox(w, h, d, r) {
    const b = Math.min(r, w / 4, h / 4, d / 4);
    const iw = w - 2 * b;
    const id = d - 2 * b;
    const c = Math.min(0.015, iw / 4, id / 4);
    const s = new THREE.Shape();
    s.moveTo(-iw / 2 + c, -id / 2);
    s.lineTo(iw / 2 - c, -id / 2);
    s.quadraticCurveTo(iw / 2, -id / 2, iw / 2, -id / 2 + c);
    s.lineTo(iw / 2, id / 2 - c);
    s.quadraticCurveTo(iw / 2, id / 2, iw / 2 - c, id / 2);
    s.lineTo(-iw / 2 + c, id / 2);
    s.quadraticCurveTo(-iw / 2, id / 2, -iw / 2, id / 2 - c);
    s.lineTo(-iw / 2, -id / 2 + c);
    s.quadraticCurveTo(-iw / 2, -id / 2, -iw / 2 + c, -id / 2);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b,
      bevelSegments: lite ? 2 : 4, curveSegments: 3
    });
    g.rotateX(-Math.PI / 2);
    g.center();
    return g;
  }

  // Ribbon bow: two upright loops, two tails lying on the lid, a knot
  function bowGeometry() {
    const loop = (s) => new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(0.22 * s, 0.26, 0.04),
      new THREE.Vector3(0.5 * s, 0.36, 0),
      new THREE.Vector3(0.6 * s, 0.18, -0.02),
      new THREE.Vector3(0.36 * s, 0.04, 0),
      new THREE.Vector3(0.04 * s, 0.02, 0)
    ], true, 'catmullrom', 0.5);
    const tail = (sx, sz) => new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(0.18 * sx, 0.02, 0.22 * sz),
      new THREE.Vector3(0.3 * sx, 0.01, 0.5 * sz)
    ]);
    const parts = [];
    [1, -1].forEach((s) => {
      const g = new THREE.TubeGeometry(loop(s), 40, 0.04, 6, true);
      g.scale(1, 1, 3.2);
      parts.push(g);
    });
    [[1, 1], [-1, 0.8]].forEach(([sx, sz]) => {
      const g = new THREE.TubeGeometry(tail(sx, sz), 12, 0.085, 6, false);
      g.scale(1, 0.32, 1);
      parts.push(g);
    });
    const knot = new THREE.SphereGeometry(0.1, 14, 10);
    knot.scale(1.15, 0.9, 1.4);
    knot.translate(0, 0.06, 0);
    parts.push(knot);
    return mergeGeometries(parts);
  }
  const bowGeo = bowGeometry();

  function starShape(outer, inner, points = 5) {
    const s = new THREE.Shape();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? inner : outer;
      const a = (i / (points * 2)) * TAU + Math.PI / 2;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    return s;
  }

  // Gingerbread star cookie + royal-icing outline (unit size, faces +Z)
  const cookieGeo = new THREE.ExtrudeGeometry(starShape(1, 0.58), {
    depth: 0.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.1, bevelSegments: 3, curveSegments: 4
  });
  cookieGeo.center();
  const icingShape = starShape(0.84, 0.48);
  icingShape.holes.push(starShape(0.72, 0.4));
  const icingGeo = new THREE.ExtrudeGeometry(icingShape, { depth: 0.05, bevelEnabled: false });
  icingGeo.translate(0, 0, 0.17);
  const icingDot = new THREE.SphereGeometry(0.11, 12, 8);
  icingDot.scale(1, 1, 0.45);
  icingDot.translate(0, 0, 0.18);
  const icingFull = mergeGeometries([icingGeo, icingDot]);

  // Needle-spray card: a horizontal arched card + a narrow vertical card for volume
  function sprayGeometry(withVertical) {
    const bend = (g) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        p.setY(i, p.getY(i) - 0.2 * x * x - 0.35 * z * z);
      }
    };
    const a = new THREE.PlaneGeometry(1, 0.5, 8, 3);
    a.translate(0.5, 0, 0);
    a.rotateX(-Math.PI / 2);
    bend(a);
    const parts = [a];
    if (withVertical) {
      const b = new THREE.PlaneGeometry(1, 0.28, 8, 1);
      b.translate(0.5, 0, 0);
      bend(b);
      parts.push(b);
    }
    const g = mergeGeometries(parts);
    g.computeVertexNormals();
    return g;
  }

  // ============================================
  // MATERIALS
  // ============================================
  const M = {
    spray: new THREE.MeshStandardMaterial({
      map: sprayTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.78, metalness: 0,
      alphaToCoverage: !lite
    }),
    snowSpray: new THREE.MeshStandardMaterial({
      map: snowSprayTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.95, color: '#ffffff'
    }),
    treeCore: new THREE.MeshStandardMaterial({ color: '#0f2c1b', roughness: 1 }),
    trunk: new THREE.MeshStandardMaterial({ color: '#4a2f1c', roughness: 0.95 }),
    snow: new THREE.MeshStandardMaterial({ color: C.snow, roughness: 0.88 }),
    gold: new THREE.MeshStandardMaterial({ color: '#E7BC5C', metalness: 1, roughness: 0.2 }),
    champagne: new THREE.MeshStandardMaterial({ color: '#EFD9AE', metalness: 0.85, roughness: 0.32 }),
    redGloss: new THREE.MeshStandardMaterial({ color: '#B0172A', metalness: 0.35, roughness: 0.14 }),
    redSatin: new THREE.MeshStandardMaterial({ color: '#A3121F', metalness: 0.15, roughness: 0.36 }),
    goldRibbon: new THREE.MeshStandardMaterial({ color: '#E2B857', metalness: 0.85, roughness: 0.28 }),
    garland: new THREE.MeshStandardMaterial({ color: '#F0D493', metalness: 0.95, roughness: 0.18 }),
    greenVelvet: new THREE.MeshStandardMaterial({ color: '#0F3B29', metalness: 0.05, roughness: 0.55 }),
    cookie: new THREE.MeshStandardMaterial({ color: C.cookie, roughness: 0.78 }),
    icing: new THREE.MeshStandardMaterial({ color: '#FFFDF7', roughness: 0.45 }),
    paper: (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.48, metalness: 0.04 }),
    contact: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.5 })
  };

  // ============================================
  // TREE
  // ============================================
  const tree = new THREE.Group();
  scene.add(tree);

  // Silhouette: slightly concave fir profile
  const profile = (t) => TREE.radius * Math.pow(1 - t, 1.08);
  const surfaceRadius = (y) => {
    const t = clamp01((y - TREE.baseY) / TREE.height);
    return profile(t) * 0.9 + 0.06;
  };

  const sprayGeo = sprayGeometry(true);
  const snowGeo = sprayGeometry(false);

  const layers = lite ? 30 : 44;
  const sprays = [];
  const snowy = [];
  const parent = new THREE.Object3D();
  const child = new THREE.Object3D();
  const tmpM = new THREE.Matrix4();
  const dummy = new THREE.Object3D();

  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const y = TREE.baseY + t * TREE.height * 0.97;
    const r = profile(t) + 0.15;
    const count = Math.max(4, Math.round((lite ? 9 : 13) * (1 - t) + 4));
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * TAU + l * 0.61 + (rnd() - 0.5) * 0.4;
      const len = r * (0.8 + rnd() * 0.3);
      // lower boughs droop, the crown points up toward the star
      const droop = t > 0.9 ? -0.55 : lerp(0.42, 0.05, t) + (rnd() - 0.5) * 0.12;
      const shade = lerp(0.62, 0.92, t) * (0.85 + rnd() * 0.2);
      parent.position.set(0, y + (rnd() - 0.5) * 0.08, 0);
      parent.rotation.set(0, ang, -droop, 'YZX');
      parent.scale.set(1, 1, 1);
      parent.updateMatrix();

      // main bough
      child.position.set(0.04, 0, 0);
      child.rotation.set((rnd() - 0.5) * 0.5, 0, 0);
      child.scale.set(len, len * 0.85, 0.5 + len * 0.3);
      child.updateMatrix();
      sprays.push({ m: tmpM.multiplyMatrices(parent.matrix, child.matrix).clone(), shade });

      // side shoots along the bough, for layered fullness
      const shoots = lite ? 1 : 2;
      for (let s = 0; s < shoots; s++) {
        const f = 0.3 + rnd() * 0.35;
        const sl = len * (0.45 + rnd() * 0.2);
        child.position.set(f * len, -0.17 * f * f * len, 0);
        child.rotation.set((rnd() - 0.5) * 0.6, (s % 2 ? 1 : -1) * (0.45 + rnd() * 0.35), 0.05 + rnd() * 0.1);
        child.scale.set(sl, sl * 0.85, 0.4 + sl * 0.3);
        child.updateMatrix();
        sprays.push({ m: tmpM.multiplyMatrices(parent.matrix, child.matrix).clone(), shade: shade * 0.9 });
      }

      // a dusting of snow on some lower and middle boughs
      if (t > 0.05 && t < 0.8 && rnd() < 0.16) {
        child.position.set(0.06, 0.035 * len, 0);
        child.rotation.set(0, 0, 0);
        child.scale.set(len * 0.95, len * 0.85, 0.5 + len * 0.3);
        child.updateMatrix();
        snowy.push(tmpM.multiplyMatrices(parent.matrix, child.matrix).clone());
      }
    }
  }

  const foliage = new THREE.InstancedMesh(sprayGeo, M.spray, sprays.length);
  const tint = new THREE.Color();
  sprays.forEach((s, i) => {
    foliage.setMatrixAt(i, s.m);
    tint.setRGB(s.shade * (0.9 + rnd() * 0.08), s.shade, s.shade * (0.88 + rnd() * 0.1));
    foliage.setColorAt(i, tint);
  });
  foliage.castShadow = !lite;
  foliage.receiveShadow = !lite;
  tree.add(foliage);

  const snowOnBoughs = new THREE.InstancedMesh(snowGeo, M.snowSpray, Math.max(1, snowy.length));
  snowOnBoughs.count = snowy.length;
  snowy.forEach((m, i) => snowOnBoughs.setMatrixAt(i, m));
  tree.add(snowOnBoughs);

  const core = new THREE.Mesh(new THREE.ConeGeometry(TREE.radius * 0.62, TREE.height * 0.88, 24), M.treeCore);
  core.position.y = TREE.baseY + TREE.height * 0.44;
  tree.add(core);

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 1.0, 12), M.trunk);
  trunk.position.y = 0.5;
  tree.add(trunk);

  // ---------- Champagne-gold bead garland, swagged around the tree ----------
  (function buildGarland() {
    const turns = 3.2;
    const spacing = lite ? 0.085 : 0.06;
    const pts = [];
    const samples = 1600;
    for (let i = 0; i <= samples; i++) {
      const s = i / samples;
      const y0 = TREE.baseY + 0.5 + s * TREE.height * 0.72;
      const a = s * turns * TAU + 0.9;
      // gentle swag between hanging points
      const drape = -0.12 * Math.pow(Math.abs(Math.sin(a * 2)), 1.4);
      const r = surfaceRadius(y0) * 1.02 + 0.05;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y0 + drape, -Math.sin(a) * r));
    }
    // resample at an even spacing
    const beads = [];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      acc += pts[i].distanceTo(pts[i - 1]);
      if (acc >= spacing) { beads.push(pts[i]); acc = 0; }
    }
    const beadMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), M.garland, beads.length);
    beads.forEach((p, i) => {
      dummy.position.copy(p);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.03);
      dummy.updateMatrix();
      beadMesh.setMatrixAt(i, dummy.matrix);
    });
    beadMesh.castShadow = !lite;
    tree.add(beadMesh);
  })();

  // ---------- Ornaments (gold / red / champagne baubles) ----------
  const orbGeo = new THREE.SphereGeometry(1, lite ? 16 : 28, lite ? 12 : 20);
  const orbCapGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.28, 12);
  orbCapGeo.translate(0, 1.05, 0);
  const orbMats = [M.gold, M.redGloss, M.champagne];
  const orbCount = lite ? 30 : 50;
  const orbs = [];
  for (let i = 0; i < orbCount; i++) {
    const t = 0.05 + (i / orbCount) * 0.78 + (rnd() - 0.5) * 0.04;
    const y = TREE.baseY + t * TREE.height;
    const ang = -Math.PI / 2 + (rnd() - 0.5) * Math.PI * 1.6;
    const r = surfaceRadius(y) * 0.97;
    const size = (0.085 + rnd() * 0.06) * (1.2 - t * 0.55);
    const kind = rnd() < 0.42 ? 0 : rnd() < 0.6 ? 1 : 2;
    orbs.push({
      kind, size, phase: rnd() * TAU, sway: i % 3 === 0,
      pos: new THREE.Vector3(Math.cos(ang) * r, y - 0.1, -Math.sin(ang) * r)
    });
  }
  const orbMeshes = orbMats.map((mat, k) => {
    const n = orbs.filter((o) => o.kind === k).length;
    const mesh = new THREE.InstancedMesh(orbGeo, mat, Math.max(1, n));
    mesh.count = n;
    mesh.castShadow = !lite;
    tree.add(mesh);
    return mesh;
  });
  const orbCaps = new THREE.InstancedMesh(orbCapGeo, M.gold, orbs.length);
  tree.add(orbCaps);
  {
    const counters = [0, 0, 0];
    orbs.forEach((o) => { o.index = counters[o.kind]++; });
  }
  function placeOrnaments(time) {
    orbs.forEach((o, i) => {
      // hanging pendulum: barely-there sway around the hook
      const s = o.sway ? Math.sin(time * 1.1 + o.phase) : 0;
      dummy.position.set(o.pos.x + s * 0.012, o.pos.y + Math.abs(s) * 0.002, o.pos.z);
      dummy.rotation.set(0, o.phase + time * 0.05 * (o.sway ? 1 : 0), s * 0.08);
      dummy.scale.setScalar(o.size);
      dummy.updateMatrix();
      orbMeshes[o.kind].setMatrixAt(o.index, dummy.matrix);
      orbCaps.setMatrixAt(i, dummy.matrix);
    });
    orbMeshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    orbCaps.instanceMatrix.needsUpdate = true;
  }
  placeOrnaments(0);

  // ---------- Gingerbread cookies + red satin bows on the tree ----------
  const outward = (ang) => ang + Math.PI / 2;
  const treeCookieN = lite ? 5 : 8;
  const treeCookies = new THREE.InstancedMesh(cookieGeo, M.cookie, treeCookieN);
  const treeIcing = new THREE.InstancedMesh(icingFull, M.icing, treeCookieN);
  for (let i = 0; i < treeCookieN; i++) {
    const t = 0.14 + (i / treeCookieN) * 0.62 + rnd() * 0.04;
    const y = TREE.baseY + t * TREE.height;
    const ang = -Math.PI / 2 + (i % 2 ? 1 : -1) * (0.25 + rnd() * 0.7);
    const r = surfaceRadius(y) * 1.02;
    dummy.position.set(Math.cos(ang) * r, y - 0.05, -Math.sin(ang) * r);
    dummy.rotation.set(0, outward(ang), (rnd() - 0.5) * 0.5);
    dummy.scale.setScalar(0.13 + (1 - t) * 0.05);
    dummy.updateMatrix();
    treeCookies.setMatrixAt(i, dummy.matrix);
    treeIcing.setMatrixAt(i, dummy.matrix);
  }
  treeCookies.castShadow = !lite;
  tree.add(treeCookies, treeIcing);

  const treeBowN = lite ? 3 : 4;
  const treeBows = new THREE.InstancedMesh(bowGeo, M.redSatin, treeBowN);
  for (let i = 0; i < treeBowN; i++) {
    const t = 0.18 + (i / treeBowN) * 0.6;
    const y = TREE.baseY + t * TREE.height;
    const ang = -Math.PI / 2 + (i % 2 ? -1 : 1) * (0.35 + rnd() * 0.5);
    const r = surfaceRadius(y) * 1.03;
    dummy.position.set(Math.cos(ang) * r, y, -Math.sin(ang) * r);
    // loops are modelled in the XY plane, so +Z (outward) is their front
    dummy.rotation.set(0.1, outward(ang), (rnd() - 0.5) * 0.3);
    dummy.scale.setScalar(0.34);
    dummy.updateMatrix();
    treeBows.setMatrixAt(i, dummy.matrix);
  }
  treeBows.castShadow = !lite;
  tree.add(treeBows);

  // ---------- Fairy lights (one draw call: reveal, twinkle, slow breathing on the GPU) ----------
  const spiralN = lite ? 100 : 190;
  const scatterN = lite ? 30 : 80;
  const lightN = spiralN + scatterN;
  const lPos = new Float32Array(lightN * 3);
  const lOrder = new Float32Array(lightN);
  const lPhase = new Float32Array(lightN);
  const lSize = new Float32Array(lightN);
  const lColor = new Float32Array(lightN * 3);
  const warm = [[1.0, 0.8, 0.38], [1.0, 0.86, 0.55], [1.0, 0.72, 0.3], [1.0, 0.93, 0.75]];
  for (let i = 0; i < lightN; i++) {
    let y; let ang; let order;
    if (i < spiralN) {
      const s = i / (spiralN - 1);
      y = TREE.baseY + 0.15 + s * TREE.height * 0.88;
      ang = s * 7.5 * TAU;
      order = s;
    } else {
      order = rnd();
      y = TREE.baseY + 0.15 + order * TREE.height * 0.88;
      ang = rnd() * TAU;
    }
    const r = surfaceRadius(y) * (1.0 + (rnd() - 0.5) * 0.08);
    lPos[i * 3] = Math.cos(ang) * r;
    lPos[i * 3 + 1] = y - 0.06;
    lPos[i * 3 + 2] = -Math.sin(ang) * r;
    lOrder[i] = order;
    lPhase[i] = rnd();
    lSize[i] = 0.2 + rnd() * 0.12;
    lColor.set(warm[(rnd() * warm.length) | 0], i * 3);
  }
  const lightGeo = new THREE.BufferGeometry();
  lightGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
  lightGeo.setAttribute('aOrder', new THREE.BufferAttribute(lOrder, 1));
  lightGeo.setAttribute('aPhase', new THREE.BufferAttribute(lPhase, 1));
  lightGeo.setAttribute('aSize', new THREE.BufferAttribute(lSize, 1));
  lightGeo.setAttribute('aColor', new THREE.BufferAttribute(lColor, 3));
  const lightMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uReveal: { value: 0 }, uProj: { value: 500 } },
    vertexShader: /* glsl */`
      attribute float aOrder; attribute float aPhase; attribute float aSize; attribute vec3 aColor;
      uniform float uTime; uniform float uReveal; uniform float uProj;
      varying vec3 vColor; varying float vA;
      void main(){
        float on = smoothstep(aOrder, aOrder + 0.06, uReveal);
        // independent twinkle
        float tw = 0.62 + 0.38 * sin(uTime * (0.8 + aPhase * 1.8) + aPhase * 37.0);
        // slow breathing wave travelling up the strand
        float breath = 0.78 + 0.22 * sin(uTime * 0.55 - aOrder * 9.0);
        // rare sparkle
        float flash = pow(max(0.0, sin(uTime * 0.33 + aPhase * 91.0)), 40.0);
        vA = on * clamp(tw * breath + flash * 0.9, 0.0, 1.5);
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uProj * (0.85 + 0.2 * tw + flash * 0.45) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float core = smoothstep(0.26, 0.0, d);
        float halo = exp(-d * d * 5.0) * 0.55;
        vec3 col = mix(vColor, vec3(1.0, 0.98, 0.9), core * 0.85);
        float a = clamp((core + halo) * vA, 0.0, 1.0);
        gl_FragColor = vec4(col * (core * 1.3 + halo) * vA, a);
      }`,
    ...GLOW_BLEND
  });
  tree.add(new THREE.Points(lightGeo, lightMat));

  // ---------- Star ----------
  const starGeo = new THREE.ExtrudeGeometry(starShape(0.36, 0.15), {
    depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2
  });
  starGeo.center();
  const starMat = new THREE.MeshStandardMaterial({
    color: '#FFD55A', metalness: 0.7, roughness: 0.22, emissive: '#FFB300', emissiveIntensity: 0
  });
  const star = new THREE.Mesh(starGeo, starMat);
  const starY = TREE.baseY + TREE.height + 0.18;
  star.position.set(0, starY, 0.05);
  tree.add(star);
  const sprite = (map, color, scale) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    s.scale.setScalar(scale);
    return s;
  };
  const starHalo = sprite(glowTex, '#FFD46A', 2.2);
  starHalo.position.set(0, starY, 0);
  const starRays = sprite(raysTex, '#FFE6A0', 2.8);
  starRays.position.set(0, starY, -0.02);
  tree.add(starHalo, starRays);
  const starLight = new THREE.PointLight('#ffd27a', 0, 4, 1.8);
  starLight.position.set(0, starY, 0.6);
  tree.add(starLight);

  // ============================================
  // SNOW GROUND (sculpted drifts, fades into the CSS snowdrift)
  // ============================================
  function terrainH(x, z) {
    const r = Math.hypot(x, z);
    let h = 0.012 * Math.sin(x * 2.1 + z * 1.3) + 0.01 * Math.sin(x * 3.7 - z * 2.9);
    const rise = smooth(3.0, 6.5, r) * (z > 0 ? 0.45 : 1);
    h += rise * (0.28 + 0.1 * Math.sin(x * 1.3) + 0.08 * Math.sin(z * 2.2));
    // soft heap around the trunk
    h += 0.12 * Math.exp(-(r * r) / 0.9);
    return h;
  }
  const groundGeo = new THREE.RingGeometry(0.001, 7, lite ? 64 : 112, lite ? 18 : 30);
  groundGeo.rotateX(-Math.PI / 2);
  {
    const p = groundGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, terrainH(p.getX(i), p.getZ(i)));
    groundGeo.computeVertexNormals();
  }
  const groundMat = new THREE.MeshStandardMaterial({
    color: C.snow, roughness: 0.9, transparent: true, alphaMap: groundAlpha, depthWrite: false
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = !lite;
  ground.renderOrder = -2;
  scene.add(ground);

  // Soft contact shadows (also the only shadows on mobile)
  function contactShadow(x, z, sx, sz, opacity, ry = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), M.contact.clone());
    m.material.opacity = opacity;
    m.rotation.set(-Math.PI / 2, 0, ry);
    m.scale.set(sx, sz, 1);
    m.position.set(x, terrainH(x, z) + 0.012, z);
    m.renderOrder = -1;
    scene.add(m);
    return m;
  }
  contactShadow(0, 0.2, 4.6, 4.2, lite ? 0.55 : 0.42);

  // Snow glints: tiny sparkles catching the light
  const glintN = lite ? 30 : 70;
  const gPos = new Float32Array(glintN * 3);
  const gSeed = new Float32Array(glintN);
  for (let i = 0; i < glintN; i++) {
    const a = -Math.PI / 2 + (rnd() - 0.5) * Math.PI * 1.7;
    const r = 1.2 + rnd() * 4.3;
    const x = Math.cos(a) * r;
    const z = -Math.sin(a) * r;
    gPos.set([x, terrainH(x, z) + 0.02, z], i * 3);
    gSeed[i] = rnd();
  }
  const glintGeo = new THREE.BufferGeometry();
  glintGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  glintGeo.setAttribute('aSeed', new THREE.BufferAttribute(gSeed, 1));
  const glintMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uProj: { value: 500 }, uFade: { value: 0 } },
    vertexShader: /* glsl */`
      attribute float aSeed; uniform float uTime; uniform float uProj; uniform float uFade;
      varying float vA;
      void main(){
        vA = pow(max(0.0, sin(uTime * (0.6 + aSeed) + aSeed * 50.0)), 14.0) * uFade;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (0.09 + aSeed * 0.06) * uProj / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vA;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        float rays = max(0.0, 1.0 - abs(c.x) * 16.0) + max(0.0, 1.0 - abs(c.y) * 16.0);
        float a = clamp((exp(-d * d * 9.0) + rays * 0.6 * (1.0 - d)) * vA, 0.0, 1.0);
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.88) * a, a);
      }`,
    ...GLOW_BLEND
  });
  scene.add(new THREE.Points(glintGeo, glintMat));

  // ============================================
  // ATMOSPHERE: in-scene snowfall + floating gold motes
  // ============================================
  function driftPoints(n, vertex, fragment) {
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) seed[i] = rnd();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uProj: { value: 500 }, uFade: { value: 0 } },
      vertexShader: vertex,
      fragmentShader: fragment,
      ...GLOW_BLEND
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    scene.add(p);
    return m;
  }

  const snowfallMat = driftPoints(lite ? 90 : 240, /* glsl */`
    attribute vec4 aSeed; uniform float uTime; uniform float uProj; uniform float uFade;
    varying float vA;
    void main(){
      float H = 8.5;
      float speed = 0.28 + aSeed.z * 0.4;
      float y = H - mod(aSeed.y * H + uTime * speed, H);
      vec3 pos = vec3((aSeed.x - 0.5) * 11.0, y, (aSeed.z - 0.5) * 7.0 + 0.6);
      pos.x += sin(uTime * (0.4 + aSeed.w * 0.5) + aSeed.w * 30.0) * 0.3 + uTime * 0.03;
      pos.x = mod(pos.x + 5.5, 11.0) - 5.5;
      vA = smoothstep(0.0, 0.6, y) * (1.0 - smoothstep(H - 1.0, H, y)) * uFade * (0.45 + aSeed.w * 0.45);
      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      gl_PointSize = (0.035 + aSeed.z * 0.045) * uProj / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`, /* glsl */`
    varying float vA;
    void main(){
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = smoothstep(1.0, 0.2, d) * vA;
      gl_FragColor = vec4(vec3(1.0) * a, a);
    }`);

  const moteMat = driftPoints(lite ? 20 : 46, /* glsl */`
    attribute vec4 aSeed; uniform float uTime; uniform float uProj; uniform float uFade;
    varying float vA;
    void main(){
      float life = 9.0 + aSeed.x * 7.0;
      float p = fract(uTime / life + aSeed.y);
      float ang = aSeed.z * 6.2831 + uTime * 0.05;
      float rad = 1.6 + aSeed.w * 2.2;
      vec3 pos = vec3(cos(ang) * rad, 0.4 + p * 6.4, sin(ang) * rad * 0.7 + 0.6);
      pos.x += sin(uTime * 0.4 + aSeed.x * 20.0) * 0.25;
      vA = smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.7, 1.0, p)) * uFade * (0.35 + aSeed.w * 0.5);
      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      gl_PointSize = (0.06 + aSeed.x * 0.08) * uProj / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`, /* glsl */`
    varying float vA;
    void main(){
      float d = length(gl_PointCoord - 0.5) * 2.0;
      if (d > 1.0) discard;
      float a = exp(-d * d * 4.0) * vA;
      gl_FragColor = vec4(vec3(1.0, 0.85, 0.5) * a, a);
    }`);

  // ============================================
  // GIFTS
  // ============================================
  const gifts = [];
  function mesh(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = !lite;
    m.receiveShadow = !lite;
    return m;
  }

  function simpleGift({ w, h, d, paper, ribbon, x, z, ry, bowTurn = 0 }) {
    const g = new THREE.Group();
    g.position.set(x, terrainH(x, z), z);
    g.rotation.y = ry;
    const body = mesh(roundedBox(w, h, d, 0.03), paper);
    body.position.y = h / 2;
    const rw = Math.min(w, d) * 0.15;
    const r1 = mesh(new THREE.BoxGeometry(w + 0.012, h + 0.008, rw), ribbon);
    const r2 = mesh(new THREE.BoxGeometry(rw, h + 0.008, d + 0.012), ribbon);
    r1.position.y = r2.position.y = h / 2;
    const bow = mesh(bowGeo, ribbon);
    bow.scale.setScalar(Math.min(w, d) * 0.55);
    bow.position.y = h + 0.004;
    bow.rotation.y = bowTurn;
    g.add(body, r1, r2, bow);
    g.userData.intro = gifts.length;
    gifts.push(g);
    scene.add(g);
    contactShadow(x, z, w * 1.7, d * 1.7, 0.5, ry);
    return g;
  }

  simpleGift({ w: 0.72, h: 1.08, d: 0.72, paper: M.paper(paperIvory), ribbon: M.redSatin, x: -0.95, z: 1.95, ry: 0.35, bowTurn: 0.4 });
  simpleGift({ w: 0.86, h: 0.56, d: 0.86, paper: M.paper(paperRed), ribbon: M.goldRibbon, x: -1.95, z: 1.35, ry: 0.6 });
  simpleGift({ w: 0.6, h: 0.5, d: 0.6, paper: M.paper(paperForest), ribbon: M.goldRibbon, x: 1.9, z: 1.5, ry: -0.5, bowTurn: -0.3 });
  simpleGift({ w: 0.46, h: 0.38, d: 0.46, paper: M.paper(paperRed), ribbon: M.goldRibbon, x: -1.6, z: 2.6, ry: 0.15, bowTurn: 0.8 });

  // ---------- Featured gift (interactive) ----------
  const F = { w: 1.0, hb: 0.7, lh: 0.2, d: 1.0, x: 0.75, z: 2.45, ry: -0.28 };
  const fw = F.w * 1.05;
  const fd = F.d * 1.05;
  const giftRoot = new THREE.Group();
  giftRoot.position.set(F.x, terrainH(F.x, F.z), F.z);
  giftRoot.rotation.y = F.ry;
  giftRoot.userData.intro = gifts.length;
  gifts.push(giftRoot);
  scene.add(giftRoot);
  contactShadow(F.x, F.z, 1.9, 1.9, 0.55, F.ry);

  const shaker = new THREE.Group();
  giftRoot.add(shaker);

  const fPaper = M.paper(paperLemon);
  fPaper.emissive = new THREE.Color('#FFB800');
  fPaper.emissiveIntensity = 0;
  const fBase = mesh(roundedBox(F.w, F.hb, F.d, 0.025), fPaper);
  fBase.position.y = F.hb / 2;
  shaker.add(fBase);

  // Glowing interior, revealed when the lid comes off
  const insideMat = new THREE.MeshStandardMaterial({
    color: '#5a3d12', emissive: '#FFC94A', emissiveIntensity: 0, roughness: 0.6
  });
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(F.w - 0.07, F.d - 0.07), insideMat);
  inside.rotation.x = -Math.PI / 2;
  inside.position.y = F.hb + 0.003;
  inside.visible = false;
  shaker.add(inside);

  const frw = F.w * 0.16;
  const baseRibbonGeoA = new THREE.BoxGeometry(F.w + 0.014, F.hb, frw); baseRibbonGeoA.translate(0, F.hb / 2, 0);
  const baseRibbonGeoB = new THREE.BoxGeometry(frw, F.hb, F.d + 0.014); baseRibbonGeoB.translate(0, F.hb / 2, 0);
  const baseRibbons = [mesh(baseRibbonGeoA, M.greenVelvet), mesh(baseRibbonGeoB, M.greenVelvet)];
  baseRibbons.forEach((r) => shaker.add(r));

  // Lid (its group origin is the lid's centre)
  const lidGroup = new THREE.Group();
  shaker.add(lidGroup);
  const lid = mesh(roundedBox(fw, F.lh, fd, 0.03), fPaper);
  const lidRibbonA = mesh(new THREE.BoxGeometry(fw + 0.014, F.lh + 0.012, frw), M.greenVelvet);
  const lidRibbonB = mesh(new THREE.BoxGeometry(frw, F.lh + 0.012, fd + 0.014), M.greenVelvet);
  lidGroup.add(lid, lidRibbonA, lidRibbonB);

  const LID = {
    closed: { x: 0, y: F.hb + F.lh / 2, z: 0, rx: 0, rz: 0 },
    up: { x: 0.08, y: F.hb + F.lh / 2 + 0.55, z: -0.04, rx: -0.14, rz: -0.32 },
    // leaning against the right side of the box, patterned top facing out
    rest: (() => {
      const tilt = 0.22;
      return {
        x: F.w / 2 + (F.lh / 2) * Math.cos(tilt) + (fw / 2) * Math.sin(tilt) + 0.01,
        y: (fw / 2) * Math.cos(tilt) + (F.lh / 2) * Math.sin(tilt),
        z: 0.04,
        rx: 0,
        rz: -(Math.PI / 2 - tilt)
      };
    })()
  };

  const fBow = mesh(bowGeo, M.greenVelvet);
  const fBowScale = 0.62;
  const BOW = {
    home: new THREE.Vector3(0, F.hb + F.lh + 0.004, 0),
    land: new THREE.Vector3(-0.8, 0.02, 0.6)
  };
  fBow.scale.setScalar(fBowScale);
  fBow.position.copy(BOW.home);
  shaker.add(fBow);

  // Light from inside the box
  const giftLight = new THREE.PointLight('#FFC24A', 0, 5, 1.5);
  giftLight.position.set(0, F.hb + 0.6, 0.45);
  shaker.add(giftLight);

  const beamGeo = new THREE.CylinderGeometry(0.75, 0.42, 2.6, 40, 1, true);
  beamGeo.translate(0, 1.3, 0);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uI: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uI; uniform float uTime; varying vec2 vUv;
      void main(){
        float fade = pow(1.0 - vUv.y, 2.0) * smoothstep(0.0, 0.06, vUv.y);
        float rays = 0.55 + 0.45 * sin(vUv.x * 6.2831 * 7.0 + uTime * 0.7) * sin(vUv.x * 6.2831 * 3.0 - uTime * 0.45);
        float a = fade * rays * uI * 0.42;
        gl_FragColor = vec4(vec3(1.0, 0.84, 0.45) * a, a);
      }`,
    ...GLOW_BLEND,
    side: THREE.DoubleSide
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = F.hb;
  beam.visible = false;
  shaker.add(beam);

  const sparkN = lite ? 60 : 120;
  const sparkSeed = new Float32Array(sparkN * 3);
  for (let i = 0; i < sparkN * 3; i++) sparkSeed[i] = rnd();
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sparkN * 3), 3));
  sparkGeo.setAttribute('aRand', new THREE.BufferAttribute(sparkSeed, 3));
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uFade: { value: 0 }, uProj: { value: 500 } },
    vertexShader: /* glsl */`
      attribute vec3 aRand; uniform float uT; uniform float uFade; uniform float uProj;
      varying float vA; varying float vStar;
      void main(){
        float life = 2.4 + aRand.x * 1.8;
        float tt = uT - aRand.y * 2.0;
        float p = fract(max(tt, 0.0) / life);
        float ang = aRand.z * 6.2831 + p * 3.2;
        float rad = 0.12 + p * (0.3 + aRand.x * 0.45);
        vec3 pos = vec3(cos(ang) * rad, p * (1.7 + aRand.y * 1.3), sin(ang) * rad);
        vA = step(0.0, tt) * smoothstep(0.0, 0.1, p) * (1.0 - smoothstep(0.55, 1.0, p)) * uFade;
        vStar = step(0.72, aRand.x);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = (0.07 + aRand.x * 0.1 + vStar * 0.1) * uProj / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vA; varying float vStar;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        float core = exp(-d * d * 7.0);
        float rays = vStar * (max(0.0, 1.0 - abs(c.x) * 14.0) + max(0.0, 1.0 - abs(c.y) * 14.0)) * (1.0 - d);
        float a = clamp((core + rays * 0.8) * vA, 0.0, 1.0);
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.5) * a, a);
      }`,
    ...GLOW_BLEND
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.position.y = F.hb;
  sparks.frustumCulled = false;
  sparks.visible = false;
  shaker.add(sparks);

  // Surprise: an iced gingerbread star rises out of the light
  const surprise = new THREE.Group();
  surprise.add(new THREE.Mesh(cookieGeo, M.cookie), new THREE.Mesh(icingFull, M.icing));
  const surpriseHalo = sprite(raysTex, '#FFDC8A', 3.2);
  surpriseHalo.position.z = -0.4;
  surprise.add(surpriseHalo);
  surprise.visible = false;
  const surpriseLow = F.hb - 0.35;
  const surpriseHigh = F.hb + 1.35;
  const surpriseScale = 0.4;
  surprise.position.y = surpriseLow;
  shaker.add(surprise);

  const giftHalo = sprite(glowTex, '#FFD36A', 2.8);
  giftHalo.position.y = F.hb + 0.9;
  shaker.add(giftHalo);

  // ============================================
  // PLUM CAKE ON A CHAMPAGNE-GOLD STAND (the bakery touch)
  // ============================================
  const stand = new THREE.Group();
  {
    const sx = -2.6;
    const sz = 2.3;
    stand.position.set(sx, terrainH(sx, sz), sz);
    stand.rotation.y = 0.3;
    const foot = mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.05, 40), M.champagne);
    foot.position.y = 0.025;
    const stem = mesh(new THREE.CylinderGeometry(0.045, 0.085, 0.42, 20), M.champagne);
    stem.position.y = 0.26;
    const plate = mesh(new THREE.CylinderGeometry(0.52, 0.48, 0.035, 48), M.champagne);
    plate.position.y = 0.49;
    const rimRing = mesh(new THREE.TorusGeometry(0.515, 0.014, 8, 64), M.champagne);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.508;
    const cake = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.36, 48),
      new THREE.MeshStandardMaterial({ color: C.plum, roughness: 0.85 }));
    cake.position.y = 0.69;
    const icing = mesh(new THREE.CylinderGeometry(0.415, 0.415, 0.07, 48), M.icing);
    icing.position.y = 0.875;
    const dripGeo = new THREE.CapsuleGeometry(0.034, 0.06, 4, 8);
    const drips = new THREE.InstancedMesh(dripGeo, M.icing, 16);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const len = 0.6 + rnd() * 0.9;
      dummy.position.set(Math.cos(a) * 0.41, 0.82 - len * 0.04, Math.sin(a) * 0.41);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, len, 0.7);
      dummy.updateMatrix();
      drips.setMatrixAt(i, dummy.matrix);
    }
    const berryMat = new THREE.MeshStandardMaterial({ color: '#B3121F', roughness: 0.18, metalness: 0.2 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1F5A3A', roughness: 0.5 });
    [[0, 0], [0.07, 0.05], [-0.05, 0.07]].forEach(([x, z]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), berryMat);
      b.position.set(x, 0.95, z);
      stand.add(b);
    });
    [[-0.13, 0, 0.5], [0.14, -0.03, -0.6]].forEach(([x, z, r]) => {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 6), leafMat);
      leaf.scale.set(1.3, 0.12, 0.5);
      leaf.position.set(x, 0.925, z);
      leaf.rotation.y = r;
      stand.add(leaf);
    });
    stand.add(foot, stem, plate, rimRing, cake, icing, drips);
    contactShadow(sx, sz, 1.2, 1.2, 0.45);
  }
  scene.add(stand);

  // ============================================
  // GIFT STATE MACHINE
  // One pose function of "o" (seconds into the opening). Closing replays
  // the same choreography backwards, without the shake.
  // ============================================
  const gift = { state: 'closed', t0: 0, hover: 0, hoverTarget: 0, surpriseFired: false };
  const OPEN_END = 3.6;
  let clock = 0;
  let onSurprise = null;
  const vA = new THREE.Vector3();

  function setGiftPose(o, withShake) {
    // 1. anticipation squash + shake
    const sh = withShake ? Math.sin(Math.PI * range(o, 0.12, 0.85)) : 0;
    const squash = withShake ? Math.sin(Math.PI * range(o, 0, 0.18)) * 0.05 : 0;
    shaker.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    shaker.rotation.z = Math.sin(o * 40) * 0.065 * sh;
    shaker.rotation.x = Math.sin(o * 31 + 1) * 0.035 * sh;
    shaker.position.y = Math.abs(Math.sin(o * 20)) * 0.045 * sh;

    // 2. ribbon loosens: slides down the sides
    const pr = easeInOut(range(o, 0.7, 1.35));
    const rs = Math.max(0.001, 1 - pr);
    baseRibbons.forEach((r) => { r.scale.y = rs; });
    lidRibbonA.scale.x = rs;
    lidRibbonB.scale.z = rs;
    lidRibbonA.visible = lidRibbonB.visible = rs > 0.01;

    // 3. bow pops off and lands in the snow
    const pb = range(o, 0.75, 1.7);
    const pbE = easeInOut(pb);
    vA.copy(BOW.home).lerp(BOW.land, pbE);
    vA.y += Math.sin(pb * Math.PI) * 0.75;
    fBow.position.copy(vA);
    fBow.rotation.set(Math.sin(pb * Math.PI) * 1.4, pbE * 2.4, Math.sin(pb * Math.PI) * 0.5);

    // 4. lid lifts, glides and leans against the box
    const p1 = easeOutCubic(range(o, 1.25, 1.7));
    const p2 = easeInOut(range(o, 1.6, 2.5));
    const settle = Math.sin(range(o, 2.5, 3.0) * Math.PI * 2) * 0.035 * (1 - range(o, 2.5, 3.0));
    const L = LID;
    const mix = (k) => lerp(lerp(L.closed[k], L.up[k], p1), L.rest[k], p2);
    lidGroup.position.set(mix('x'), mix('y') + Math.sin(p2 * Math.PI) * 0.12, mix('z'));
    lidGroup.rotation.set(mix('rx'), 0, mix('rz') + settle);

    // 5. warm light from inside
    const pg = easeOutCubic(range(o, 1.35, 2.4));
    const breathe = 0.9 + 0.1 * Math.sin(clock * 2.1);
    inside.visible = pg > 0.001;
    insideMat.emissiveIntensity = 2.4 * pg * breathe;
    giftLight.intensity = 4.5 * pg * breathe;
    beam.visible = pg > 0.001;
    beamMat.uniforms.uI.value = pg * breathe;
    giftHalo.material.opacity = 0.5 * pg * breathe;

    // 6. particles
    sparks.visible = o > 1.5;
    sparkMat.uniforms.uT.value = Math.max(0, o - 1.5);
    sparkMat.uniforms.uFade.value = range(o, 1.5, 2.0);

    // 7. the surprise rises, turns once, then floats
    const ps = range(o, 1.9, 3.4);
    surprise.visible = ps > 0;
    const rise = easeOutCubic(ps);
    surprise.position.y = lerp(surpriseLow, surpriseHigh, rise) + Math.sin(clock * 1.4) * 0.05 * ps;
    surprise.scale.setScalar(surpriseScale * easeOutBack(range(o, 1.9, 2.6), 1.2));
    surprise.rotation.set(0, -F.ry + (1 - rise) * TAU * 0.5 + Math.sin(clock * 0.8) * 0.3 * ps, Math.sin(clock * 1.1) * 0.05);
    surpriseHalo.material.opacity = 0.55 * range(o, 2.4, 3.4) * breathe;
    surpriseHalo.material.rotation = clock * 0.15;
  }

  function updateGift(dt) {
    gift.hover += (gift.hoverTarget - gift.hover) * Math.min(1, dt * 8);
    if (gift.state === 'closed') {
      // idle: a slow warm glint invites the click
      const invite = Math.pow(Math.max(0, Math.sin(clock * 0.9)), 6);
      giftRoot.position.y = terrainH(F.x, F.z) + gift.hover * 0.06;
      fPaper.emissiveIntensity = 0.04 * invite + gift.hover * 0.06;
      giftHalo.material.opacity = gift.hover * 0.22 + invite * 0.08;
      return;
    }
    giftRoot.position.y = terrainH(F.x, F.z);
    fPaper.emissiveIntensity = 0;
    if (gift.state === 'opening') {
      const o = clock - gift.t0;
      setGiftPose(o, true);
      if (!gift.surpriseFired && o > 2.9) {
        gift.surpriseFired = true;
        if (onSurprise) onSurprise();
      }
      if (o > OPEN_END) gift.state = 'open';
    } else if (gift.state === 'open') {
      setGiftPose(OPEN_END + (clock - gift.t0 - OPEN_END), false);
    } else if (gift.state === 'closing') {
      const c = range(clock - gift.t0, 0, 1.3);
      setGiftPose(lerp(OPEN_END, 0.6, easeInOut(c)), false);
      if (c >= 1) {
        gift.state = 'closed';
        setGiftPose(0, false);
      }
    }
  }
  setGiftPose(0, false);

  // ============================================
  // INTRO + IDLE
  // ============================================
  function applyIntro(t) {
    const tIn = easeOutCubic(range(t, 0, 1.6));
    tree.scale.set(lerp(0.9, 1, tIn), lerp(0.84, 1, tIn), lerp(0.9, 1, tIn));
    tree.position.y = lerp(-0.25, 0, tIn) + Math.sin(t * 0.6) * 0.012;
    const br = 1 + Math.sin(t * 0.55) * 0.004; // very subtle breathing
    tree.scale.x *= br;
    tree.scale.z *= br;

    gifts.forEach((g) => {
      const p = easeOutBack(range(t, 0.6 + g.userData.intro * 0.12, 1.3 + g.userData.intro * 0.12));
      g.scale.setScalar(Math.max(0.001, lerp(0.6, 1, p)));
      g.visible = p > 0.001;
    });

    const reveal = range(t, 0.9, 3.1) * 1.08;
    lightMat.uniforms.uReveal.value = reveal;
    const glow = easeOutCubic(range(t, 1.2, 3.4));
    treeGlows.forEach((l, i) => { l.intensity = (lite ? 7 : 4.2) * glow * (0.92 + 0.08 * Math.sin(t * 1.7 + i * 2)); });
    bounce.intensity = 2.2 * glow;

    const ps = easeOutCubic(range(t, 2.8, 3.8));
    const pulse = 0.86 + 0.14 * Math.sin(t * 1.5);
    starMat.emissiveIntensity = 1.5 * ps * pulse;
    starHalo.material.opacity = 0.8 * ps * pulse;
    starHalo.scale.setScalar(lerp(1.2, 2.3, ps) * (0.96 + 0.04 * Math.sin(t * 1.5)));
    starRays.material.opacity = 0.42 * ps * (0.8 + 0.2 * Math.sin(t * 0.9));
    starRays.material.rotation = t * 0.06;
    starLight.intensity = 3 * ps;
    star.rotation.z = Math.sin(t * 0.7) * 0.03;
    star.rotation.y = Math.sin(t * 0.4) * 0.12;

    moteMat.uniforms.uFade.value = range(t, 2.0, 4.0);
    snowfallMat.uniforms.uFade.value = range(t, 0.5, 2.5);
    glintMat.uniforms.uFade.value = range(t, 2.5, 4.0);
  }

  // ============================================
  // CAMERA FIT + PICKING HELPERS
  // ============================================
  let cssW = 1;
  let cssH = 1;
  let prScale = 1;
  function applySize() {
    const pr = Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 1.75) * prScale;
    renderer.setPixelRatio(pr);
    renderer.setSize(cssW, cssH, false);
    const aspect = cssW / cssH;
    camera.aspect = aspect;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const needH = 8.3;
    const needW = 7.6;
    const d = Math.max(needH / (2 * tan), needW / (2 * tan * aspect));
    camBase.set(0, 3.6 + d * 0.06, d);
    camTarget.set(0, 2.95, 0.6);
    camera.updateProjectionMatrix();
    const viewH = cssH * pr / (2 * tan);
    [lightMat, sparkMat, moteMat, snowfallMat, glintMat].forEach((m) => { m.uniforms.uProj.value = viewH; });
  }
  function resize(w, h) {
    cssW = Math.max(1, w);
    cssH = Math.max(1, h);
    applySize();
  }

  function updateCamera() {
    camera.position.set(camBase.x + pointer.x * 0.55, camBase.y - pointer.y * 0.3, camBase.z);
    camera.lookAt(camTarget);
  }

  // Featured-gift corners (local) used to place the HTML hit-area button
  const giftCorners = [];
  [-fw / 2, fw / 2].forEach((x) => {
    [0, F.hb + F.lh + 0.32].forEach((y) => {
      [-fd / 2, fd / 2].forEach((z) => giftCorners.push(new THREE.Vector3(x, y, z)));
    });
  });
  const v3 = new THREE.Vector3();
  function project(vLocal, obj) {
    v3.copy(vLocal).applyMatrix4(obj.matrixWorld).project(camera);
    return { x: (v3.x * 0.5 + 0.5) * cssW, y: (-v3.y * 0.5 + 0.5) * cssH };
  }
  function getGiftRect() {
    giftRoot.updateMatrixWorld();
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    giftCorners.forEach((c) => {
      const p = project(c, giftRoot);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  function getSurpriseAnchor() {
    shaker.updateMatrixWorld();
    return project(new THREE.Vector3(0, surpriseHigh + 0.55, 0), shaker);
  }

  function tick(t) {
    clock = t;
    applyIntro(t);
    placeOrnaments(t);
    lightMat.uniforms.uTime.value = t;
    moteMat.uniforms.uTime.value = t;
    snowfallMat.uniforms.uTime.value = t;
    glintMat.uniforms.uTime.value = t;
    beamMat.uniforms.uTime.value = t;
  }

  // ============================================
  // PUBLIC API
  // ============================================
  return {
    resize,
    update(t, dt) {
      tick(t);
      updateGift(dt);
      updateCamera();
      renderer.render(scene, camera);
    },
    // Reduced motion: final state, no idle movement
    renderStatic() {
      tick(8);
      snowfallMat.uniforms.uFade.value = 0.6;
      if (gift.state === 'opening' || gift.state === 'open') {
        gift.state = 'open';
        setGiftPose(4.2, false);
        sparks.visible = true;
      } else {
        gift.state = 'closed';
        setGiftPose(0, false);
        giftRoot.position.y = terrainH(F.x, F.z);
        fPaper.emissiveIntensity = 0;
        giftHalo.material.opacity = 0;
      }
      pointer.x = pointer.y = 0;
      updateCamera();
      renderer.render(scene, camera);
    },
    // pointer is already smoothed by the controller (-1..1)
    setPointer(x, y) { pointer.x = x; pointer.y = y; },
    // Dynamic resolution: the controller lowers this if frames run slow
    setQuality(scale) {
      const s = Math.max(0.5, Math.min(1, scale));
      if (Math.abs(s - prScale) < 0.01) return;
      prScale = s;
      applySize();
    },
    get quality() { return prScale; },
    setGiftHover(on) { gift.hoverTarget = on ? 1 : 0; },
    toggleGift() {
      if (gift.state === 'closed') {
        gift.state = 'opening';
        gift.t0 = clock;
        gift.surpriseFired = false;
        return true;
      }
      if (gift.state === 'open' || gift.state === 'opening') {
        gift.state = 'closing';
        gift.t0 = clock;
        return false;
      }
      return false;
    },
    get giftState() { return gift.state; },
    set onSurprise(fn) { onSurprise = fn; },
    getGiftRect,
    getSurpriseAnchor,
    dispose() {
      renderer.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      });
    }
  };
}
