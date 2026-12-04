import { useMemo, useState } from 'react';
import { PageHead } from '../components/ui.jsx';
import { parseMaterial, compareMaterials, standardize } from '../algo/material.js';
import { UnionFind, bfs } from '../algo/structures.js';

/** Lay out each connected component (via Union–Find) in its own grid cell, members on a ring */
function componentLayout(n, edges, w, h) {
  const uf = new UnionFind(n);
  edges.filter((e) => e.kind !== 'incompatible').forEach((e) => uf.union(e.s, e.t));
  const comps = uf.groups().sort((a, b) => b.length - a.length);
  const cols = Math.ceil(Math.sqrt((comps.length * w) / h));
  const rows = Math.ceil(comps.length / cols);
  const cw = w / cols, ch = h / rows;
  const pos = new Array(n);
  comps.forEach((g, k) => {
    const cx = (k % cols + 0.5) * cw, cy = (Math.floor(k / cols) + 0.5) * ch;
    const r = g.length === 1 ? 0 : Math.min(cw, ch) * (g.length > 4 ? 0.4 : 0.3);
    g.forEach((node, i) => {
      const a = (i / g.length) * Math.PI * 2 - Math.PI / 2;
      pos[node] = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    });
  });
  return pos;
}
import { ALL_CATALOGS } from '../data/catalogs.js';

const W = 900, H = 600;
const KIND = {
  identical: { c: 'var(--ok)', label: 'Identical (undirected)' },
  substitute: { c: 'var(--warn)', label: 'Substitute (A → can replace)' },
  incompatible: { c: 'var(--bad)', label: 'Incompatible look-alike' },
};
const ORG_COLOR = ['var(--ice)', '#8fb8a6', '#c9b8e6'];

export default function GraphView() {
  const [show, setShow] = useState({ identical: true, substitute: true, incompatible: true });
  const [sel, setSel] = useState(null);

  const data = useMemo(() => {
    const nodes = [];
    ALL_CATALOGS.forEach((c, ci) => c.items.forEach((t, k) => nodes.push({ id: nodes.length, label: `${c.prefix}-${k + 1}`, text: t, org: ci, p: parseMaterial(t) })));
    const edges = [];
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].org === nodes[j].org) continue;
        const r = compareMaterials(nodes[i].p, nodes[j].p);
        const ai = nodes[i].p.attrs, aj = nodes[j].p.attrs;
        if (r.verdict === 'IDENTICAL') edges.push({ s: i, t: j, kind: 'identical', score: r.score });
        else if (r.verdict === 'SUBSTITUTE') {
          // directed: from the substitute to the item it can replace
          const [from, to] = r.direction === 'BforA' ? [j, i] : [i, j];
          edges.push({ s: from, t: to, kind: 'substitute', score: r.score, reason: r.reason });
        } else if (r.verdict === 'DIFFERENT' && ai.type && ai.type === aj.type && ai.sizeMm && ai.sizeMm === aj.sizeMm)
          edges.push({ s: i, t: j, kind: 'incompatible', score: r.score, reason: r.reason });
      }
    // Union–Find over identical edges → clusters
    const uf = new UnionFind(nodes.length);
    edges.filter((e) => e.kind === 'identical').forEach((e) => uf.union(e.s, e.t));
    const groups = uf.groups().sort((a, b) => b.length - a.length);
    const clusterOf = new Map();
    groups.forEach((g, gi) => g.forEach((n) => clusterOf.set(n, gi)));
    const pos = componentLayout(nodes.length, edges, W, H);
    // substitute adjacency (directed): who can replace whom → for a given item, which items can stand in for it
    const canReplace = new Map();
    edges.filter((e) => e.kind !== 'incompatible').forEach((e) => {
      const add = (a, b) => { if (!canReplace.has(a)) canReplace.set(a, []); canReplace.get(a).push(b); };
      if (e.kind === 'identical') { add(e.s, e.t); add(e.t, e.s); } else add(e.t, e.s);
    });
    return { nodes, edges, groups, clusterOf, pos, canReplace };
  }, []);

  const { nodes, edges, groups, clusterOf, pos, canReplace } = data;
  const reach = useMemo(() => (sel === null ? null : bfs(canReplace, sel)), [sel]);
  const visible = edges.filter((e) => show[e.kind]);
  const selNode = sel !== null ? nodes[sel] : null;
  const clusters = groups.filter((g) => g.length > 1);

  return (
    <div className="wrap page">
      <PageHead eyebrow="Graph algorithms" title="The material relationship graph" tags={['Union–Find', 'BFS', 'Component layout', 'Directed + undirected edges']}>
        All 33 records from three plants. Green edges join identical items (Union–Find merges them into one master record),
        amber arrows point from a substitute to the item it can replace, red dashed edges flag dangerous look-alikes: same
        type and size but not interchangeable. Click a node to run a BFS for every valid replacement.
      </PageHead>

      <div className="row" style={{ marginBottom: 12 }}>
        {Object.entries(KIND).map(([k, m]) => (
          <button key={k} className={`chip ${show[k] ? 'active' : ''}`} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))} style={{ color: show[k] ? m.c : undefined }}>
            ━ {m.label} · {edges.filter((e) => e.kind === k).length}
          </button>
        ))}
        <span className="spacer" />
        {ALL_CATALOGS.map((c, i) => <span key={i} className="small" style={{ color: ORG_COLOR[i] }}>● {c.prefix}</span>)}
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2.2fr) minmax(0, 1fr)', alignItems: 'start' }}>
        <div className="card" style={{ padding: 8 }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', display: 'block' }} onClick={() => setSel(null)}>
            <defs>
              <marker id="arr" viewBox="0 0 10 10" refX="22" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--warn)" /></marker>
            </defs>
            {visible.map((e, k) => {
              const a = pos[e.s], b = pos[e.t];
              const dim = reach && !(reach.dist.has(e.s) && reach.dist.has(e.t)) && !(e.kind === 'incompatible' && (e.s === sel || e.t === sel));
              return (
                <line key={k} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={KIND[e.kind].c} strokeWidth={e.kind === 'identical' ? 2.2 : 1.5}
                  strokeDasharray={e.kind === 'incompatible' ? '5 5' : undefined} markerEnd={e.kind === 'substitute' ? 'url(#arr)' : undefined}
                  opacity={dim ? 0.08 : e.kind === 'incompatible' ? 0.55 : 0.85} style={{ transition: 'opacity .25s' }} />
              );
            })}
            {nodes.map((n, i) => {
              const p = pos[i];
              const inReach = reach && reach.dist.has(i);
              const dim = reach && !inReach;
              return (
                <g key={i} transform={`translate(${p.x},${p.y})`} style={{ cursor: 'pointer', transition: 'opacity .25s' }} opacity={dim ? 0.25 : 1}
                  onClick={(ev) => { ev.stopPropagation(); setSel(i === sel ? null : i); }}>
                  {i === sel && <circle r="22" fill="none" stroke="var(--text)" strokeOpacity=".5"><animate attributeName="r" values="16;24;16" dur="1.6s" repeatCount="indefinite" /></circle>}
                  <circle r="14" fill="var(--bg)" stroke={ORG_COLOR[n.org]} strokeWidth="2.2" />
                  <text y="4" textAnchor="middle" fontSize="9" fill="var(--text)" fontFamily="JetBrains Mono">{clusterOf.get(i) + 1}</text>
                  <text y="28" textAnchor="middle" fontSize="9.5" fill="var(--muted)" fontFamily="JetBrains Mono">{n.label}</text>
                  {inReach && i !== sel && <text y="-19" textAnchor="middle" fontSize="9" fill="var(--warn)" fontFamily="JetBrains Mono">d={reach.dist.get(i)}</text>}
                  <title>{n.text}</title>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="grid" style={{ gap: 16 }}>
          <div className="card">
            {selNode ? (
              <>
                <div className="label">SELECTED · {selNode.label}</div>
                <div className="mono" style={{ fontSize: 14 }}>{selNode.text}</div>
                <div className="mono small" style={{ color: 'var(--accent)', marginTop: 6 }}>{standardize(selNode.p).code}</div>
                <div className="label" style={{ marginTop: 16 }}>BFS · VALID REPLACEMENTS</div>
                {[...reach.dist.entries()].filter(([k]) => k !== sel).sort((a, b) => a[1] - b[1]).map(([k, d]) => (
                  <div key={k} className="row small" style={{ padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
                    <span className="pill">d={d}</span><span className="mono">{nodes[k].label}</span><span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{nodes[k].text}</span>
                  </div>
                ))}
                {reach.dist.size === 1 && <div className="small muted">No valid replacement in other catalogs.</div>}
                {edges.filter((e) => e.kind === 'incompatible' && (e.s === sel || e.t === sel)).length > 0 && (
                  <>
                    <div className="label" style={{ marginTop: 16, color: 'var(--bad)' }}>DO NOT SUBSTITUTE</div>
                    {edges.filter((e) => e.kind === 'incompatible' && (e.s === sel || e.t === sel)).map((e, k) => {
                      const o = e.s === sel ? e.t : e.s;
                      return <div key={k} className="small" style={{ padding: '4px 0' }}><span className="mono">{nodes[o].label}</span> <span className="muted">— {e.reason}</span></div>;
                    })}
                  </>
                )}
              </>
            ) : (
              <div className="small muted">Click any node to see its master cluster, its valid replacements via BFS (d = hops) and its incompatible look-alikes.</div>
            )}
          </div>
          <div className="card">
            <h3><span className="num">DSU</span> Master clusters · {clusters.length}</h3>
            <div className="small muted" style={{ marginTop: -6, marginBottom: 10 }}>{nodes.length} records → {groups.length} unique materials</div>
            {clusters.map((g) => (
              <div key={g[0]} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', cursor: 'pointer' }} onClick={() => setSel(g[0])}>
                <div className="mono small" style={{ color: 'var(--accent)' }}>#{clusterOf.get(g[0]) + 1} {standardize(nodes[g[0]].p).code}</div>
                <div className="small dim">{g.map((n) => nodes[n].label).join(' · ')}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
