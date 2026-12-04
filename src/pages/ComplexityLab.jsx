import { useState } from 'react';
import { PageHead } from '../components/ui.jsx';
import { runBenchmark, generateCatalog } from '../algo/generate.js';

const SIZES = [100, 200, 400, 800, 1600, 3200];
const SERIES = [
  { k: 'naive', label: 'Brute force all-pairs · O(n²)', c: 'var(--bad)' },
  { k: 'block', label: 'Merge-sort blocking · O(n log n + Σb²)', c: 'var(--warn)' },
  { k: 'hash', label: 'Rabin–Karp fingerprint index · ~O(n)', c: 'var(--accent)' },
];

const THEORY = [
  ['Normalise + extract', 'O(L)', 'per record, L = description length'],
  ['Spell correction (Levenshtein DP)', 'O(V · L²)', 'V = vocabulary size, bounded length filter prunes most'],
  ['KMP search', 'O(n + m)', 'π table O(m), scan O(n); never re-reads text'],
  ['Naive search', 'O(n · m)', 'worst case, for comparison'],
  ['Rabin–Karp shingles', 'O(L)', 'rolling hash, O(1) per shift'],
  ['Token alignment DP', 'O(p · q)', 'p, q = canonical token counts (≈ 5–8)'],
  ['Merge sort (blocking)', 'O(n log n)', 'stable, guaranteed bound'],
  ['Hungarian assignment', 'O(n³)', 'optimal max-weight bipartite matching'],
  ['Greedy matching', 'O(E log E)', 'E = n·m edges, fast but not optimal'],
  ['Union–Find clustering', 'O(α(n))', 'per op, path compression + union by rank'],
  ['Heap insert / extract-max', 'O(log n)', 'review queue'],
  ['BFS substitute chain', 'O(V + E)', 'material graph'],
];

function Chart({ rows, metric, log }) {
  const W = 760, H = 340, P = { l: 64, r: 20, t: 20, b: 40 };
  const get = (r, k) => r[k] && (metric === 'ms' ? Math.max(r[k].ms, 0.01) : Math.max(r[k].comps, 1));
  const vals = rows.flatMap((r) => SERIES.map((s) => get(r, s.k)).filter(Boolean));
  if (!vals.length) return null;
  const maxV = Math.max(...vals), minV = Math.min(...vals);
  const xs = rows.map((r) => r.n);
  const xMin = Math.log2(xs[0]), xMax = Math.log2(SIZES[SIZES.length - 1]);
  const X = (n) => P.l + ((Math.log2(n) - xMin) / Math.max(xMax - xMin, 1)) * (W - P.l - P.r);
  const Y = (v) => {
    const t = log ? (Math.log10(v) - Math.log10(minV)) / Math.max(Math.log10(maxV) - Math.log10(minV), 1e-9) : v / maxV;
    return H - P.b - t * (H - P.t - P.b);
  };
  const ticks = log
    ? Array.from({ length: Math.ceil(Math.log10(maxV)) - Math.floor(Math.log10(minV)) + 1 }, (_, i) => 10 ** (Math.floor(Math.log10(minV)) + i)).filter((v) => v >= minV * 0.99 && v <= maxV * 1.01)
    : [0, 0.25, 0.5, 0.75, 1].map((t) => t * maxV);
  const fmt = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k` : v >= 1 ? v.toFixed(0) : v.toFixed(2));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={P.l} x2={W - P.r} y1={Y(Math.max(v, minV))} y2={Y(Math.max(v, minV))} stroke="var(--line)" />
          <text x={P.l - 8} y={Y(Math.max(v, minV)) + 4} textAnchor="end" fontSize="11" fill="var(--dim)" fontFamily="JetBrains Mono">{fmt(v)}</text>
        </g>
      ))}
      {SIZES.map((n) => (
        <text key={n} x={X(n)} y={H - P.b + 20} textAnchor="middle" fontSize="11" fill="var(--dim)" fontFamily="JetBrains Mono">{n}</text>
      ))}
      <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="var(--muted)">catalog size n (records)</text>
      {SERIES.map((s) => {
        const pts = rows.filter((r) => r[s.k]).map((r) => [X(r.n), Y(get(r, s.k)), r]);
        return (
          <g key={s.k}>
            <polyline points={pts.map((p) => p.slice(0, 2).join(',')).join(' ')} fill="none" stroke={s.c} strokeWidth="2.5" strokeLinejoin="round" />
            {pts.map(([x, y, r]) => (
              <g key={r.n}>
                <circle cx={x} cy={y} r="4.5" fill="var(--bg)" stroke={s.c} strokeWidth="2" />
                <title>{`${s.label}\nn=${r.n}: ${r[s.k].ms.toFixed(2)} ms, ${r[s.k].comps.toLocaleString()} comparisons`}</title>
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export default function ComplexityLab() {
  const [rows, setRows] = useState([]);
  const [running, setRunning] = useState(false);
  const [metric, setMetric] = useState('comps');
  const [log, setLog] = useState(true);

  const run = async () => {
    setRunning(true);
    setRows([]);
    const acc = [];
    for (const n of SIZES) {
      await new Promise((r) => setTimeout(r, 30)); // let the UI paint between sizes
      acc.push(runBenchmark([n])[0]);
      setRows([...acc]);
    }
    setRunning(false);
  };

  const last = rows[rows.length - 1];
  const sample = generateCatalog(6, 3);

  return (
    <div className="wrap page">
      <PageHead eyebrow="Complexity analysis" title="What happens when the catalog grows?" tags={['Empirical runtime', 'Comparison counting', 'Asymptotic bounds']}>
        Synthetic catalogs are generated in many writing styles, then de-duplicated three ways. Everything runs live in your
        browser. Brute force compares every pair. Blocking merge-sorts records by (type, size) and compares only inside a
        block. A fingerprint index hashes the canonical form and only checks bucket collisions.
      </PageHead>

      <div className="card row" style={{ marginBottom: 16 }}>
        <button className="btn primary" onClick={run} disabled={running}>{running ? `Running… n=${SIZES[rows.length] ?? ''}` : rows.length ? '↻ Re-run benchmark' : '▶ Run benchmark'}</button>
        <div className="seg">
          <button className={metric === 'comps' ? 'on' : ''} onClick={() => setMetric('comps')}>Comparisons</button>
          <button className={metric === 'ms' ? 'on' : ''} onClick={() => setMetric('ms')}>Time (ms)</button>
        </div>
        <div className="seg">
          <button className={log ? 'on' : ''} onClick={() => setLog(true)}>Log scale</button>
          <button className={!log ? 'on' : ''} onClick={() => setLog(false)}>Linear</button>
        </div>
        <span className="spacer" />
        <span className="small dim">Brute force stops at n = 800 (it would take ~1 min at 3200).</span>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.8fr) minmax(0,1fr)', alignItems: 'start' }}>
        <div className="card">
          <div className="row small" style={{ marginBottom: 8, gap: 16 }}>
            {SERIES.map((s) => <span key={s.k} style={{ color: s.c }}>━ {s.label}</span>)}
          </div>
          {rows.length ? <Chart rows={rows} metric={metric} log={log} /> : (
            <div style={{ height: 300, display: 'grid', placeItems: 'center' }} className="muted">Press <b>Run benchmark</b> to measure.</div>
          )}
          {rows.length > 0 && (
            <div className="scroll-x">
              <table className="tbl" style={{ marginTop: 10 }}>
                <thead><tr><th>n</th><th>Brute force</th><th>Blocking</th><th>Hash index</th><th>Duplicates found</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.n} className="mono">
                      <td>{r.n}</td>
                      <td>{r.naive ? `${r.naive.comps.toLocaleString()} · ${r.naive.ms.toFixed(0)}ms` : '—'}</td>
                      <td>{r.block.comps.toLocaleString()} · {r.block.ms.toFixed(1)}ms</td>
                      <td>{r.hash.comps.toLocaleString()} · {r.hash.ms.toFixed(2)}ms</td>
                      <td>{r.naive ? `${r.naive.found} / ` : ''}{r.block.found} / {r.hash.found}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid" style={{ gap: 16 }}>
          {last && (
            <div className="card">
              <h3><span className="num">n={last.n}</span> Result</h3>
              <div className="stat"><span>Blocking cuts comparisons by</span><b style={{ color: 'var(--warn)' }}>{(((last.n * (last.n - 1)) / 2) / Math.max(last.block.comps, 1)).toFixed(0)}×</b></div>
              <div className="stat" style={{ marginTop: 10 }}><span>Hash index cuts comparisons by</span><b style={{ color: 'var(--accent)' }}>{(((last.n * (last.n - 1)) / 2) / Math.max(last.hash.comps, 1)).toFixed(0)}×</b></div>
              <p className="small muted" style={{ marginBottom: 0 }}>Doubling n roughly <b>quadruples</b> brute-force work, while blocking grows close to linearly as long as blocks stay small. The hash index finds exact canonical duplicates only, so blocking + full comparison is still needed to detect substitutes.</p>
            </div>
          )}
          <div className="card">
            <h3><span className="num">GEN</span> Sample synthetic records</h3>
            {sample.map((s) => <div key={s} className="mono small muted" style={{ padding: '3px 0' }}>{s}</div>)}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3><span className="num">O( )</span> Theoretical complexity of every component</h3>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Component</th><th>Time</th><th>Notes</th></tr></thead>
            <tbody>{THEORY.map(([a, b, c]) => <tr key={a}><td>{a}</td><td className="mono" style={{ color: 'var(--accent)' }}>{b}</td><td className="muted">{c}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
