import React from 'react';
import { createRoot } from 'react-dom/client';
import { TactileCreditCard, TactileGlassFx } from 'tactile-glass-ui';

// Same markup + classes as the kit's default card, re-flowed for a portrait 224x320 card.
function Face({ p }) {
  // project card face: same text as the old card, kit glass underneath
  return (
    <>
      <div className="credit-card-top">
        <span className="ac-icon" dangerouslySetInnerHTML={{ __html: p.icon }} />
        <span className="credit-card-bank-name ac-cat">{p.bankName}</span>
      </div>
      <div>
        <div className="ac-title">{p.title}</div>
        <div className="credit-card-number ac-stack">
          {p.stack.map((s) => <span key={s}>{s}</span>)}
        </div>
        <div className="ac-year">{p.tier}</div>
      </div>
    </>
  );
}

if (!document.getElementById('ac-extra')) {
  const s = document.createElement('style'); s.id = 'ac-extra';
  s.textContent = `.tactile-credit-card{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,system-ui,sans-serif}
.ac-title{font:600 22px/1.15 Inter,-apple-system,system-ui,sans-serif;color:var(--card-text);letter-spacing:-.01em;margin-bottom:10px}
.credit-card-number.ac-stack{flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:3px;font-size:10px;letter-spacing:.18em;color:var(--card-icon-muted)}
.credit-card-number.ac-stack span{white-space:nowrap}\n.ac-cat{font-size:10px!important;letter-spacing:.16em!important}\n.ac-icon{display:flex;width:26px;height:26px;opacity:.9}\n.ac-year{margin-top:14px;font:500 10px/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.18em;color:var(--card-icon-muted)}`;
  document.head.appendChild(s);
}

window.TGCard = {
  mount(el, p) {
    const root = createRoot(el);
    root.render(
      <TactileCreditCard radius={24} tilt3d={true} maxTilt={12} auroraFlow={0} fluidAuraWidth={0} fluidBrightness={0} style={{ width: '100%', height: '100%' }} onClick={p.onClick}>
        <Face p={p} />
      </TactileCreditCard>
    );
    return () => root.unmount();
  },
  // glass(host, card, radius): a TactileGlassFx hull filling `host` (behind the card's content).
  // Pointer events on the card are forwarded to the hull, so hover light / glow / click ripple still fire.
  glass(host, card, radius, tilt) {
    const root = createRoot(host);
    root.render(
      <TactileGlassFx refraction={88} thickness={88} bevelWidth={8} frost={24} dispersion={96} sheen={24}
        lightAngle={24} darkness={8} rim={24} fluidBrightness={0} fluidSpeed={88} fluidScale={56}
        fluidAuraWidth={0} fluidCenter={0} auroraFlow={0} hoverBrightness={200} lightTrackingStrength={100}
        shockwaveStrength={96} style={{ position: 'absolute', inset: 0, borderRadius: radius + 'px' }} />
    );
    const fwd = (type) => (e) => {
      const hull = host.firstElementChild; if (!hull) return;
      try { hull.dispatchEvent(new PointerEvent(type, { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType })); } catch (err) {}
    };
    const evs = ['pointerenter', 'pointermove', 'pointerleave', 'pointerdown'].map((t) => [t, fwd(t)]);
    evs.forEach(([t, f]) => card.addEventListener(t, f));

    // 3D tilt, same physics as TactileCreditCard: ease 0.12 in / 0.08 out, scale 1.03, 1000px perspective
    let reduce = false; try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    const maxTilt = tilt || 0;
    let tx = 0, ty = 0, ts = 1, cx = 0, cy = 0, cs = 1, hov = false, raf = 0;
    const step = () => {
      const k = hov ? 0.12 : 0.08;
      cx += (tx - cx) * k; cy += (ty - cy) * k; cs += (ts - cs) * k;
      card.style.transform = 'perspective(1000px) rotateX(' + cx.toFixed(2) + 'deg) rotateY(' + cy.toFixed(2) + 'deg) scale3d(' + cs.toFixed(3) + ',' + cs.toFixed(3) + ',1)';
      const moving = Math.abs(tx - cx) > 0.01 || Math.abs(ty - cy) > 0.01 || Math.abs(ts - cs) > 0.001;
      if (hov || moving) raf = requestAnimationFrame(step); else { raf = 0; card.style.transform = ''; }
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
    const onMove = (e) => {
      const r = card.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
      const ny = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
      hov = true; tx = -ny * maxTilt * 0.92; ty = nx * maxTilt * 1.08; ts = 1.03; kick();
    };
    const onLeave = () => { hov = false; tx = 0; ty = 0; ts = 1; kick(); };
    const onUp = (e) => { if (e.pointerType === 'touch') onLeave(); };
    if (maxTilt > 0 && !reduce) {
      card.style.willChange = 'transform';
      card.addEventListener('pointermove', onMove); card.addEventListener('pointerenter', onMove);
      card.addEventListener('pointerleave', onLeave); card.addEventListener('pointerup', onUp);
    }
    return () => {
      evs.forEach(([t, f]) => card.removeEventListener(t, f));
      card.removeEventListener('pointermove', onMove); card.removeEventListener('pointerenter', onMove);
      card.removeEventListener('pointerleave', onLeave); card.removeEventListener('pointerup', onUp);
      if (raf) cancelAnimationFrame(raf); card.style.transform = '';
      root.unmount();
    };
  },
  webgl2() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } },
};
