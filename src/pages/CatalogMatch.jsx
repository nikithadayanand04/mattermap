import { useMemo, useState } from 'react';
import { PageHead, Verdict } from '../components/ui.jsx';
import { parseMaterial, compareMaterials, standardize, VERDICT_META } from '../algo/material.js';
import { hungarianMax, greedyMatch } from '../algo/matching.js';
import { ALL_CATALOGS } from '../data/catalogs.js';

const ROW = 44;

export default function CatalogMatch() {
  const [ia, setIa] = useState(0);
  const [ib, setIb] = useState(1);
  const [mode, setMode] = useState('hungarian');
  const [thr, setThr] = useState(0.5);
  const [hover, setHover] = useState(null);
  const A = ALL_CATALOGS[ia], B = ALL_CATALOGS[ib];

  const { cmp, W, hung, greedy } = useMemo(() => {
    const pa = A.items.map(parseMaterial), pb = B.items.map(parseMaterial);
    const cmp = pa.map((x) => pb.map((y) => compareMaterials(x, y)));
    const W = cmp.map((r) => r.map((c) => c.score));
    return { cmp, W, hung: hungarianMax(W), greedy: greedyMatch(W) };
  }, [ia, ib]);

  const sel = mode === 'greedy' ? greedy : hung;
  const pairs = sel.pairs.filter(([i, j]) => W[i][j] >= thr);
  const diff = new Set(hung.pairs.map((p) => p.join()).filter((k) => !greedy.pairs.some((g) => g.join() === k)));
  const h = Math.max(A.items.length, B.items.length) * ROW;

  return (
    <div className="wrap page">
      <PageHead eyebrow="Bipartite matching" title="Match two company catalogs" tags={['Hungarian O(n³)', 'Greedy O(E log E)', 'Weighted bipartite graph']}>
        Every record in catalog A is connected to every record in catalog B with an edge weighted by the match score. The
        Hungarian algorithm finds the assignment with maximum total score; greedy picks the best edge first and can get stuck.
      </PageHead>

      <div className="card row" style={{ marginBottom: 16, gap: 16 }}>
        <div>
          <label className="label">LEFT CATALOG</label>
          <select className="input" value={ia} onChange={(e) => setIa(+e.target.value)} style={{ width: 'auto' }}>
            {ALL_CATALOGS.map((c, i) => <option key={i} value={i} disabled={i === ib}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">RIGHT CATALOG</label>
          <select className="input" value={ib} onChange={(e) => setIb(+e.target.value)} style={{ width: 'auto' }}>
            {ALL_CATALOGS.map((c, i) => <option key={i} value={i} disabled={i === ia}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">ALGORITHM</label>
          <div className="seg">
            <button className={mode === 'hungarian' ? 'on' : ''} onClick={() => setMode('hungarian')}>Hungarian</button>
            <button className={mode === 'greedy' ? 'on' : ''} onClick={() => setMode('greedy')}>Greedy</button>
          </div>
        </div>
        <div style={{ minWidth: 200 }}>
          <label className="label">MIN SCORE TO LINK · {thr.toFixed(2)}</label>
          <input type="range" min="0" max="0.95" step="0.05" value={thr} onChange={(e) => setThr(+e.target.value)} style={{ width: '100%' }} />
        </div>
        <span className="spacer" />
        <div className="row" style={{ gap: 22 }}>
          <div className="stat"><span>Hungarian total</span><b style={{ fontSize: 22, color: 'var(--accent)' }}>{hung.total.toFixed(3)}</b></div>
          <div className="stat"><span>Greedy total</span><b style={{ fontSize: 22, color: hung.total - greedy.total > 1e-9 ? 'var(--warn)' : 'var(--text)' }}>{greedy.total.toFixed(3)}</b></div>
        </div>
      </div>

      {hung.total - greedy.total > 1e-9 && (
        <div className="card small" style={{ marginBottom: 16, borderColor: 'color-mix(in oklab, var(--warn) 40%, var(--line))' }}>
          <b style={{ color: 'var(--warn)' }}>Greedy is sub-optimal here.</b>{' '}
          It grabbed the single highest edge first, which forced worse partners elsewhere. Hungarian re-assigns{' '}
          <b>{diff.size}</b> pair(s) to gain <b className="mono">+{(hung.total - greedy.total).toFixed(3)}</b> total score.
          {mode === 'hungarian' && ' Dashed lines mark pairs greedy would have missed.'}
        </div>
      )}

      <div className="card">
        <div className="grid keep" style={{ gridTemplateColumns: 'minmax(0,1fr) 160px minmax(0,1fr)', gap: 0 }}>
          <div>
            <div className="label">{A.name}</div>
            {A.items.map((t, i) => (
              <div key={i} style={{ height: ROW, paddingBottom: 6 }} onMouseEnter={() => setHover(['a', i])} onMouseLeave={() => setHover(null)}>
                <div className={`bip-item ${hover && ((hover[0] === 'a' && hover[1] === i) || (hover[0] === 'b' && pairs.some(([x, y]) => x === i && y === hover[1]))) ? 'hl' : ''}`} title={t}>{t}</div>
              </div>
            ))}
          </div>
          <svg width="160" height={h} style={{ marginTop: 22 }}>
            {pairs.map(([i, j]) => {
              const v = cmp[i][j].verdict;
              const c = VERDICT_META[v].color;
              const on = !hover || (hover[0] === 'a' ? hover[1] === i : hover[1] === j);
              const y1 = i * ROW + 19, y2 = j * ROW + 19;
              return (
                <g key={`${i}-${j}`} opacity={on ? 1 : 0.12} style={{ transition: 'opacity .2s' }}>
                  <path d={`M0 ${y1} C 80 ${y1}, 80 ${y2}, 160 ${y2}`} stroke={c} strokeWidth={1 + W[i][j] * 2.5} fill="none" strokeDasharray={mode === 'hungarian' && diff.has(`${i},${j}`) ? '5 4' : undefined} />
                  <text x="80" y={(y1 + y2) / 2 - 4} fontSize="10" fill={c} textAnchor="middle" fontFamily="JetBrains Mono">{W[i][j].toFixed(2)}</text>
                </g>
              );
            })}
          </svg>
          <div>
            <div className="label">{B.name}</div>
            {B.items.map((t, j) => (
              <div key={j} style={{ height: ROW, paddingBottom: 6 }} onMouseEnter={() => setHover(['b', j])} onMouseLeave={() => setHover(null)}>
                <div className={`bip-item ${hover && ((hover[0] === 'b' && hover[1] === j) || (hover[0] === 'a' && pairs.some(([x, y]) => y === j && x === hover[1]))) ? 'hl' : ''}`} title={t}>{t}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="row small" style={{ marginTop: 10, gap: 16 }}>
          {Object.entries(VERDICT_META).map(([k, m]) => <span key={k} style={{ color: m.color }}>━ {m.label}</span>)}
          <span className="dim">· line width ∝ score · hover to focus</span>
        </div>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3><span className="num">01</span> Weight matrix (scores)</h3>
          <div className="scroll-x">
            <table className="dp">
              <thead><tr><th />{B.items.map((_, j) => <th key={j}>B{j + 1}</th>)}</tr></thead>
              <tbody>
                {W.map((row, i) => (
                  <tr key={i}>
                    <th>A{i + 1}</th>
                    {row.map((w, j) => {
                      const chosen = sel.pairs.some(([x, y]) => x === i && y === j);
                      return (
                        <td key={j} title={`${A.items[i]}  ↔  ${B.items[j]}`} style={{ background: `color-mix(in oklab, var(--accent) ${Math.round(w * w * 55)}%, transparent)`, color: w > 0.6 ? 'var(--text)' : 'var(--dim)', outline: chosen ? '2px solid var(--warn)' : 'none', outlineOffset: -2 }}>
                          {w.toFixed(2).slice(1)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small dim" style={{ marginBottom: 0 }}>Outlined cells = chosen assignment. Hungarian solves this as a min-cost problem on (max − w) with dual potentials u, v.</p>
        </div>

        <div className="card">
          <h3><span className="num">02</span> Matched pairs → standard records</h3>
          <div className="scroll-x">
            <table className="tbl">
              <thead><tr><th>A</th><th>B</th><th>Verdict</th><th>Code</th></tr></thead>
              <tbody>
                {pairs.map(([i, j]) => {
                  const c = cmp[i][j];
                  return (
                    <tr key={`${i}-${j}`}>
                      <td className="mono">A{i + 1}</td>
                      <td className="mono">B{j + 1}</td>
                      <td style={{ color: VERDICT_META[c.verdict].color, whiteSpace: 'nowrap' }}>{VERDICT_META[c.verdict].icon} {c.verdict.toLowerCase()} <span className="dim mono">{c.score.toFixed(2)}</span></td>
                      <td className="mono small">{standardize(c.verdict === 'SUBSTITUTE' && c.direction === 'BforA' ? c.b : c.a).code}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
