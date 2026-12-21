// Reference implementation of the landing fluid cursor, taken from the approved design.
// Port it into a client component (useEffect + a <canvas>), keep the numbers.
// Canvas: 1280x820 logical size scaled to the viewport, CSS filter: blur(16px) saturate(140%),
// pointer-events: none, behind the content (z-index 0). data-theme='dark' on the dark site.

class FluidCursor {
  fluid() {
    // Fluid cursor: soft splats that drift, spread and fade. Only the pointer makes them;
    // the loop sleeps when nothing is left, so an idle page costs nothing.
    const cv = this._cv; if (!cv || !cv.getContext) return;
    const ctx = cv.getContext('2d');
    const dark = cv.getAttribute('data-theme') === 'dark';
    let reduce = false; try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (reduce) return;                            // reduced motion: no trail at all
    const parts = [];
    const MAX = 120;
    const paint = () => {
      ctx.globalCompositeOperation = 'destination-out';   // fade what is already drawn
      ctx.fillStyle = 'rgba(0,0,0,' + (dark ? 0.06 : 0.07) + ')';
      ctx.fillRect(0, 0, 1280, 820);
      ctx.globalCompositeOperation = dark ? 'screen' : 'source-over'; // screen never blows out to white
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.x += p.vx; p.y += p.vy; p.vx *= 0.94; p.vy *= 0.94; p.r += 1.1; p.life -= 0.014;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        const a = (dark ? 0.17 : 0.14) * p.life;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, 'hsla(' + p.h + ',90%,' + (dark ? 58 : 56) + '%,' + a + ')');
        g.addColorStop(1, 'hsla(' + p.h + ',85%,60%,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
      }
      if (!parts.length) { ctx.clearRect(0, 0, 1280, 820); this._raf = 0; return; } // sleep
      if (!this._dead) this._raf = requestAnimationFrame(paint);
    };
    // colours stay in the background's band: teal -> blue -> indigo -> violet
    const hue = (t) => 225 + 40 * Math.sin(t * 0.0009);
    this._splat = (x0, y0, x1, y1, t) => {
      const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
      const n = Math.max(1, Math.min(8, Math.ceil(dist / 14)));  // fill gaps on fast moves
      const vx = Math.max(-14, Math.min(14, dx * 0.3)), vy = Math.max(-14, Math.min(14, dy * 0.3));
      for (let k = 1; k <= n; k++) {
        const f = k / n;
        parts.push({ x: x0 + dx * f, y: y0 + dy * f, vx: vx, vy: vy, r: 26, life: 1, h: hue(t + k * 6) });
      }
      while (parts.length > MAX) parts.shift();
      if (!this._raf && !this._dead) this._raf = requestAnimationFrame(paint); // wake up
    };
  }

}

// Pointer handler (attach to the page wrapper's pointermove; reset on pointerleave):
//       move: (e) => {
//         if (!this._splat) return;
//         const r = e.currentTarget.getBoundingClientRect();
//         const x = (e.clientX - r.left) * (1280 / r.width), y = (e.clientY - r.top) * (820 / r.height);
//         const px = this._px == null ? x : this._px, py = this._py == null ? y : this._py;
//         this._splat(px, py, x, y, performance.now());
//         this._px = x; this._py = y;
//       },
// 
// on pointerleave: px = py = null  (prevents a streak when the pointer comes back)
