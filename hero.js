/* ==========================================
   BAKE MASTERS - HERO "5 AM OVEN REVEAL"
   - Intro timeline (GSAP, ~3s)
   - Steam + gold dust on one <canvas> (paused when off-screen)
   - Live open/closed badge (Asia/Kolkata)
   - Mouse parallax on the cake (desktop only)
   Works without GSAP: the hero simply shows its final state.
   ========================================== */

(function () {
  'use strict';

  const hero = document.querySelector('.hero-oven');
  if (!hero) return;

  // Tells the inline failsafe in the hero markup that we're in control
  window.heroOvenStarted = true;

  // ============================================
  // CONFIGURATION
  // ============================================
  const CONFIG = {
    timeZone: 'Asia/Kolkata',
    openHour: 5,    // 5:00 AM
    closeHour: 22,  // 10:00 PM
    statusText: {
      open: 'Open now · Closes 10 PM',
      closed: 'Closed · Opens 5 AM'
    },
    particles: {
      desktop: { steam: 14, dust: 42 },
      mobile: { steam: 6, dust: 16 }
    },
    parallaxMax: 15 // px
  };

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileQuery = window.matchMedia('(max-width: 767px)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  const els = {
    clock: hero.querySelector('.hero-oven-clock'),
    glow: hero.querySelector('.hero-oven-glow'),
    canvas: hero.querySelector('.hero-oven-canvas'),
    title: hero.querySelector('.hero-oven-title'),
    letters: hero.querySelector('.hero-oven-letters'),
    shine: hero.querySelector('.hero-oven-shine'),
    headline: hero.querySelector('.hero-oven-headline'),
    status: hero.querySelector('.hero-oven-status'),
    statusText: hero.querySelector('.hero-oven-status-text'),
    actions: hero.querySelector('.hero-oven-actions'),
    visual: hero.querySelector('.hero-oven-visual'),
    beam: hero.querySelector('.hero-oven-beam'),
    spotlight: hero.querySelector('.hero-oven-spotlight'),
    cakeWrap: hero.querySelector('.hero-oven-cake-wrap'),
    ring: hero.querySelector('.hero-oven-ring'),
    cakeFrame: hero.querySelector('.hero-oven-cake-frame'),
    cake: hero.querySelector('.hero-oven-cake'),
    scroll: hero.querySelector('.hero-oven-scroll')
  };

  // ============================================
  // LIVE STATUS BADGE (IST)
  // ============================================
  const istHourFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: CONFIG.timeZone,
    hour: 'numeric',
    hourCycle: 'h23'
  });

  function updateStatus() {
    if (!els.status || !els.statusText) return;
    const hour = Number(istHourFormat.format(new Date())) % 24;
    const isOpen = hour >= CONFIG.openHour && hour < CONFIG.closeHour;
    els.status.dataset.state = isOpen ? 'open' : 'closed';
    els.statusText.textContent = isOpen ? CONFIG.statusText.open : CONFIG.statusText.closed;
  }

  // ============================================
  // HEIGHT: fill the screen below the top bar + navbar
  // ============================================
  function setHeroOffset() {
    const top = hero.getBoundingClientRect().top + window.scrollY;
    // Ignore if the hero is ever moved far down the page
    const offset = top < window.innerHeight * 0.4 ? Math.round(top) : 0;
    hero.style.setProperty('--hero-oven-offset', offset + 'px');
  }

  // ============================================
  // TITLE: split each word into letter spans
  // ============================================
  function splitTitle() {
    const chars = [];
    els.letters.querySelectorAll('.hero-oven-word').forEach((word) => {
      const text = word.textContent.trim();
      word.textContent = '';
      for (const letter of text) {
        const span = document.createElement('span');
        span.className = 'hero-oven-char';
        span.textContent = letter;
        word.appendChild(span);
        chars.push(span);
      }
    });
    els.letters.classList.add('is-split');
    return chars;
  }

  // ============================================
  // AMBIENT CANVAS: steam wisps + gold dust
  // One canvas, one rAF loop, pre-rendered sprites.
  // ============================================
  function createAmbient(canvas) {
    const ctx = canvas.getContext('2d');
    const css = getComputedStyle(hero);
    const rgb = (name) => css.getPropertyValue(name).trim();
    const rand = (min, max) => min + Math.random() * (max - min);
    const TAU = Math.PI * 2;

    // Intensity multipliers - tweened 0 → 1 by the intro timeline
    const fx = { steam: 0, dust: 0 };

    let width = 0;
    let height = 0;
    let lowPower = mobileQuery.matches;
    let cake = { x: 0, y: 0, r: 1 };
    let steam = [];
    let dust = [];
    let rafId = 0;
    let lastTime = 0;
    let clock = 0;
    let visible = true;
    let running = false;

    // Mouse parallax state (desktop only)
    const parallax = { x: 0, y: 0, tx: 0, ty: 0, enabled: false };

    // --- Sprites: drawn once, then stamped with drawImage (cheap) ---
    function makeSprite(size, stops) {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = size;
      const g = sprite.getContext('2d');
      const half = size / 2;
      const grad = g.createRadialGradient(half, half, 0, half, half, half);
      stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return sprite;
    }

    const steamRgb = rgb('--hero-oven-steam-rgb') || '255, 240, 222';
    const goldRgb = rgb('--hero-oven-gold-rgb') || '253, 204, 9';
    const goldLightRgb = rgb('--hero-oven-gold-light-rgb') || '255, 227, 110';

    const steamSprite = makeSprite(128, [
      [0, `rgba(${steamRgb}, 0.9)`],
      [0.35, `rgba(${steamRgb}, 0.4)`],
      [1, `rgba(${steamRgb}, 0)`]
    ]);
    const dustSprite = makeSprite(32, [
      [0, `rgba(${goldLightRgb}, 1)`],
      [0.18, `rgba(${goldRgb}, 0.9)`],
      [0.45, `rgba(${goldRgb}, 0.22)`],
      [1, `rgba(${goldRgb}, 0)`]
    ]);

    // --- Particles ---
    // Steam: x is a 0-1 fraction of the width, t is life progress 0-1
    function resetSteam(p, randomAge) {
      const nearCake = Math.random() < 0.55 && width > 0;
      p.x = nearCake
        ? (cake.x + rand(-1.2, 1.2) * cake.r) / width
        : rand(0.05, 0.95);
      p.t = randomAge ? Math.random() : 0;
      p.life = rand(9, 15);                 // seconds - slow
      p.size = rand(80, 150);               // base px, grows as it rises
      p.alpha = rand(0.08, 0.16);           // semi-transparent
      p.stretch = rand(1.3, 1.9);           // taller than wide = wisp
      p.sway = rand(10, 28);
      p.freq = rand(0.12, 0.3);
      p.phase = rand(0, TAU);
      return p;
    }

    // Dust: position (u, v) and velocity are in units of the cake radius,
    // so the cloud follows the cake through any resize.
    function resetDust(p, randomAge) {
      const angle = rand(0, TAU);
      const dist = rand(0.85, 1.7);
      const bokeh = Math.random() < 0.12;   // a few big, soft, out-of-focus specks
      p.u = Math.cos(angle) * dist;
      p.v = Math.sin(angle) * dist;
      p.vu = rand(-0.025, 0.025);
      p.vv = rand(-0.07, -0.015);           // slow upward drift
      p.size = bokeh ? rand(5, 9) : rand(1, 2.6);
      p.alpha = bokeh ? rand(0.12, 0.22) : rand(0.45, 0.9);
      p.depth = bokeh ? 1 : 0.6;            // bokeh follows the parallax more
      p.t = randomAge ? Math.random() : 0;
      p.life = rand(6, 12);
      p.twinkle = rand(1, 2.4);
      p.phase = rand(0, TAU);
      return p;
    }

    function buildParticles() {
      const counts = lowPower ? CONFIG.particles.mobile : CONFIG.particles.desktop;
      steam = Array.from({ length: counts.steam }, () => resetSteam({}, true));
      dust = Array.from({ length: counts.dust }, () => resetDust({}, true));
    }

    // --- Size & geometry ---
    function measure() {
      const rect = hero.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.5);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Cake center from the (static) visual column, radius from the wrapper
      const v = els.visual.getBoundingClientRect();
      cake = {
        x: v.left - rect.left + v.width / 2,
        y: v.top - rect.top + v.height / 2,
        r: Math.max(els.cakeWrap.offsetWidth / 2, 1)
      };
    }

    // --- Drawing ---
    function draw(dt) {
      ctx.clearRect(0, 0, width, height);

      // Steam rises from the bottom (the "oven") to ~20% from the top
      if (fx.steam > 0.001) {
        const travel = height * 0.8;
        for (const p of steam) {
          p.t += dt / p.life;
          if (p.t >= 1) resetSteam(p, false);
          const t = p.t;
          const size = p.size * (1 + t * 1.4);
          const x = p.x * width + Math.sin(clock * p.freq * TAU + p.phase) * p.sway * (0.3 + t);
          const y = height + size * 0.5 - t * travel;
          ctx.globalAlpha = p.alpha * Math.sin(Math.PI * t) * fx.steam; // fade in & out
          ctx.drawImage(steamSprite, x - size / 2, y - (size * p.stretch) / 2, size, size * p.stretch);
        }
      }

      // Gold dust drifts around the cake and twinkles
      if (fx.dust > 0.001) {
        const offX = parallax.x * 0.6;
        const offY = parallax.y * 0.6;
        for (const p of dust) {
          p.t += dt / p.life;
          if (p.t >= 1) resetDust(p, false);
          p.u += p.vu * dt;
          p.v += p.vv * dt;
          const x = cake.x + p.u * cake.r + offX * p.depth;
          const y = cake.y + p.v * cake.r + offY * p.depth;
          const twinkle = 0.65 + 0.35 * Math.sin(clock * p.twinkle + p.phase);
          const glow = p.size * 6;
          ctx.globalAlpha = p.alpha * Math.sin(Math.PI * p.t) * twinkle * fx.dust;
          ctx.drawImage(dustSprite, x - glow / 2, y - glow / 2, glow, glow);
        }
      }

      ctx.globalAlpha = 1;
    }

    // --- Parallax: ease toward the mouse target ---
    function updateParallax(dt) {
      if (!parallax.enabled) return;
      const k = Math.min(1, dt * 4);
      const nx = parallax.x + (parallax.tx - parallax.x) * k;
      const ny = parallax.y + (parallax.ty - parallax.y) * k;
      if (Math.abs(nx - parallax.x) < 0.01 && Math.abs(ny - parallax.y) < 0.01) return;
      parallax.x = nx;
      parallax.y = ny;
      els.cakeWrap.style.transform = `translate3d(${nx.toFixed(2)}px, ${ny.toFixed(2)}px, 0)`;
    }

    // --- Loop (~30fps on phones, full rate on desktop) ---
    function frame(now) {
      rafId = requestAnimationFrame(frame);
      if (lowPower && now - lastTime < 32) return;
      const dt = Math.min((now - lastTime) / 1000, 0.1); // clamp after tab switches
      lastTime = now;
      clock += dt;
      updateParallax(dt);
      draw(dt);
    }

    function setRunning(shouldRun) {
      if (shouldRun === running) return;
      running = shouldRun;
      if (running) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(frame);
      } else {
        cancelAnimationFrame(rafId);
      }
    }

    // --- Pointer (desktop, non-touch) ---
    function onPointerMove(e) {
      parallax.tx = (e.clientX / window.innerWidth - 0.5) * 2 * CONFIG.parallaxMax;
      parallax.ty = (e.clientY / window.innerHeight - 0.5) * 2 * CONFIG.parallaxMax;
    }

    function onPointerLeave() {
      parallax.tx = 0;
      parallax.ty = 0;
    }

    function syncParallax() {
      const enable = finePointer.matches && !mobileQuery.matches && !reduceMotion.matches;
      if (enable === parallax.enabled) return;
      parallax.enabled = enable;
      if (enable) {
        hero.addEventListener('pointermove', onPointerMove, { passive: true });
        hero.addEventListener('pointerleave', onPointerLeave);
      } else {
        hero.removeEventListener('pointermove', onPointerMove);
        hero.removeEventListener('pointerleave', onPointerLeave);
        parallax.x = parallax.y = parallax.tx = parallax.ty = 0;
        els.cakeWrap.style.transform = '';
      }
    }

    // --- Public ---
    function start() {
      measure();
      buildParticles();
      syncParallax();

      // Reduced motion: one still frame, no loop
      if (reduceMotion.matches) {
        fx.steam = fx.dust = 1;
        draw(0);
        return;
      }

      // Only animate while the hero is on screen
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries) => {
          visible = entries[0].isIntersecting;
          setRunning(visible);
        }).observe(hero);
      }
      setRunning(true);
    }

    function handleResize() {
      measure();
      if (!running) draw(0);
    }

    function handleBreakpoint() {
      lowPower = mobileQuery.matches;
      measure();
      buildParticles();
      syncParallax();
      if (!running) draw(0);
    }

    return { fx, start, handleResize, handleBreakpoint };
  }

  // ============================================
  // INTRO TIMELINE (~3s)
  // ============================================
  function playIntro(chars, ambient) {
    const gsap = window.gsap;

    const tl = gsap.timeline({
      defaults: { ease: 'power2.out' },
      onComplete() {
        // Hand transforms back to CSS (hover lifts etc.); opacity stays at 1
        gsap.set([els.clock, els.headline, els.status, els.actions, els.ring, els.cake, els.glow], {
          clearProps: 'transform'
        });
      }
    });

    tl
      // 1. "5:00 AM" fades in like a clock face lighting up
      .fromTo(els.clock, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: 0.7 }, 0)

      // 2. Oven light brightens from the bottom
      .fromTo(els.glow,
        { opacity: 0, scaleY: 0.55 },
        { opacity: 1, scaleY: 1, duration: 1.8, ease: 'power1.inOut' }, 0.35)

      // 3. Steam starts rising
      .to(ambient.fx, { steam: 1, duration: 2.2, ease: 'none' }, 0.8)

      // 4. Cake emerges under the spotlight with a slow 1.08 → 1 settle
      .fromTo([els.spotlight, els.beam], { opacity: 0 }, { opacity: 1, duration: 1.6 }, 0.9)
      .fromTo(els.cakeFrame, { opacity: 0 }, { opacity: 1, duration: 1.4 }, 1.0)
      .fromTo(els.cake, { scale: 1.08 }, { scale: 1, duration: 2.2, ease: 'power3.out' }, 1.0)
      .fromTo(els.ring, { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 1.4 }, 1.2)
      .to(ambient.fx, { dust: 1, duration: 1.6 }, 1.1)

      // 5. "BAKE MASTERS" letter by letter, then one gold light sweep
      .set(els.title, { visibility: 'visible' }, 1.25)
      .fromTo(chars,
        { opacity: 0, yPercent: 40 },
        { opacity: 1, yPercent: 0, duration: 0.55, stagger: 0.045, ease: 'power3.out' }, 1.25)
      .fromTo(els.shine,
        { backgroundPosition: '100% 0%' },
        { backgroundPosition: '0% 0%', duration: 1, ease: 'power2.inOut' }, 1.95)

      // 6. Headline
      .fromTo(els.headline, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.8 }, 2.0)

      // 7. Status badge + buttons slide up last
      .fromTo([els.status, els.actions],
        { opacity: 0, y: 24 },
        { opacity: 1, y: 0, duration: 0.7, stagger: 0.12, ease: 'power3.out' }, 2.35)
      .fromTo(els.scroll, { opacity: 0 }, { opacity: 1, duration: 0.8 }, 2.8);
  }

  // Wait (briefly) for the cake image and fonts so nothing pops in mid-reveal
  function whenReady() {
    const img = els.cake;
    const imgReady = !img || img.complete
      ? Promise.resolve()
      : new Promise((resolve) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
    const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
    return Promise.race([Promise.all([imgReady, fontsReady]), timeout]);
  }

  // ============================================
  // SCROLL INDICATOR
  // ============================================
  function initScrollButton() {
    if (!els.scroll) return;
    els.scroll.addEventListener('click', () => {
      window.scrollTo({
        top: hero.getBoundingClientRect().bottom + window.scrollY,
        behavior: reduceMotion.matches ? 'instant' : 'smooth'
      });
    });
  }

  // ============================================
  // INIT
  // ============================================
  function init() {
    updateStatus();
    setInterval(updateStatus, 30000);

    setHeroOffset();
    initScrollButton();

    const ambient = els.canvas && els.canvas.getContext ? createAmbient(els.canvas) : null;

    // Resize handling (rAF-throttled)
    let resizeQueued = false;
    const onResize = () => {
      if (resizeQueued) return;
      resizeQueued = true;
      requestAnimationFrame(() => {
        resizeQueued = false;
        setHeroOffset();
        if (ambient) ambient.handleResize();
      });
    };
    if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(hero);
    window.addEventListener('resize', onResize);
    if (ambient) mobileQuery.addEventListener('change', ambient.handleBreakpoint);

    const canAnimate = !reduceMotion.matches
      && window.gsap
      && els.letters
      && root.classList.contains('hero-oven-js'); // false if the failsafe already revealed everything

    if (!canAnimate) {
      // Final state, instantly
      root.classList.remove('hero-oven-js');
      if (ambient) {
        ambient.fx.steam = ambient.fx.dust = 1;
        ambient.start();
      }
      return;
    }

    const chars = splitTitle();
    if (ambient) ambient.start();
    whenReady().then(() => playIntro(chars, ambient || { fx: {} }));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
