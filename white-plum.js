/* ==========================================================================
   WHITE PLUM PAGE — story timeline that fills as you scroll
   (no dependencies; static for prefers-reduced-motion)
   ========================================================================== */
(function () {
  'use strict';

  const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Story timeline progress ---------- */
  const timeline = document.querySelector('.plum-timeline');
  if (timeline) {
    const steps = Array.from(timeline.querySelectorAll('.plum-step'));
    let ticking = false;

    const update = () => {
      ticking = false;
      if (reduceMQ.matches) {
        steps.forEach((s) => s.classList.add('is-active'));
        timeline.style.setProperty('--progress', '1');
        return;
      }
      const vh = window.innerHeight;
      const mark = vh * 0.62; // the "reading line"
      const r = timeline.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (mark - r.top) / r.height));
      timeline.style.setProperty('--progress', p.toFixed(4));
      steps.forEach((s) => {
        const sr = s.getBoundingClientRect();
        s.classList.toggle('is-active', sr.top < mark);
      });
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    update();
  }

})();
