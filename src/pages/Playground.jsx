import { useMemo, useState } from 'react';
import { PageHead, Verdict, Meter, highlight } from '../components/ui.jsx';
import { compareMaterials, standardize, MATERIAL_NAME } from '../algo/material.js';
import { kmpSearch, naiveSearch } from '../algo/strings.js';
import { PLAYGROUND_PRESETS } from '../data/catalogs.js';

const STATUS = {
  equal: ['match', 'var(--ok)'],
  sub: ['substitutable', 'var(--warn)'],
  missing: ['missing', 'var(--info)'],
  conflict: ['conflict', 'var(--bad)'],
};

function fmt(key, v) {
  if (v === undefined) return <span className="dim">—</span>;
  if (key === 'material') return MATERIAL_NAME[v] || v;
  return String(v);
}

function Pipeline({ p, side }) {
  return (
    <div className="card">
      <h3><span className="num">{side}</span> Normalisation pipeline</h3>
      <div className="steps">
        {p.steps.map((s, i) => (
          <div className="step" key={i}>
            <div className="dot">{i + 1}</div>
            <div><div className="nm">{s.name}</div><div className="val">{s.value}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DPTable({ align, A, B }) {
  const onPath = new Set(align.path.map(([i, j]) => `${i},${j}`));
  return (
    <div className="scroll-x">
      <table className="dp">
        <thead>
          <tr><th /><th>ε</th>{B.map((t, j) => <th key={j} title={t}>{t}</th>)}</tr>
        </thead>
        <tbody>
          {align.dp.map((row, i) => (
            <tr key={i}>
              <th title={A[i - 1]}>{i === 0 ? 'ε' : A[i - 1]}</th>
              {row.map((v, j) => <td key={j} className={onPath.has(`${i},${j}`) ? 'path' : ''}>{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Playground() {
  const [a, setA] = useState(PLAYGROUND_PRESETS[0].a);
  const [b, setB] = useState(PLAYGROUND_PRESETS[0].b);
  const [pat, setPat] = useState('PIPE');
  const r = useMemo(() => compareMaterials(a, b), [a, b]);
  const stdA = standardize(r.a), stdB = standardize(r.b);
  const recommended = r.verdict === 'SUBSTITUTE' && r.direction === 'BforA' ? stdB : stdA;

  const P = pat.toUpperCase();
  const ka = kmpSearch(a.toUpperCase(), P), kb = kmpSearch(b.toUpperCase(), P);
  const na = naiveSearch(a.toUpperCase(), P), nb = naiveSearch(b.toUpperCase(), P);

  const sh = r.shingle;
  const swap = () => { setA(b); setB(a); };

  return (
    <div className="wrap page">
      <PageHead eyebrow="Match Lab" title="Are these the same material?" tags={['Regex + tokenizer', 'Levenshtein DP', 'KMP', 'Rabin–Karp', 'Sequence alignment']}>
        Type any two material descriptions. Each passes through a normalisation pipeline, attributes are extracted and
        compared with engineering substitution rules, and string algorithms add a text-similarity signal.
      </PageHead>

      <div className="row" style={{ marginBottom: 14 }}>
        {PLAYGROUND_PRESETS.map((p) => (
          <button key={p.name} className={`chip ${p.a === a && p.b === b ? 'active' : ''}`} onClick={() => { setA(p.a); setB(p.b); }}>{p.name}</button>
        ))}
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr auto 1fr', alignItems: 'end' }}>
        <div><label className="label">RECORD A</label><input className="input" value={a} onChange={(e) => setA(e.target.value)} /></div>
        <button className="btn sm" onClick={swap} title="Swap">⇄</button>
        <div><label className="label">RECORD B</label><input className="input" value={b} onChange={(e) => setB(e.target.value)} /></div>
      </div>

      {/* verdict */}
      <div className="card" style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr)', gap: 24 }}>
        <div>
          <Verdict v={r.verdict} lg />
          <p style={{ fontSize: 16, lineHeight: 1.55, margin: '14px 0 18px' }}>{r.reason}</p>
          <div className="grid g3">
            {[['Match score', r.score], ['Attribute agreement', r.attrScore], ['Text similarity', r.textScore]].map(([l, v]) => (
              <div key={l}>
                <div className="row small" style={{ marginBottom: 6 }}><span className="muted">{l}</span><span className="spacer" /><b className="mono">{(v * 100).toFixed(0)}%</b></div>
                <Meter value={v} color={l === 'Match score' ? 'var(--accent)' : 'var(--accent2)'} />
              </div>
            ))}
          </div>
        </div>
        <div className="std-card">
          <div className="label">RECOMMENDED STANDARD RECORD</div>
          <div className="code">{recommended.code}</div>
          <div className="small muted mono" style={{ marginTop: 6 }}>{recommended.description}</div>
          {r.verdict === 'DIFFERENT' && (
            <div className="small" style={{ marginTop: 12, color: 'var(--bad)' }}>Keep separate: B → <span className="mono">{stdB.code}</span></div>
          )}
          {r.verdict === 'SUBSTITUTE' && (
            <div className="small" style={{ marginTop: 12, color: 'var(--warn)' }}>
              Link as substitute: <span className="mono">{(r.direction === 'BforA' ? stdB : stdA).code}</span> may replace <span className="mono">{(r.direction === 'BforA' ? stdA : stdB).code}</span>
            </div>
          )}
        </div>
      </div>

      {/* attribute comparison */}
      <div className="card" style={{ marginTop: 16 }}>
        <h3><span className="num">01</span> Attribute comparison</h3>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Attribute</th><th>Record A</th><th>Record B</th><th>Status</th><th>Weight</th></tr></thead>
            <tbody>
              {r.rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}{row.critical && <span className="pill" style={{ marginLeft: 8 }}>critical</span>}</td>
                  <td className="mono">{fmt(row.key, row.va)}</td>
                  <td className="mono">{fmt(row.key, row.vb)}</td>
                  <td><span style={{ color: STATUS[row.status][1] }}>● {STATUS[row.status][0]}</span></td>
                  <td className="mono dim">{row.w}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Pipeline p={r.a} side="A" />
        <Pipeline p={r.b} side="B" />
      </div>

      {/* DP */}
      <div className="card" style={{ marginTop: 16 }}>
        <h3><span className="num">02</span> Dynamic programming · token alignment</h3>
        <p className="small muted" style={{ marginTop: -6 }}>
          Edit-distance DP over canonical token sequences. <span className="mono">dp[i][j] = min(dp[i-1][j]+1, dp[i][j-1]+1, dp[i-1][j-1]+cost)</span>.
          Highlighted cells show the optimal traceback. Distance <b className="mono">{r.align.dist}</b>, similarity <b className="mono">{(r.align.similarity * 100).toFixed(0)}%</b>.
        </p>
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr)', gap: 20 }}>
          <DPTable align={r.align} A={r.a.canonical} B={r.b.canonical} />
          <div className="steps">
            {r.align.ops.map((o, i) => (
              <div key={i} className="row small mono" style={{ gap: 8 }}>
                <span className="pill" style={{ color: o.op === 'match' ? 'var(--ok)' : o.op === 'sub' ? 'var(--warn)' : 'var(--bad)', minWidth: 52, textAlign: 'center' }}>{o.op}</span>
                <span>{o.a ?? 'ε'}</span><span className="dim">→</span><span>{o.b ?? 'ε'}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        {/* Rabin–Karp */}
        <div className="card">
          <h3><span className="num">03</span> Rabin–Karp rolling-hash shingles</h3>
          <p className="small muted" style={{ marginTop: -6 }}>
            3-gram hashes computed in O(n) with a rolling polynomial hash (base 257, mod 10⁹+7). Jaccard = shared / union ={' '}
            <b className="mono">{sh.shared}/{sh.union} = {(sh.score * 100).toFixed(0)}%</b>
          </p>
          <div className="label">A</div>
          <div>{sh.ha.map((g, i) => <span key={i} className={`gram ${sh.sb.has(g.hash) ? 'hit' : ''}`} title={`hash ${g.hash}`}>{g.gram}</span>)}</div>
          <div className="label" style={{ marginTop: 10 }}>B</div>
          <div>{sh.hb.map((g, i) => <span key={i} className={`gram ${sh.sa.has(g.hash) ? 'hit' : ''}`} title={`hash ${g.hash}`}>{g.gram}</span>)}</div>
        </div>

        {/* KMP */}
        <div className="card">
          <h3><span className="num">04</span> KMP pattern search</h3>
          <input className="input" value={pat} onChange={(e) => setPat(e.target.value)} placeholder="pattern e.g. SS" />
          <div className="mono small" style={{ marginTop: 12, lineHeight: 1.9 }}>
            <div>A: {highlight(a.toUpperCase(), ka.matches, P.length)}</div>
            <div>B: {highlight(b.toUpperCase(), kb.matches, P.length)}</div>
          </div>
          {P && (
            <>
              <div className="label" style={{ marginTop: 12 }}>FAILURE FUNCTION π</div>
              <div className="scroll-x">
                <table className="dp"><tbody>
                  <tr><th>p</th>{P.split('').map((c, i) => <td key={i} style={{ color: 'var(--text)' }}>{c === ' ' ? '␣' : c}</td>)}</tr>
                  <tr><th>π</th>{ka.pi.map((v, i) => <td key={i} className={v ? 'path' : ''}>{v}</td>)}</tr>
                </tbody></table>
              </div>
              <div className="row small" style={{ marginTop: 12, gap: 18 }}>
                <span className="muted">Comparisons — KMP <b className="mono" style={{ color: 'var(--accent)' }}>{ka.comparisons + kb.comparisons}</b></span>
                <span className="muted">Naive <b className="mono">{na.comparisons + nb.comparisons}</b></span>
                <span className="muted">Matches <b className="mono">{ka.matches.length + kb.matches.length}</b></span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
