import { useMemo, useRef, useState } from 'react';
import { PageHead, Verdict, useToast } from '../components/ui.jsx';
import { parseMaterial, compareMaterials, standardize, VERDICT_META } from '../algo/material.js';
import { MaxHeap } from '../algo/structures.js';
import { ALL_CATALOGS } from '../data/catalogs.js';

const PRIORITY = {
  score: { label: 'Most promising first', f: (c) => c.score, help: 'priority = match score' },
  value: { label: 'Greedy: biggest saving', f: (c) => c.score * (c.verdict === 'IDENTICAL' ? 1.2 : c.verdict === 'SUBSTITUTE' ? 1 : 0.7), help: 'priority = score × verdict weight (identical 1.2, substitute 1.0, review 0.7): merges that remove duplicate stock first' },
  uncertain: { label: 'Most uncertain first', f: (c) => 1 - Math.abs(c.score - 0.7) * 2, help: 'priority = 1 − 2·|score − 0.7| (active-learning style)' },
};

function buildCandidates() {
  const recs = [];
  ALL_CATALOGS.forEach((c) => c.items.forEach((t, k) => recs.push({ label: `${c.prefix}-${k + 1}`, text: t, p: parseMaterial(t), org: c.prefix })));
  const out = [];
  for (let i = 0; i < recs.length; i++)
    for (let j = i + 1; j < recs.length; j++) {
      if (recs[i].org === recs[j].org) continue;
      const r = compareMaterials(recs[i].p, recs[j].p);
      if (r.score >= 0.45 && r.verdict !== 'DIFFERENT') out.push({ id: `${i}-${j}`, a: recs[i], b: recs[j], score: r.score, verdict: r.verdict, reason: r.reason, r });
    }
  return out;
}

function HeapTree({ arr, trace, f }) {
  const levels = 4;
  const shown = arr.slice(0, 2 ** levels - 1);
  const W = 760, H = 250;
  const xy = (i) => {
    const lvl = Math.floor(Math.log2(i + 1));
    const idx = i - (2 ** lvl - 1);
    const n = 2 ** lvl;
    return [((idx + 0.5) / n) * W, 30 + lvl * 62];
  };
  const tset = new Set(trace);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }}>
      {shown.map((_, i) => {
        if (i === 0) return null;
        const [x1, y1] = xy((i - 1) >> 1), [x2, y2] = xy(i);
        return <line key={`l${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={tset.has(i) && tset.has((i - 1) >> 1) ? 'var(--warn)' : 'var(--line2)'} strokeWidth={tset.has(i) ? 2 : 1} />;
      })}
      {shown.map((c, i) => {
        const [x, y] = xy(i);
        const col = VERDICT_META[c.verdict].color;
        return (
          <g key={c.id} transform={`translate(${x},${y})`} className="heap-node">
            <circle r="19" fill={i === 0 ? col : 'var(--bg)'} stroke={tset.has(i) ? 'var(--warn)' : col} strokeWidth={tset.has(i) ? 3 : 1.5} />
            <text y="4" textAnchor="middle" fontSize="10.5" fontFamily="JetBrains Mono" fill={i === 0 ? '#05080c' : 'var(--text)'} fontWeight="600">{f(c).toFixed(2)}</text>
            <title>{`${c.a.text} ↔ ${c.b.text}`}</title>
          </g>
        );
      })}
      {arr.length > shown.length && <text x={W - 6} y={H - 6} textAnchor="end" fontSize="11" fill="var(--dim)" fontFamily="JetBrains Mono">+{arr.length - shown.length} more below</text>}
    </svg>
  );
}

export default function ReviewQueue() {
  const all = useMemo(buildCandidates, []);
  const [mode, setMode] = useState('score');
  const heapRef = useRef(null);
  const [, force] = useState(0);
  const [trace, setTrace] = useState([]);
  const [log, setLog] = useState([]);
  const [toast, showToast] = useToast();
  const [opCount, setOpCount] = useState({ swaps: 0, ops: 0 });

  const rebuild = (m) => {
    const h = new MaxHeap(PRIORITY[m].f);
    let swaps = 0;
    all.forEach((c) => { swaps += h.push(c).length - 1; });
    heapRef.current = h;
    setTrace([]);
    setOpCount({ swaps, ops: all.length });
  };
  if (!heapRef.current) rebuild(mode);
  const heap = heapRef.current;
  const f = PRIORITY[mode].f;
  const top = heap.peek();

  const decide = (decision) => {
    const { item, trace } = heap.pop();
    setTrace(trace);
    setOpCount((o) => ({ swaps: o.swaps + Math.max(trace.length - 1, 0), ops: o.ops + 1 }));
    setLog((l) => [{ ...item, decision }, ...l]);
    showToast(`${decision === 'accept' ? '✓ Merged' : decision === 'reject' ? '✕ Rejected' : '↷ Deferred'} · extract-max took ${Math.max(trace.length - 1, 0)} swap(s)`);
    if (decision === 'skip') {
      // re-insert with lowered priority
      const lowered = { ...item, id: `${item.id}-s${Date.now()}`, score: item.score * 0.8 };
      const t = heap.push(lowered);
      setTrace(t);
    }
    force((x) => x + 1);
  };

  const accepted = log.filter((l) => l.decision === 'accept').length;
  const rejected = log.filter((l) => l.decision === 'reject').length;

  return (
    <div className="wrap page">
      {toast}
      <PageHead eyebrow="Heaps · Greedy" title="Reviewer queue" tags={['Binary max-heap', 'O(log n) extract-max', 'Greedy prioritisation']}>
        Automatic matching is never 100% safe, so uncertain pairs go to human experts. A binary max-heap always serves the
        highest-priority candidate next, choosing the best option at each step. Each decision is an O(log n) extract-max.
      </PageHead>

      <div className="card row" style={{ marginBottom: 16 }}>
        <div>
          <label className="label">PRIORITY RULE</label>
          <div className="seg">
            {Object.entries(PRIORITY).map(([k, p]) => (
              <button key={k} className={mode === k ? 'on' : ''} onClick={() => { setMode(k); rebuild(k); setLog([]); }}>{p.label}</button>
            ))}
          </div>
          <div className="small dim mono" style={{ marginTop: 6 }}>{PRIORITY[mode].help}</div>
        </div>
        <span className="spacer" />
        <div className="row" style={{ gap: 26 }}>
          <div className="stat"><span>In queue</span><b>{heap.size}</b></div>
          <div className="stat"><span>Merged</span><b style={{ color: 'var(--ok)' }}>{accepted}</b></div>
          <div className="stat"><span>Rejected</span><b style={{ color: 'var(--bad)' }}>{rejected}</b></div>
          <div className="stat"><span>Heap swaps / ops</span><b className="mono" style={{ fontSize: 20 }}>{opCount.swaps}/{opCount.ops}</b></div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.15fr) minmax(0,1fr)', alignItems: 'start' }}>
        <div className="card">
          <h3><span className="num">TOP</span> Next candidate</h3>
          {top ? (
            <>
              <div className="grid g2" style={{ gap: 10 }}>
                {[top.a, top.b].map((x) => (
                  <div key={x.label} style={{ padding: 12, border: '1px solid var(--line)', borderRadius: 10, background: 'var(--bg)' }}>
                    <div className="label">{x.label}</div>
                    <div className="mono" style={{ fontSize: 14 }}>{x.text}</div>
                    <div className="mono small" style={{ color: 'var(--accent)', marginTop: 6 }}>{standardize(x.p).code}</div>
                  </div>
                ))}
              </div>
              <div className="row" style={{ margin: '14px 0' }}>
                <Verdict v={top.verdict} />
                <span className="mono small muted">score {top.score.toFixed(3)} · priority {f(top).toFixed(3)}</span>
              </div>
              <p className="small muted" style={{ marginTop: 0 }}>{top.reason}</p>
              <div className="row">
                <button className="btn ok" onClick={() => decide('accept')}>✓ Accept & merge</button>
                <button className="btn bad" onClick={() => decide('reject')}>✕ Reject</button>
                <button className="btn" onClick={() => decide('skip')}>↷ Defer (re-insert ×0.8)</button>
              </div>
            </>
          ) : (
            <div className="muted">Queue empty — all candidates reviewed. 🎉</div>
          )}
        </div>

        <div className="card">
          <h3><span className="num">LOG</span> Decisions</h3>
          {log.length === 0 && <div className="small muted">Your accept / reject decisions appear here. Accepted pairs become links in the master data.</div>}
          <div style={{ maxHeight: 290, overflow: 'auto' }}>
            {log.map((l, i) => (
              <div key={i} className="row small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', flexWrap: 'nowrap' }}>
                <span style={{ color: l.decision === 'accept' ? 'var(--ok)' : l.decision === 'reject' ? 'var(--bad)' : 'var(--muted)', width: 16 }}>{l.decision === 'accept' ? '✓' : l.decision === 'reject' ? '✕' : '↷'}</span>
                <span className="mono">{l.a.label} ↔ {l.b.label}</span>
                <span className="dim mono">{l.score.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3><span className="num">HEAP</span> Live binary max-heap (top 4 levels)</h3>
        <p className="small muted" style={{ marginTop: -6 }}>Node value = priority. Amber path = the sift-down / sift-up performed by your last operation. Parent ≥ children holds everywhere.</p>
        <HeapTree arr={heap.a} trace={trace} f={f} />
        <div className="label" style={{ marginTop: 6 }}>ARRAY REPRESENTATION · children of i at 2i+1, 2i+2</div>
        <div className="scroll-x">
          <div className="row mono small" style={{ flexWrap: 'nowrap', gap: 4 }}>
            {heap.a.slice(0, 24).map((c, i) => (
              <div key={c.id} style={{ minWidth: 46, textAlign: 'center', padding: '6px 4px', borderRadius: 7, border: `1px solid ${trace.includes(i) ? 'var(--warn)' : 'var(--line)'}`, background: 'var(--bg)' }}>
                <div className="dim" style={{ fontSize: 10 }}>[{i}]</div>{f(c).toFixed(2)}
              </div>
            ))}
            {heap.size > 24 && <span className="dim">…</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
