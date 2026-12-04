import { useEffect, useRef, useState } from 'react';
import { VERDICT_META } from '../algo/material.js';

/**
 * MediaSlot — shows a Higgsfield-generated asset from /public/media if it exists,
 * otherwise renders the built-in fallback. Drop files in public/media/ to replace visuals.
 */
export function MediaSlot({ video, image, fallback, alt = '', showHint = false }) {
  const [state, setState] = useState(video ? 'video' : image ? 'image' : 'fallback');
  if (state === 'video')
    return (
      <video src={video} autoPlay muted loop playsInline onError={() => setState(image ? 'image' : 'fallback')} />
    );
  if (state === 'image') return <img src={image} alt={alt} onError={() => setState('fallback')} />;
  return (
    <>
      {fallback}
      {showHint && <span className="slot-hint">media slot · {video || image}</span>}
    </>
  );
}

export function Verdict({ v, lg }) {
  const m = VERDICT_META[v];
  return (
    <span className={`verdict ${lg ? 'lg' : ''}`} style={{ color: m.color, borderColor: `color-mix(in oklab, ${m.color} 45%, transparent)`, background: `color-mix(in oklab, ${m.color} 9%, transparent)` }}>
      <span className="ic" style={{ background: m.color }}>{m.icon}</span>
      {m.label}
    </span>
  );
}

export function Meter({ value, color = 'var(--accent)' }) {
  return (
    <div className="meter"><i style={{ width: `${Math.round(value * 100)}%`, background: color }} /></div>
  );
}

export function PageHead({ eyebrow, title, children, tags = [] }) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h2>{title}</h2>
        {children && <p>{children}</p>}
      </div>
      {tags.length > 0 && (
        <div className="algo-tags">{tags.map((t) => <span key={t} className="algo-tag">{t}</span>)}</div>
      )}
    </div>
  );
}

/** Animated "records snapping into clusters" canvas — default hero background */
export function NetworkCanvas() {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c.getContext('2d');
    let w, h, raf;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = c.clientWidth; h = c.clientHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const CL = 7;
    const centers = Array.from({ length: CL }, (_, i) => ({ x: 0.45 + 0.5 * Math.cos(i * 0.9) * 0.6, y: 0.5 + 0.5 * Math.sin(i * 1.7) * 0.6 }));
    const pts = Array.from({ length: 120 }, (_, i) => ({ x: Math.random(), y: Math.random(), vx: 0, vy: 0, c: i % CL }));
    let t = 0;
    const draw = () => {
      t += 0.006;
      const pull = (Math.sin(t) + 1) / 2; // breathe between chaos and clusters
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        const cc = centers[p.c];
        const tx = cc.x + 0.05 * Math.cos(t * 3 + p.c), ty = cc.y + 0.05 * Math.sin(t * 2 + p.c);
        p.vx += (tx - p.x) * 0.0009 * pull + (Math.random() - 0.5) * 0.0004;
        p.vy += (ty - p.y) * 0.0009 * pull + (Math.random() - 0.5) * 0.0004;
        p.vx *= 0.96; p.vy *= 0.96;
        p.x += p.vx; p.y += p.vy;
      }
      for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i], b = pts[j];
          const dx = (a.x - b.x) * w, dy = (a.y - b.y) * h;
          const d = Math.hypot(dx, dy);
          if (d < 90) {
            const same = a.c === b.c;
            ctx.strokeStyle = same ? `rgba(62,230,193,${0.35 * (1 - d / 90)})` : `rgba(124,140,255,${0.12 * (1 - d / 90)})`;
            ctx.lineWidth = same ? 1 : 0.6;
            ctx.beginPath(); ctx.moveTo(a.x * w, a.y * h); ctx.lineTo(b.x * w, b.y * h); ctx.stroke();
          }
        }
      for (const p of pts) {
        ctx.fillStyle = p.c % 2 ? '#7c8cff' : '#3ee6c1';
        ctx.beginPath(); ctx.arc(p.x * w, p.y * h, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={ref} />;
}

export function useToast() {
  const [msg, setMsg] = useState(null);
  const show = (m) => { setMsg(m); clearTimeout(show.t); show.t = setTimeout(() => setMsg(null), 2200); };
  const node = msg ? <div className="toast">{msg}</div> : null;
  return [node, show];
}

export function highlight(text, starts, len) {
  if (!starts.length || !len) return text;
  const out = [];
  let last = 0;
  starts.forEach((s, i) => {
    if (s < last) return;
    out.push(text.slice(last, s));
    out.push(<mark key={i}>{text.slice(s, s + len)}</mark>);
    last = s + len;
  });
  out.push(text.slice(last));
  return out;
}
