import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { useStore, actions, useCheck, inr, inrShort } from '../store.js';
import { MATERIAL_NAME } from '../algo/material.js';
import { useToast } from '../components/ui.jsx';
import { PLANTS } from '../data/inventory.js';

const EXAMPLES = ['2 inch SS 304 pipe sch 40', 'gate valve carbon steel 50mm', 'flange ss 316 3 inch', 'bearing 6205', 'hex bolt M16x80 8.8', 'stainles steal pipe 316 2"'];

const ATTRS = [
  ['type', 'Item', (v) => v],
  ['subtype', 'Kind', (v) => v],
  ['material', 'Material', (v) => MATERIAL_NAME[v] || v],
  ['grade', 'Grade', (v) => v],
  ['sizeMm', 'Size', (v, a) => `DN${v}${a.sizeInch ? ` · ${a.sizeInch}"` : ''}`],
  ['size2Mm', 'Reduced size', (v) => `DN${v}`],
  ['thk', 'Thickness', (v) => `${v} mm`],
  ['schedule', 'Schedule', (v) => `SCH ${v}`],
  ['rating', 'Class', (v) => v],
  ['thread', 'Thread', (v, a) => `${v}${a.length ? ` × ${a.length}` : ''}`],
  ['partNo', 'Part no.', (v) => v],
  ['angle', 'Angle', (v) => `${v}°`],
];
const NEEDS = { PIPE: ['material', 'grade', 'sizeMm', 'schedule'], VALVE: ['subtype', 'material', 'sizeMm', 'rating'], FLANGE: ['subtype', 'material', 'grade', 'sizeMm'], ELBOW: ['material', 'grade', 'sizeMm', 'angle'], GASKET: ['subtype', 'material', 'sizeMm'], BEARING: ['partNo'], BOLT: ['thread', 'grade'], NUT: ['thread', 'material'], WASHER: ['subtype', 'thread', 'material'], SCREW: ['subtype', 'thread', 'grade'], TEE: ['material', 'sizeMm', 'schedule'], REDUCER: ['subtype', 'material', 'sizeMm', 'size2Mm'], PLATE: ['material', 'grade', 'thk'] };

const plantName = (id) => PLANTS.find((p) => p.id === id)?.name || id;

function Hit({ row, home, note }) {
  const { item } = row;
  const here = item.plant === home;
  return (
    <div className="hit">
      <div>
        <div className="d">{item.desc}</div>
        <div className="m">
          <span className="mono">{item.id}</span> · {here ? <b style={{ color: 'var(--ok)', fontWeight: 500 }}>your plant</b> : plantName(item.plant)} · {inr(item.price)}/{item.unit}
        </div>
        {note && <div className="m" style={{ color: note.c }}>{note.t}</div>}
      </div>
      <div className="q">
        <b style={{ color: item.qty ? 'var(--text)' : 'var(--dim)' }}>{item.qty}</b>
        <div className="small dim">{item.unit} in stock</div>
      </div>
    </div>
  );
}

function Group({ color, title, sub, rows, home, noteFor, limit = 4 }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, limit);
  return (
    <section>
      <div className="group-h"><span className="dot" style={{ background: color }} /><h4>{title}</h4><span className="small dim">{sub}</span></div>
      <div className="grid" style={{ gap: 8 }}>
        {shown.map((r) => <Hit key={r.item.id} row={r} home={home} note={noteFor?.(r)} />)}
      </div>
      {rows.length > limit && <button className="btn sm ghost" style={{ marginTop: 10 }} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </section>
  );
}

export default function Check() {
  const { inventory, history, mode } = useStore();
  const [q, setQ] = useState('');
  const [need, setNeed] = useState(1);
  const [home, setHome] = useState(() => { try { return localStorage.getItem('mm.home') || 'ALP'; } catch { return 'ALP'; } });
  const dq = useDeferredValue(q);
  const inputRef = useRef(null);
  const [toast, showToast] = useToast();
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { try { localStorage.setItem('mm.home', home); } catch { /* ignore */ } }, [home]);

  const res = useCheck(dq, inventory);
  const a = res?.q.attrs || {};

  // ---- decision ----
  let decision = null;
  if (res && a.type) {
    const sum = (rows) => rows.reduce((s, r) => s + r.item.qty, 0);
    const inStock = (rows) => rows.filter((r) => r.item.qty > 0);
    const exact = inStock(res.exact), subs = inStock(res.subs);
    const exactHere = exact.filter((r) => r.item.plant === home), exactAway = exact.filter((r) => r.item.plant !== home);
    const price = (exact[0] || subs[0])?.item.price || 0;
    const covered = (rows) => Math.min(need, sum(rows));
    if (sum(exactHere) >= need) decision = { bg: 'var(--ok)', h: 'Already on your shelf.', p: `${sum(exactHere)} ${exactHere[0].item.unit} at your plant under ${exactHere.length} code${exactHere.length > 1 ? 's' : ''}. Issue from stores — no purchase needed.`, n: covered(exactHere) * price };
    else if (sum(exact) >= need) decision = { bg: 'var(--ok)', h: 'In stock at a sister plant.', p: `${sum(exactAway)} ${exactAway[0].item.unit} at ${[...new Set(exactAway.map((r) => plantName(r.item.plant)))].join(', ')}${exactHere.length ? `, plus ${sum(exactHere)} at yours` : ''}. Raise an inter-plant transfer instead of a purchase order.`, n: covered(exact) * price };
    else if (sum(exact) + sum(subs) >= need && subs.length) decision = { bg: 'var(--warn)', h: 'A higher-spec substitute is available.', p: `${sum(exact) ? `${sum(exact)} exact + ` : ''}${sum(subs)} upgraded items in stock. Check with the engineer, then use them instead of buying.`, n: covered([...exact, ...subs]) * price };
    else if (sum(exact) + sum(subs) > 0) decision = { bg: 'var(--info)', h: 'Partly covered.', p: `Only ${sum(exact) + sum(subs)} usable units in stock against ${need} needed. Use them first and buy the remaining ${need - sum(exact) - sum(subs)}.`, n: (sum(exact) + sum(subs)) * price };
    else decision = { bg: '#e7ecea', h: 'Nothing usable in stock.', p: `Safe to raise a purchase. Use the standard code below so the next person finds this item.`, n: null };
  }

  // log a finished query to history
  useEffect(() => {
    if (!res || !a.type) return;
    const t = setTimeout(() => actions.logCheck({ q: dq.trim(), code: res.std.code, found: res.exact.reduce((s, r) => s + r.item.qty, 0) }), 1400);
    return () => clearTimeout(t);
  }, [res]);

  const missing = a.type ? (NEEDS[a.type] || []).filter((k) => a[k] === undefined) : [];
  const register = () => {
    const id = `${home}-${String(Date.now()).slice(-6)}`;
    actions.addItem({ id, desc: res.std.description, plant: home, qty: 0, unit: a.type === 'PIPE' ? 'M' : 'EA', price: 0 });
    showToast(`Registered ${res.std.code} as ${id}`);
  };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); showToast('Copied'); } catch { showToast('Copy blocked — select the code manually'); } };

  return (
    <div className="wrap page">
      {toast}
      <div className="page-head" style={{ marginBottom: 26 }}>
        <div>
          <div className="eyebrow">Check before you buy</div>
          <h2>What do you need?</h2>
        </div>
        <div className="row">
          <label className="small muted" htmlFor="home">Requesting plant</label>
          <select id="home" className="input" style={{ width: 'auto', borderRadius: 99, padding: '9px 16px' }} value={home} onChange={(e) => setHome(e.target.value)}>
            {[...new Set([...PLANTS.map((p) => p.id), ...inventory.map((i) => i.plant)])].map((id) => <option key={id} value={id}>{plantName(id)}</option>)}
          </select>
        </div>
      </div>

      <div className="search-xl">
        <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 2 inch SS 304 pipe sch 40" aria-label="Material requirement" spellCheck={false} />
        <div className="qty">
          <label htmlFor="need">Qty</label>
          <input id="need" type="number" min="1" value={need} onChange={(e) => setNeed(Math.max(1, +e.target.value || 1))} />
        </div>
      </div>

      <div className="understood">
        {!res && EXAMPLES.map((e) => <button key={e} className="chip" onClick={() => setQ(e)}>{e}</button>)}
        {res && <span className="small dim" style={{ marginRight: 4 }}>Understood as</span>}
        {res && ATTRS.filter(([k]) => a[k] !== undefined).map(([k, l, f]) => (
          <span key={k} className="attr"><small>{l}</small>{f(a[k], a)}</span>
        ))}
        {res && missing.map((k) => <span key={k} className="attr missing">+ {ATTRS.find((x) => x[0] === k)[1].toLowerCase()}?</span>)}
        {res && res.q.corrections.map((c) => <span key={c.from} className="small" style={{ color: 'var(--warn)' }}>read “{c.from.toLowerCase()}” as “{c.to.toLowerCase()}”</span>)}
      </div>

      {res && !a.type && (
        <div className="empty" style={{ marginTop: 28 }}>Add the item type — pipe, valve, flange, elbow, gasket, bearing or bolt.</div>
      )}

      {decision && (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)', marginTop: 28, alignItems: 'start' }}>
          <div>
            <div className="decision" style={{ background: decision.bg }}>
              <div>
                <h2>{decision.h}</h2>
                <p>{decision.p}</p>
              </div>
              <div>
                {decision.n !== null ? (<><div className="big">{inrShort(decision.n)}</div><div className="bigl">purchase avoided for {need} unit{need > 1 ? 's' : ''}</div></>) : (
                  <button className="pill-cta light" style={{ background: '#121816', color: 'var(--ice)' }} onClick={register}>Register new item <span className="arr" style={{ background: 'var(--ice)', color: '#121816' }}>+</span></button>
                )}
              </div>
            </div>

            <Group color="var(--ok)" title="Exact matches" sub="same item, different description" rows={res.exact} home={home} />
            <Group color="var(--warn)" title="Usable substitutes" sub="stock is equal or higher spec" rows={res.subs} home={home}
              noteFor={(r) => ({ c: 'var(--warn)', t: r.r.reason.replace('B can substitute for A', 'Can replace your requirement') })} />
            <Group color="var(--info)" title="Worth a closer look" sub="details missing on one side" rows={res.review} home={home}
              noteFor={(r) => ({ c: 'var(--info)', t: r.r.reason })} />
            <Group color="var(--bad)" title="Do not substitute" sub="looks alike, technically different" rows={[...res.lower, ...res.lookalike]} home={home}
              noteFor={(r) => ({ c: 'var(--bad)', t: r.r.verdict === 'SUBSTITUTE' ? 'Lower spec than your requirement — cannot replace it.' : r.r.reason })} />
          </div>

          <aside className="grid" style={{ gap: 16, position: 'sticky', top: 100 }}>
            <div className="std-card">
              <div className="label">Standard code for your requisition</div>
              <div className="code">{res.std.code}</div>
              <div className="small" style={{ marginTop: 6 }}>{res.std.description}</div>
              <button className="btn sm" style={{ marginTop: 14, background: '#121816', color: 'var(--ice)', borderColor: '#121816' }} onClick={() => copy(`${res.std.code}\t${res.std.description}`)}>Copy code + description</button>
            </div>
            <div className="card small muted">
              Compared against <b style={{ color: 'var(--text)' }}>{res.compared}</b> of {inventory.length} records in <b style={{ color: 'var(--text)' }}>{res.ms.toFixed(1)} ms</b>. Records of other item types were skipped by blocking on type first. Engine: <b style={{ color: 'var(--text)' }}>{res.engine === 'c++' ? 'C++ core on the server' : 'in your browser'}</b>.
              <div style={{ marginTop: 8 }}><a href="#engine-compare">See how two records are compared →</a></div>
            </div>
          </aside>
        </div>
      )}

      {!res && history.length > 0 && (
        <section style={{ marginTop: 50 }}>
          <div className="group-h"><h4>Recent checks</h4><span className="spacer" /><button className="btn sm ghost" onClick={actions.clearHistory}>Clear</button></div>
          <div className="grid g3" style={{ gap: 8 }}>
            {history.map((h) => (
              <button key={h.q} className="hit" style={{ textAlign: 'left', color: 'inherit', cursor: 'pointer' }} onClick={() => setQ(h.q)}>
                <div><div className="d">{h.q}</div><div className="m mono">{h.code}</div></div>
                <div className="q"><b>{h.found}</b><div className="small dim">in stock</div></div>
              </button>
            ))}
          </div>
        </section>
      )}
      {!res && (
        <p className="small dim" style={{ marginTop: 40, maxWidth: 640 }}>
          Write it however you normally would: abbreviations (SS, CS, FLG, BRG), inches or millimetres, typos. Results update as you type, against {inventory.length} records {mode === 'server' ? 'on the Mattermap server' : 'in this browser'}.
        </p>
      )}
    </div>
  );
}
