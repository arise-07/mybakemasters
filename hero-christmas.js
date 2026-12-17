/* ==========================================
   BAKE MASTERS - CHRISTMAS HERO · CONTROLLER
   - One rAF loop for the whole hero (paused off-screen / hidden tab)
   - Snowfall (3 depths), gold bokeh and Santa's sparkle trail on 2D canvases
   - Santa's sleigh (inline SVG), passing occasionally
   - Lazy-loads the Three.js scene (hero-christmas-scene.js)
   - Featured-gift button, mouse parallax, reduced-motion + no-WebGL fallbacks
   ========================================== */

(function () {
  'use strict';

  const hero = document.querySelector('.xmas-hero');
  if (!hero) return;

  // Tells the inline failsafe in the hero markup that we're in control
  window.xmasHeroStarted = true;

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileMQ = window.matchMedia('(max-width: 767px)');
  const stackedMQ = window.matchMedia('(max-width: 899px)');
  const fineMQ = window.matchMedia('(hover: hover) and (pointer: fine)');
  const lowPower = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
    (navigator.deviceMemory && navigator.deviceMemory <= 2);
  const lite = mobileMQ.matches || !!lowPower;
  let reduced = reduceMQ.matches;

  const els = {
    content: hero.querySelector('.xmas-content'),
    stage: hero.querySelector('.xmas-stage'),
    gl: hero.querySelector('.xmas-gl'),
    back: hero.querySelector('.xmas-snow--back'),
    front: hero.querySelector('.xmas-snow--front'),
    santa: hero.querySelector('.xmas-santa'),
    giftBtn: hero.querySelector('.xmas-gift-btn'),
    surprise: hero.querySelector('.xmas-surprise')
  };

  // ============================================
  // CONFIGURATION
  // ============================================
  const CONFIG = {
    snow: lite ? { back: 55, front: 5, bokeh: 6 } : { back: 120, front: 14, bokeh: 12 },
    // Santa flies right -> left on repeat: ~12-18s from one appearance to the next
    santa: { firstPass: 2.2, minGap: 3.5, maxGap: 6.5, minDuration: lite ? 8 : 9, maxDuration: lite ? 10 : 11.5 },
    surprise: {
      title: 'Merry Christmas!',
      text: 'With love, from all of us at Bake Masters.'
    }
  };

  // ============================================
  // LAYOUT: hero fills the screen below top bar + navbar
  // ============================================
  function setOffset() {
    const top = hero.getBoundingClientRect().top + window.scrollY;
    const offset = top < window.innerHeight * 0.4 ? Math.round(top) : 0;
    hero.style.setProperty('--xmas-offset', offset + 'px');
  }

  const size = { w: 1, h: 1, contentTop: 0, contentRight: 0, stageX: 0, stageY: 0, stageW: 1, stageH: 1 };
  function measure() {
    const hr = hero.getBoundingClientRect();
    size.w = hr.width;
    size.h = hr.height;
    const cr = els.content.getBoundingClientRect();
    // first line of copy (the eyebrow), ignoring the block's padding
    const first = els.content.firstElementChild;
    const fr = first ? first.getBoundingClientRect() : cr;
    size.textTop = fr.top - hr.top;
    size.textRight = cr.right - hr.left;
    size.contentTop = cr.top - hr.top;
    size.contentBottom = cr.bottom - hr.top;
    size.contentRight = cr.right - hr.left;
    const sr = els.stage.getBoundingClientRect();
    size.stageX = sr.left - hr.left;
    size.stageY = sr.top - hr.top;
    size.stageW = sr.width;
    size.stageH = sr.height;
  }

  // ============================================
  // 2D CANVAS LAYERS (snow, bokeh, sparkle trail)
  // ============================================
  function makeLayer(canvas) {
    return { canvas, ctx: canvas ? canvas.getContext('2d') : null, dpr: 1 };
  }
  const back = makeLayer(els.back);
  const front = makeLayer(els.front);

  function sizeLayer(L) {
    if (!L.ctx) return;
    L.dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 1.5);
    L.canvas.width = Math.round(size.w * L.dpr);
    L.canvas.height = Math.round(size.h * L.dpr);
    L.ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  }

  function radialSprite(px, stops) {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr;
    g.fillRect(0, 0, px, px);
    return c;
  }
  const flakeSprite = radialSprite(32, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']]);
  const softSprite = radialSprite(64, [[0, 'rgba(255,255,255,0.85)'], [0.45, 'rgba(255,255,255,0.32)'], [1, 'rgba(255,255,255,0)']]);
  const bokehSprite = radialSprite(64, [[0, 'rgba(255,214,120,0.5)'], [0.55, 'rgba(255,200,90,0.16)'], [1, 'rgba(255,200,90,0)']]);
  const goldSprite = radialSprite(32, [[0, 'rgba(255,246,214,1)'], [0.3, 'rgba(255,214,110,0.8)'], [1, 'rgba(255,190,60,0)']]);
  const glintSprite = (function () {
    const px = 48;
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    g.drawImage(goldSprite, px * 0.3, px * 0.3, px * 0.4, px * 0.4);
    const ray = (horizontal) => {
      const gr = horizontal
        ? g.createLinearGradient(0, 0, px, 0)
        : g.createLinearGradient(0, 0, 0, px);
      gr.addColorStop(0, 'rgba(255,220,130,0)');
      gr.addColorStop(0.5, 'rgba(255,248,220,0.95)');
      gr.addColorStop(1, 'rgba(255,220,130,0)');
      g.fillStyle = gr;
      if (horizontal) g.fillRect(0, px / 2 - 0.75, px, 1.5);
      else g.fillRect(px / 2 - 0.75, 0, 1.5, px);
    };
    ray(true);
    ray(false);
    return c;
  })();

  // ---------- Snowflakes ----------
  const flakes = { back: [], front: [] };
  function spawnFlake(f, isFront, initial) {
    f.z = isFront ? 1.3 + Math.random() * 0.5 : 0.15 + Math.random() * 0.85;
    f.x = Math.random() * size.w;
    f.y = initial ? Math.random() * size.h : -12 - Math.random() * 40;
    f.r = isFront ? 3.5 + Math.random() * 4 : 0.7 + f.z * 2.3;
    f.vy = isFront ? 42 + Math.random() * 22 : 9 + f.z * 28 + Math.random() * 8;
    f.amp = 6 + Math.random() * 20;
    f.freq = 0.25 + Math.random() * 0.55;
    f.ph = Math.random() * TAU;
    f.a = isFront ? 0.28 + Math.random() * 0.18 : 0.25 + f.z * 0.6;
    return f;
  }
  function initFlakes() {
    flakes.back = Array.from({ length: CONFIG.snow.back }, () => spawnFlake({}, false, true));
    flakes.front = Array.from({ length: CONFIG.snow.front }, () => spawnFlake({}, true, true));
  }

  // ---------- Bokeh (slow golden lights drifting up behind the tree) ----------
  let bokeh = [];
  function spawnBokeh(b, initial) {
    const left = stackedMQ.matches ? 0 : size.stageX;
    b.x = left + Math.random() * (size.w - left);
    b.y = initial ? Math.random() * size.h : size.h + 40;
    b.r = 14 + Math.random() * 34;
    b.vy = 5 + Math.random() * 9;
    b.ph = Math.random() * TAU;
    b.a = 0.25 + Math.random() * 0.45;
    return b;
  }
  function initBokeh() {
    bokeh = Array.from({ length: CONFIG.snow.bokeh }, () => spawnBokeh({}, true));
  }

  // ---------- Sparkle trail ----------
  const trail = [];
  const TRAIL_MAX = lite ? 120 : 260;
  // dir: 1 = the sleigh flies left, so sparkles drift back to the right
  function emitTrail(x, y, n, depth, dir) {
    const k = depth || 1;
    const back = (dir || -1) * 14;
    for (let i = 0; i < n && trail.length < TRAIL_MAX; i++) {
      const glint = Math.random() < 0.16;
      trail.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 6,
        vx: back + (Math.random() - 0.5) * 26,
        vy: 8 + Math.random() * 26,
        life: 0,
        max: 1.1 + Math.random() * 1.3,
        s: (glint ? 10 + Math.random() * 10 : 2 + Math.random() * 4) * k,
        glint
      });
    }
  }

  // Click burst (drawn on the front layer, over Santa)
  const burst = [];
  function emitBurst(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 50 + Math.random() * 150;
      const glint = Math.random() < 0.35;
      burst.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: 0,
        max: 0.9 + Math.random() * 0.8,
        s: glint ? 12 + Math.random() * 12 : 3 + Math.random() * 4,
        glint
      });
    }
  }

  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };

  function drawLayers(t, dt) {
    const wind = 6 + Math.sin(t * 0.11) * 9;
    const px = pointer.sx * 14;

    if (back.ctx) {
      const g = back.ctx;
      g.clearRect(0, 0, size.w, size.h);

      // gold bokeh
      g.globalCompositeOperation = 'lighter';
      bokeh.forEach((b) => {
        b.y -= b.vy * dt;
        if (b.y < -60) spawnBokeh(b, false);
        const a = b.a * (0.6 + 0.4 * Math.sin(t * 0.7 + b.ph));
        g.globalAlpha = a;
        g.drawImage(bokehSprite, b.x - b.r + px * 0.3 + Math.sin(t * 0.3 + b.ph) * 10, b.y - b.r, b.r * 2, b.r * 2);
      });

      // sparkle trail
      for (let i = trail.length - 1; i >= 0; i--) {
        const p = trail[i];
        p.life += dt;
        if (p.life >= p.max) { trail.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.985;
        const k = p.life / p.max;
        const a = (1 - k) * (k < 0.08 ? k / 0.08 : 1);
        g.globalAlpha = a;
        const s = p.s * (p.glint ? 0.6 + 0.4 * Math.sin(p.life * 14) : 1 - k * 0.5);
        g.drawImage(p.glint ? glintSprite : goldSprite, p.x - s / 2, p.y - s / 2, s, s);
      }
      g.globalCompositeOperation = 'source-over';

      // background snow
      flakes.back.forEach((f) => {
        f.y += f.vy * dt;
        f.x += wind * f.z * dt;
        if (f.y > size.h + 10) spawnFlake(f, false, false);
        if (f.x > size.w + 20) f.x -= size.w + 40;
        if (f.x < -20) f.x += size.w + 40;
        const x = f.x + Math.sin(t * f.freq + f.ph) * f.amp + px * f.z;
        g.globalAlpha = f.a;
        g.drawImage(flakeSprite, x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      });
      g.globalAlpha = 1;
    }

    if (front.ctx) {
      const g = front.ctx;
      g.clearRect(0, 0, size.w, size.h);
      if (burst.length) {
        g.globalCompositeOperation = 'lighter';
        for (let i = burst.length - 1; i >= 0; i--) {
          const p = burst[i];
          p.life += dt;
          if (p.life >= p.max) { burst.splice(i, 1); continue; }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.94;
          p.vy = p.vy * 0.94 + 40 * dt;
          const k = p.life / p.max;
          g.globalAlpha = 1 - k * k;
          const s = p.s * (p.glint ? 0.7 + 0.3 * Math.sin(p.life * 18) : 1 - k * 0.4);
          g.drawImage(p.glint ? glintSprite : goldSprite, p.x - s / 2, p.y - s / 2, s, s);
        }
        g.globalCompositeOperation = 'source-over';
      }
      flakes.front.forEach((f) => {
        f.y += f.vy * dt;
        f.x += wind * 1.4 * dt;
        if (f.y > size.h + 20) spawnFlake(f, true, false);
        if (f.x > size.w + 20) f.x -= size.w + 40;
        const x = f.x + Math.sin(t * f.freq + f.ph) * f.amp * 1.4 + px * f.z;
        // Keep the copy clean: foreground flakes almost vanish over the text column
        const overText = !stackedMQ.matches
          ? x < size.contentRight + 20
          : f.y < size.contentBottom;
        g.globalAlpha = f.a * (overText ? 0.25 : 1);
        g.drawImage(softSprite, x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      });
      g.globalAlpha = 1;
    }
  }

  // Reduced motion: a still, light dusting of snow
  function drawStaticSnow() {
    if (!back.ctx) return;
    const g = back.ctx;
    g.clearRect(0, 0, size.w, size.h);
    flakes.back.forEach((f, i) => {
      if (i % 2) return;
      g.globalAlpha = f.a * 0.8;
      g.drawImage(flakeSprite, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    });
    g.globalAlpha = 1;
    if (front.ctx) front.ctx.clearRect(0, 0, size.w, size.h);
  }

  // ============================================
  // SANTA'S SLEIGH
  // Detailed inline SVG (drawn facing right, mirrored by CSS so he flies
  // right -> left). One element is reused for every flight; reindeer legs
  // gallop with CSS (hip + knee joints) only while he is flying.
  // ============================================
  const SANTA_VB = { w: 440, h: 134 };
  // rear of the runner, in viewBox units (before mirroring)
  const RUNNER_TAIL = { x: 12, y: 125 };

  function deerSVG(x, y, s, delay, opts) {
    const o = opts || {};
    const d = `animation-delay:${delay}s`;
    // two-segment leg: thigh rotates at the hip, shin bends at the knee
    const leg = (hx, hy, kind, alt) => `
      <g transform="translate(${hx} ${hy})">
        <g class="xm-thigh xm-thigh--${kind}${alt ? ' xm-alt' : ''}" style="${d}">
          <path class="xm-leg xm-leg--upper" d="M0 0 L0 10"/>
          <g transform="translate(0 10)">
            <g class="xm-shin xm-shin--${kind}${alt ? ' xm-alt' : ''}" style="${d}">
              <path class="xm-leg" d="M0 0 L0 10"/>
              <path class="xm-hoof" d="M-1.6 9.5 L2.2 9.5 L1.8 12 L-1.6 12 Z"/>
            </g>
          </g>
        </g>
      </g>`;
    return `
      <g transform="translate(${x} ${y}) scale(${s})"${o.back ? ' class="xm-deer-back"' : ''}>
        <g class="xm-deer" style="${d}">
          ${leg(-14, 4, 'hind', true)}
          ${leg(16, 5, 'fore', true)}
          ${leg(-19, 3, 'hind', false)}
          ${leg(20, 4, 'fore', false)}
          <path class="xm-deer-body" d="M-28 -2 C-30 -12 -14 -14 2 -12 C12 -11 18 -13 22 -16 L27 -26 C29 -32 33 -36 38 -35 C42 -34 44 -32 49 -30 C53 -28 54 -25 51 -23 L45 -22 C41 -21 39 -19 37 -15 L32 -3 C29 6 16 9 0 9 C-14 9 -27 7 -28 -2 Z"/>
          <path class="xm-deer-belly" d="M-20 5 C-6 9 14 9 27 1"/>
          <path class="xm-deer-cream" d="M-28 -5 L-35 -10 L-31 -1 Z"/>
          <path class="xm-deer-ear" d="M37 -35 L30 -41 L35 -32 Z"/>
          <circle class="xm-deer-eye" cx="43" cy="-30" r="1.1"/>
          <path class="xm-antler" d="M38 -36 C37 -45 33 -50 27 -54 M35 -45 C38 -49 40 -51 43 -54 M31 -50 C30 -54 30 -57 31 -60 M40 -37 C42 -44 46 -47 51 -49 M44 -43 C47 -45 48 -48 48 -51"/>
          <path class="xm-harness" d="M25 -18 C29 -12 31 -6 30 1 M-3 -12 C-4 -3 -3 4 -2 9"/>
          <circle class="xm-bell" cx="30.5" cy="-3" r="2.3"/>
          <circle class="xm-bell" cx="-2.5" cy="2" r="1.8"/>
          ${o.nose ? '<circle class="xm-nose" cx="52" cy="-25" r="2.8"/>' : '<circle class="xm-deer-nose" cx="52" cy="-25" r="1.6"/>'}
        </g>
      </g>`;
  }

  function giftSVG(x, y, w, h, fill, ribbon) {
    return `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${fill}"/>
      <rect x="${x + w / 2 - 1.6}" y="${y}" width="3.2" height="${h}" fill="${ribbon}"/>
      <rect x="${x}" y="${y + h * 0.42}" width="${w}" height="3" fill="${ribbon}"/>
      <path d="M${x + w / 2} ${y} c-6 -6 -9 0 0 0 c6 -6 9 0 0 0" fill="none" stroke="${ribbon}" stroke-width="2"/>`;
  }

  function santaSVG() {
    return `
    <svg viewBox="0 0 ${SANTA_VB.w} ${SANTA_VB.h}" xmlns="http://www.w3.org/2000/svg" focusable="false">
      <defs>
        <linearGradient id="xmGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FBE7A6"/>
          <stop offset="0.5" stop-color="#E5BC5C"/>
          <stop offset="1" stop-color="#A97A27"/>
        </linearGradient>
        <linearGradient id="xmLacquer" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#D23441"/>
          <stop offset="0.55" stop-color="#A3172A"/>
          <stop offset="1" stop-color="#6E0C18"/>
        </linearGradient>
        <linearGradient id="xmRed" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#E23A45"/>
          <stop offset="1" stop-color="#9E1623"/>
        </linearGradient>
        <linearGradient id="xmFur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFFFFF"/>
          <stop offset="1" stop-color="#E6E1D6"/>
        </linearGradient>
        <linearGradient id="xmDeer" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#C38A52"/>
          <stop offset="1" stop-color="#7A4A26"/>
        </linearGradient>
        <radialGradient id="xmNose">
          <stop offset="0" stop-color="#FF9A8F"/>
          <stop offset="1" stop-color="#D0162B"/>
        </radialGradient>
      </defs>

      <path class="xm-rein" d="M116 60 Q192 88 282 74 M116 60 Q252 70 404 64"/>

      ${deerSVG(264, 70, 0.9, -0.17, { back: true })}
      ${deerSVG(386, 62, 0.9, -0.38, { back: true })}
      ${deerSVG(252, 78, 1, 0)}
      ${deerSVG(374, 70, 1, -0.24, { nose: true })}

      <g class="xm-sleigh">
        <!-- presents piled in the back -->
        <path fill="#C9A15A" d="M10 58 Q2 34 18 22 Q24 17 29 23 Q41 28 40 46 Q39 58 28 60 Z"/>
        <path fill="#E5BC5C" d="M19 22 L25 14 L30 21 Z"/>
        ${giftSVG(30, 36, 22, 20, '#1E5A3E', '#E5BC5C')}
        ${giftSVG(44, 24, 18, 16, '#F3D35A', '#B3202C')}
        ${giftSVG(14, 44, 16, 14, '#F5EEDC', '#B3202C')}

        <!-- Santa -->
        <path fill="url(#xmRed)" d="M56 72 Q53 46 67 38 Q79 32 91 38 Q101 46 99 72 Z"/>
        <ellipse cx="80" cy="40" rx="11.5" ry="3.6" fill="url(#xmFur)"/>
        <rect x="56" y="56" width="43" height="4.6" rx="1.5" fill="#1F1B18"/>
        <rect x="74.5" y="55" width="7.5" height="6.6" rx="1.2" fill="#E5BC5C"/>
        <rect x="76.6" y="57" width="3.3" height="2.6" fill="#1F1B18"/>
        <path class="xm-arm" fill="url(#xmRed)" d="M88 43 Q104 46 114 55 L109 62 Q99 55 86 52 Z"/>
        <ellipse cx="110.5" cy="58.5" rx="3.4" ry="4.6" transform="rotate(-35 110.5 58.5)" fill="url(#xmFur)"/>
        <circle cx="115.5" cy="60.5" r="4" fill="#1D2B23"/>
        <circle cx="81" cy="28" r="8" fill="#F2C9A2"/>
        <circle cx="86.2" cy="30.6" r="2.2" fill="#E58A86" opacity="0.75"/>
        <circle cx="85" cy="25.8" r="1" fill="#2A1A10"/>
        <path fill="url(#xmFur)" d="M74 29 Q73 47 84 49 Q96 46 92 30 Q88 34 83 33 Q78 33 74 29 Z"/>
        <path fill="#FFFFFF" d="M81.5 31.5 Q86 28.6 91.5 31 Q87.5 34.6 81.5 31.5 Z"/>
        <path fill="url(#xmRed)" d="M72 24 Q72 9 86 13 Q92 15 91 24 Z M74 15 Q64 8 56 15 L58 18 Q65 13 75 20 Z"/>
        <rect x="70" y="20.5" width="23" height="6" rx="3" fill="url(#xmFur)"/>
        <circle cx="56" cy="17" r="4.2" fill="url(#xmFur)"/>

        <!-- sleigh body: red lacquer with gold trim -->
        <path fill="url(#xmLacquer)" stroke="#E5BC5C" stroke-width="2" d="M8 54 L22 51 L40 70 L128 70 Q140 70 146 62 Q152 54 162 54 Q172 54 172 62 Q172 68 165 68 Q160 68 160 64 Q156 66 154 74 L146 100 Q142 112 128 112 L34 112 Q24 112 21 102 Z"/>
        <path class="xm-scroll" d="M40 92 Q70 80 100 92 T150 86 M30 80 Q36 98 52 100 M118 102 q8 -10 16 -2"/>
        <circle cx="96" cy="90" r="3" fill="#E5BC5C"/>
        <path class="xm-runner" d="M12 125 L150 125 Q174 125 178 108 Q180 98 170 99 M40 112 L36 125 M84 112 L84 125 M126 112 L130 125"/>
      </g>
    </svg>`;
  }

  const santa = { active: false, start: 0, next: CONFIG.santa.firstPass, w: 300, h: 92, v: null, cheer: 0 };
  if (els.santa) els.santa.innerHTML = santaSVG();

  function sizeSanta() {
    if (!els.santa) return;
    santa.w = clamp(size.w * (stackedMQ.matches ? 0.46 : 0.22), 170, 340);
    santa.h = santa.w * SANTA_VB.h / SANTA_VB.w;
    els.santa.style.width = santa.w + 'px';
  }

  const rand = (a, b) => a + Math.random() * (b - a);
  const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
  function bez(a, b, c, d, t) {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  }

  // Each flight gets its own height, curve, speed and attitude
  function newFlight() {
    const c = CONFIG.santa;
    return {
      dur: rand(c.minDuration, c.maxDuration),
      entry: Math.random(),          // 0 = low, 1 = high
      exit: Math.random(),
      arc: rand(0.35, 1),            // how much the path swoops
      wave: Math.random() < 0.5 ? -1 : 1, // arch vs. gentle S-curve
      tilt: rand(-1.5, 1.5),         // degrees of baseline attitude
      near: rand(0.96, 1.06),        // closest scale
      far: rand(0.74, 0.84)          // farthest scale
    };
  }

  // Flight band: always above the copy on desktop, above the tree on mobile
  function band() {
    if (stackedMQ.matches) {
      return { top: size.stageY + 4, bottom: size.stageY + Math.min(size.stageH * 0.17, 84), limit: Infinity };
    }
    const limit = size.textTop - santa.h - 28; // never lower than this over the copy
    return {
      top: 6,
      bottom: Math.max(14, size.h * 0.26), // can dip lower over the stage sky
      limit: Math.max(6, limit)
    };
  }

  function santaPath(p, v) {
    const b = band();
    const span = b.bottom - b.top;
    const y0 = lerp(b.bottom, b.top, v.entry * 0.7);
    const y3 = lerp(b.bottom, b.top, 0.3 + v.exit * 0.7);
    const y1 = y0 - span * v.arc * 0.6;
    const y2 = y3 + v.wave * span * v.arc * 0.35;
    const x0 = size.w + santa.w * 0.15;  // enter right
    const x3 = -santa.w * 1.1;           // exit left
    const x = bez(x0, lerp(x0, x3, 0.36), lerp(x0, x3, 0.66), x3, p);
    let y = clamp(bez(y0, y1, y2, y3, p), b.top, b.bottom);
    if (!stackedMQ.matches) {
      // over the text column, ease up above the eyebrow line
      const f = clamp((size.textRight + 140 - x) / 260, 0, 1);
      y = lerp(y, Math.min(y, b.limit), easeInOutSine(f));
    }
    // perspective: far on entry, nearer as he crosses
    return { x, y, s: lerp(v.far, v.near, easeInOutSine(p)) };
  }

  function updateSanta(t, dt) {
    if (!els.santa) return;
    if (!santa.active) {
      if (t < santa.next) return;
      santa.active = true;
      santa.start = t;
      santa.v = newFlight();
      els.santa.classList.add('is-flying');
    }
    const v = santa.v;
    const lin = (t - santa.start) / v.dur;
    if (lin >= 1) {
      santa.active = false;
      els.santa.classList.remove('is-flying');
      els.santa.style.opacity = '';
      els.santa.style.transform = 'translate3d(-200%, 0, 0)';
      santa.next = t + rand(CONFIG.santa.minGap, CONFIG.santa.maxGap);
      return;
    }
    // natural pace: eases in from off-screen, glides, eases out
    const p = lerp(lin, easeInOutSine(lin), 0.4);
    const a = santaPath(p, v);
    const b = santaPath(Math.min(1, p + 0.01), v);
    const bob = Math.sin(t * 2.3) * 3.2 * a.s;
    santa.cheer = Math.max(0, santa.cheer - dt);
    const hop = Math.sin((1 - santa.cheer / 0.7) * Math.PI) * (santa.cheer > 0 ? 10 : 0);
    // depth parallax: the nearer he is, the more he reacts to the pointer
    const x = a.x + pointer.sx * -12 * a.s;
    const y = a.y + bob - hop + pointer.sy * -5 * a.s;
    // moving left: nose up when climbing; bank + gentle rocking of the sleigh
    const climb = -Math.atan2(b.y - a.y, Math.abs(b.x - a.x)) * 180 / Math.PI;
    const ang = climb * 1.3 + v.tilt + Math.sin(t * 1.6) * 1.3;
    const fade = clamp(lin / 0.05, 0, 1) * clamp((1 - lin) / 0.05, 0, 1);
    els.santa.style.transform =
      `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${ang.toFixed(2)}deg) scale(${a.s.toFixed(3)})`;
    els.santa.style.opacity = fade.toFixed(3);
    // golden sparkles from the back of the runner (mirrored; origin 50% 60%)
    const ox = santa.w * ((SANTA_VB.w - RUNNER_TAIL.x) / SANTA_VB.w - 0.5) * a.s;
    const oy = santa.h * (RUNNER_TAIL.y / SANTA_VB.h - 0.6) * a.s;
    santa.tailX = x + santa.w * 0.5 + ox;
    santa.tailY = y + santa.h * 0.6 + oy;
    emitTrail(santa.tailX, santa.tailY, lite ? 1 : 2, a.s, 1);
  }

  // ---------- Click Santa: sparkle burst + greeting ----------
  let hello = null;
  let helloTimer = 0;
  function greet(e) {
    if (!santa.active) return;
    const hr = hero.getBoundingClientRect();
    const x = e.clientX - hr.left;
    const y = e.clientY - hr.top;
    emitBurst(x, y, lite ? 26 : 46);
    santa.cheer = 0.7;
    if (!hello) {
      hello = document.createElement('div');
      hello.className = 'xmas-hello';
      hello.setAttribute('role', 'status');
      hero.appendChild(hello);
    }
    hello.textContent = 'Ho Ho Ho! Merry Christmas!';
    const half = Math.min(130, size.w / 2 - 8);
    // above the click on desktop; below Santa when the buttons sit just above him
    const below = stackedMQ.matches;
    const sr = els.santa.getBoundingClientRect();
    hello.classList.toggle('is-below', below);
    hello.style.left = clamp(x, half, size.w - half).toFixed(0) + 'px';
    hello.style.top = (below ? sr.bottom - hr.top + 4 : Math.max(56, y - 18)).toFixed(0) + 'px';
    hello.classList.remove('is-shown');
    void hello.offsetWidth; // restart the transition
    hello.classList.add('is-shown');
    clearTimeout(helloTimer);
    helloTimer = setTimeout(() => hello.classList.remove('is-shown'), 2600);
  }
  if (els.santa) els.santa.addEventListener('click', greet);

  // ============================================
  // 3D SCENE (lazy)
  // ============================================
  let scene = null;
  let sceneT0 = 0;

  function supportsWebGL() {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) {
      return false;
    }
  }

  function useFallback(reason) {
    if (reason) console.warn('[Bake Masters] Christmas 3D scene unavailable, showing fallback:', reason);
    if (scene) {
      try { scene.dispose(); } catch (e) { /* ignore */ }
    }
    scene = null;
    els.stage.classList.remove('is-3d');
    els.stage.classList.add('is-fallback');
    if (els.giftBtn) els.giftBtn.hidden = true;
    hideSurprise();
  }

  function sizeScene() {
    if (scene) scene.resize(els.gl.clientWidth, els.gl.clientHeight);
  }

  function loadScene() {
    if (!els.gl || !supportsWebGL()) {
      useFallback('WebGL not supported');
      return;
    }
    import('./hero-christmas-scene.js')
      .then((mod) => {
        scene = mod.createChristmasScene(els.gl, { lite });
        scene.onSurprise = showSurprise;
        sizeScene();
        sceneT0 = performance.now();
        els.gl.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          useFallback('WebGL context lost');
        });
        if (reduced) scene.renderStatic();
        else scene.update(0, 0);
        els.stage.classList.add('is-3d');
        if (els.giftBtn) els.giftBtn.hidden = false;
        positionGiftButton();
      })
      .catch((err) => useFallback(err));
  }

  // ============================================
  // FEATURED GIFT BUTTON + SURPRISE CARD
  // ============================================
  const lastRect = { x: 0, y: 0, w: 0, h: 0 };
  function positionGiftButton() {
    if (!scene || !els.giftBtn) return;
    const r = scene.getGiftRect();
    const pad = 6;
    const x = r.x - pad;
    const y = r.y - pad;
    const w = r.w + pad * 2;
    const h = r.h + pad * 2;
    if (Math.abs(x - lastRect.x) + Math.abs(y - lastRect.y) + Math.abs(w - lastRect.w) + Math.abs(h - lastRect.h) < 0.5) return;
    Object.assign(lastRect, { x, y, w, h });
    const s = els.giftBtn.style;
    s.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    s.width = w.toFixed(1) + 'px';
    s.height = h.toFixed(1) + 'px';
  }

  function positionSurprise() {
    if (!scene || !els.surprise || !hero.classList.contains('is-surprise')) return;
    const a = scene.getSurpriseAnchor();
    // room on the right of the rising cookie? then sit there, clear of the tree
    const room = size.stageW - (a.x + 40) - 10;
    const beside = !stackedMQ.matches && room >= 180;
    els.surprise.style.maxWidth = beside ? Math.min(232, room) + 'px' : '';
    const cw = els.surprise.offsetWidth || 232;
    const ch = els.surprise.offsetHeight || 90;
    const half = cw / 2;
    let x;
    let y;
    if (beside) {
      x = a.x + 40 + half;
      y = a.y + ch * 0.55;
    } else {
      x = clamp(a.x, half + 8, size.stageW - half - 8);
      y = a.y;
    }
    y = Math.max(ch + 8, y);
    els.surprise.style.left = x.toFixed(1) + 'px';
    els.surprise.style.top = y.toFixed(1) + 'px';
  }

  function showSurprise() {
    if (!els.surprise) return;
    els.surprise.innerHTML =
      `<span class="xmas-surprise-title">${CONFIG.surprise.title}</span>` +
      `<span class="xmas-surprise-text">${CONFIG.surprise.text}</span>`;
    hero.classList.add('is-surprise');
    positionSurprise();
  }

  function hideSurprise() {
    hero.classList.remove('is-surprise');
    if (els.surprise) {
      window.setTimeout(() => {
        if (!hero.classList.contains('is-surprise')) els.surprise.innerHTML = '';
      }, 500);
    }
  }

  function bindGift() {
    const btn = els.giftBtn;
    if (!btn) return;
    const hoverOn = () => { if (scene) scene.setGiftHover(true); };
    const hoverOff = () => { if (scene) scene.setGiftHover(false); };
    btn.addEventListener('pointerenter', hoverOn);
    btn.addEventListener('pointerleave', hoverOff);
    btn.addEventListener('focus', hoverOn);
    btn.addEventListener('blur', hoverOff);
    btn.addEventListener('click', () => {
      if (!scene) return;
      const state = scene.giftState;
      if (state === 'closing') return;
      const opening = scene.toggleGift();
      hero.classList.add('has-opened');
      btn.setAttribute('aria-pressed', opening ? 'true' : 'false');
      btn.setAttribute('aria-label', opening ? 'Close the Christmas gift' : 'Open the Christmas gift');
      if (opening) {
        if (reduced) {
          scene.renderStatic();
          showSurprise();
        }
      } else {
        hideSurprise();
        if (reduced) scene.renderStatic();
      }
    });
  }

  // ============================================
  // POINTER PARALLAX (desktop only)
  // ============================================
  function bindPointer() {
    hero.addEventListener('pointermove', (e) => {
      if (!fineMQ.matches || reduced) return;
      const r = hero.getBoundingClientRect();
      pointer.x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      pointer.y = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    });
    hero.addEventListener('pointerleave', () => { pointer.x = 0; pointer.y = 0; });
  }

  let lastPX = 9;
  function applyParallax(dt) {
    const k = Math.min(1, dt * 3);
    pointer.sx += (pointer.x - pointer.sx) * k;
    pointer.sy += (pointer.y - pointer.sy) * k;
    if (scene) scene.setPointer(pointer.sx, pointer.sy);
    if (Math.abs(pointer.sx - lastPX) > 0.002) {
      lastPX = pointer.sx;
      hero.style.setProperty('--xm-px', pointer.sx.toFixed(3));
      hero.style.setProperty('--xm-py', pointer.sy.toFixed(3));
    }
  }

  // ============================================
  // MAIN LOOP (only while the hero is on screen)
  // ============================================
  let raf = 0;
  let last = 0;
  let clockT = 0;
  let inView = true;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    // rAF timestamps can precede `last` (set via performance.now()), so never go negative
    const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
    last = now;
    clockT += dt;
    applyParallax(dt);
    drawLayers(clockT, dt);
    updateSanta(clockT, dt);
    if (scene) {
      adaptQuality(now);
      scene.update((now - sceneT0) / 1000, dt);
      positionGiftButton();
      positionSurprise();
    }
  }

  // Dynamic resolution: if the GPU can't keep up, render the 3D scene at a lower
  // pixel ratio (checked every ~2s, never below half).
  const perf = { since: 0, frames: 0 };
  function adaptQuality(now) {
    if (!perf.since) { perf.since = now; perf.frames = 0; return; }
    perf.frames++;
    const span = now - perf.since;
    if (span < 2000) return;
    const avg = span / perf.frames;
    if (avg > 26 && scene.quality > 0.55) scene.setQuality(scene.quality - 0.15);
    else if (avg < 14 && scene.quality < 1) scene.setQuality(scene.quality + 0.1);
    perf.since = now;
    perf.frames = 0;
  }

  function shouldRun() {
    return inView && !document.hidden && !reduced;
  }
  function start() {
    if (raf || !shouldRun()) return;
    last = performance.now();
    perf.since = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function refreshLoop() {
    if (shouldRun()) start();
    else stop();
  }

  function renderStill() {
    drawStaticSnow();
    if (scene) {
      scene.renderStatic();
      positionGiftButton();
      positionSurprise();
    }
  }

  // ============================================
  // RESIZE
  // ============================================
  let resizeRaf = 0;
  function onResize() {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      setOffset();
      measure();
      sizeLayer(back);
      sizeLayer(front);
      sizeSanta();
      sizeScene();
      lastRect.w = -1;
      if (reduced) renderStill();
      else if (scene) {
        positionGiftButton();
      }
    });
  }

  // ============================================
  // INIT
  // ============================================
  setOffset();
  measure();
  sizeLayer(back);
  sizeLayer(front);
  sizeSanta();
  initFlakes();
  initBokeh();
  bindGift();
  bindPointer();

  // Entrance animations (CSS) start on the next frame
  requestAnimationFrame(() => hero.classList.add('is-ready'));

  loadScene();

  if (reduced) drawStaticSnow();

  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(hero);
  else window.addEventListener('resize', onResize);

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      refreshLoop();
    }).observe(hero);
  }
  document.addEventListener('visibilitychange', refreshLoop);

  const onMotionChange = () => {
    reduced = reduceMQ.matches;
    if (reduced) {
      stop();
      pointer.x = pointer.y = pointer.sx = pointer.sy = 0;
      santa.active = false;
      if (els.santa) els.santa.classList.remove('is-flying');
      trail.length = 0;
      renderStill();
    } else {
      refreshLoop();
    }
  };
  if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', onMotionChange);

  refreshLoop();
})();

/* ==========================================
   FLOATING ORDER BUTTON: "Merry Christmas" burst on click,
   then continue to the button's original link.
   ========================================== */
(function () {
  'use strict';

  const btn = document.querySelector('.cake-float.xmas-float');
  if (!btn) return;

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const COLORS = ['#FFD21F', '#E2B65A', '#FFF8EA', '#B3202C', '#2F7A55'];
  let navTimer = 0;
  let burst = null;

  function showBurst() {
    if (burst) burst.remove();
    const r = btn.getBoundingClientRect();
    burst = document.createElement('div');
    burst.className = 'xmas-burst';
    burst.setAttribute('role', 'status');
    burst.style.right = (window.innerWidth - r.right) + 'px';
    burst.style.bottom = (window.innerHeight - r.top + 14) + 'px';

    const card = document.createElement('div');
    card.className = 'xmas-burst-card';
    card.innerHTML =
      '<span class="xmas-burst-title">Merry Christmas!</span>' +
      '<span class="xmas-burst-text">From all of us at Bake Masters</span>';
    burst.appendChild(card);

    // Gold stars + dots bursting out of the button
    if (!reduce.matches) {
      const ox = r.width / 2 - r.width;   // relative to the burst box (right/bottom anchored)
      const oy = r.height / 2 + 14;
      for (let i = 0; i < 22; i++) {
        const bit = document.createElement('span');
        bit.className = 'xmas-burst-bit' + (i % 3 === 0 ? ' is-dot' : '');
        const a = Math.PI * (0.55 + Math.random() * 0.9);  // up and to the left
        const d = 60 + Math.random() * 110;
        const s = 6 + Math.random() * 9;
        bit.style.cssText =
          `left:auto;top:auto;right:${(-ox - s / 2).toFixed(1)}px;bottom:${(-oy - s / 2).toFixed(1)}px;` +
          `--s:${s.toFixed(1)}px;--c:${COLORS[i % COLORS.length]};` +
          `--x:${(Math.cos(a) * d).toFixed(1)}px;--y:${(-Math.sin(a) * d).toFixed(1)}px;` +
          `--r:${Math.round(Math.random() * 360)}deg;animation-delay:${(Math.random() * 0.12).toFixed(2)}s`;
        burst.appendChild(bit);
      }
    }
    document.body.appendChild(burst);
  }

  btn.addEventListener('click', (e) => {
    // Let new-tab / modified clicks behave like a normal link
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (navTimer) return; // second click: follow the link straight away
    e.preventDefault();
    showBurst();
    const href = btn.href;
    navTimer = window.setTimeout(() => { window.location.href = href; }, reduce.matches ? 1000 : 1600);
  });

  // Coming back via the back button (bfcache): reset
  window.addEventListener('pageshow', () => {
    window.clearTimeout(navTimer);
    navTimer = 0;
    if (burst) { burst.remove(); burst = null; }
  });
})();
