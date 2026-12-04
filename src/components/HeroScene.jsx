import { useEffect, useState } from 'react';

/** Rendered still life: a pipe flange and pipe spool on a plinth under a raking shaft of window light. */
export default function HeroScene() {
  const [m, setM] = useState({ x: 0, y: 0 });
  const [narrow, setNarrow] = useState(() => window.innerWidth < 700);
  useEffect(() => {
    const r = () => setNarrow(window.innerWidth < 700);
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const on = (e) => setM({ x: e.clientX / window.innerWidth - 0.5, y: e.clientY / window.innerHeight - 0.5 });
    window.addEventListener('pointermove', on);
    return () => window.removeEventListener('pointermove', on);
  }, []);
  const p = (k) => `translate(${m.x * k} ${m.y * k * 0.6})`;
  const bolts = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2 + Math.PI / 8);

  return (
    <svg viewBox="0 0 1600 1000" preserveAspectRatio={narrow ? 'xMinYMid slice' : 'xMidYMid slice'} aria-hidden="true">
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#252d2a" />
          <stop offset=".7" stopColor="#1f2624" />
          <stop offset="1" stopColor="#2a312f" />
        </linearGradient>
        <radialGradient id="glowL" cx=".14" cy=".32" r=".32">
          <stop offset="0" stopColor="#c9d4d0" stopOpacity=".42" />
          <stop offset="1" stopColor="#c9d4d0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#59625e" />
          <stop offset="1" stopColor="#3a423f" />
        </linearGradient>
        <linearGradient id="slab" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c3331" />
          <stop offset="1" stopColor="#1c2120" />
        </linearGradient>
        <radialGradient id="face" cx=".34" cy=".3" r=".85">
          <stop offset="0" stopColor="#8f9894" />
          <stop offset=".5" stopColor="#5e6865" />
          <stop offset="1" stopColor="#323a37" />
        </radialGradient>
        <linearGradient id="edge" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#59625e" />
          <stop offset="1" stopColor="#2b3230" />
        </linearGradient>
        <linearGradient id="pipe" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4d5653" />
          <stop offset=".22" stopColor="#a9b2ae" />
          <stop offset=".42" stopColor="#8b9591" />
          <stop offset="1" stopColor="#262d2b" />
        </linearGradient>
        <radialGradient id="bore" cx=".6" cy=".4" r=".7">
          <stop offset="0" stopColor="#0c100f" />
          <stop offset="1" stopColor="#262d2b" />
        </radialGradient>
        <radialGradient id="vig" cx=".5" cy=".45" r=".75">
          <stop offset=".55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".55" />
        </radialGradient>
        <filter id="b60" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="60" /></filter>
        <filter id="b30" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="28" /></filter>
        <filter id="b12" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12" /></filter>
        <filter id="b4"><feGaussianBlur stdDeviation="3" /></filter>
        <filter id="soft"><feGaussianBlur stdDeviation="1.1" /></filter>
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch" /><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 0" /></filter>
      </defs>

      {/* wall + light */}
      <g transform={p(-10)}>
        <rect x="-60" y="-60" width="1720" height="1120" fill="url(#wall)" />
        <rect x="-60" y="-60" width="1720" height="1120" fill="url(#glowL)" />
        {/* arch niche, left */}
        <path d="M120 760 V250 Q120 60 300 40 V760 Z" fill="#3a4441" opacity=".55" filter="url(#b30)" />
        {/* diagonal shaft of window light across the wall */}
        <polygon points="560,60 820,40 1300,700 980,740" fill="#dfe8e4" opacity=".2" filter="url(#b60)" />
        <polygon points="620,120 760,110 1180,660 1010,680" fill="#e8efec" opacity=".14" filter="url(#b30)" />
        {/* mullion shadow inside the beam */}
        <polygon points="700,90 726,88 1130,680 1100,684" fill="#1a201e" opacity=".5" filter="url(#b12)" />
      </g>

      {/* floor */}
      <g transform={p(-4)}>
        <polygon points="-60,770 1660,735 1660,1060 -60,1060" fill="url(#floor)" />
        <polygon points="1000,745 1540,738 1660,860 1180,880" fill="#e3ebe7" opacity=".22" filter="url(#b30)" />
        {/* plinth slab */}
        <polygon points="40,820 1380,790 1520,930 -40,975" fill="url(#slab)" />
        <polygon points="40,820 1380,790 1384,798 44,829" fill="#5d6764" opacity=".5" />
      </g>

      {/* objects */}
      <g transform={p(14)}>
        {/* cast shadows (light from upper right) */}
        <ellipse cx="330" cy="880" rx="250" ry="34" fill="#070a09" opacity=".75" filter="url(#b30)" />
        <ellipse cx="820" cy="905" rx="380" ry="30" fill="#070a09" opacity=".7" filter="url(#b30)" />

        {/* flange standing on edge */}
        <g transform="translate(330 660) scale(.86)" filter="url(#soft)">
          <ellipse cx="46" cy="0" rx="200" ry="214" fill="url(#edge)" />
          <rect x="0" y="-214" width="46" height="428" fill="url(#edge)" />
          <ellipse cx="0" cy="0" rx="200" ry="214" fill="url(#face)" />
          <path d="M60 -204 A200 214 0 0 1 120 171" fill="none" stroke="#e6eeea" strokeOpacity=".55" strokeWidth="5" filter="url(#b4)" />
          <ellipse cx="0" cy="0" rx="118" ry="126" fill="none" stroke="#2e3533" strokeOpacity=".5" strokeWidth="6" filter="url(#b4)" />
          <ellipse cx="0" cy="0" rx="112" ry="120" fill="none" stroke="#cfd7d3" strokeOpacity=".28" strokeWidth="2" />
          {bolts.map((a, i) => (
            <g key={i} transform={`translate(${Math.cos(a) * 158} ${Math.sin(a) * 169})`}>
              <ellipse rx="17" ry="18" fill="#2a312f" />
              <ellipse cx="-2" cy="-2" rx="14" ry="15" fill="#1a201e" />
            </g>
          ))}
          <ellipse cx="0" cy="0" rx="76" ry="82" fill="url(#bore)" />
          <ellipse cx="0" cy="0" rx="76" ry="82" fill="none" stroke="#a9b2ae" strokeOpacity=".45" strokeWidth="3" />
        </g>

        {/* pipe spool lying on the plinth */}
        <g transform="translate(640 742)" filter="url(#soft)">
          <ellipse cx="560" cy="74" rx="30" ry="74" fill="url(#pipe)" />
          <rect x="0" y="0" width="560" height="148" fill="url(#pipe)" />
          <ellipse cx="0" cy="74" rx="34" ry="74" fill="#717b77" />
          <ellipse cx="0" cy="74" rx="34" ry="74" fill="none" stroke="#cdd5d1" strokeOpacity=".5" strokeWidth="2" />
          <ellipse cx="2" cy="74" rx="25" ry="60" fill="url(#bore)" />
          <rect x="40" y="26" width="500" height="8" rx="4" fill="#eef3f1" opacity=".35" filter="url(#b4)" />
          {/* stencilled tag on the pipe */}
          <g transform="translate(250 58)" opacity=".5">
            <rect width="150" height="30" rx="3" fill="#1b211f" opacity=".45" />
            <text x="12" y="20" fontFamily="JetBrains Mono" fontSize="13" fill="#e8efec">SS304 · DN50</text>
          </g>
        </g>

        {/* small blocks: gasket ring + elbow-ish cube */}
        <g transform="translate(1290 800)">
          <ellipse cx="0" cy="62" rx="120" ry="20" fill="#070a09" opacity=".6" filter="url(#b12)" />
          <ellipse cx="0" cy="40" rx="100" ry="26" fill="#3a4240" />
          <ellipse cx="0" cy="30" rx="100" ry="26" fill="#8b9591" />
          <ellipse cx="0" cy="30" rx="58" ry="15" fill="#2b3230" />
        </g>
      </g>

      <rect x="-60" y="-60" width="1720" height="1120" fill="url(#vig)" />
      <rect x="0" y="0" width="1600" height="1000" filter="url(#grain)" opacity=".18" />
    </svg>
  );
}
