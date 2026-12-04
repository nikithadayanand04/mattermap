import { useMemo, useState } from 'react';
import { useStore, actions, importText, parsed, inr, inrShort } from '../store.js';
import { standardize } from '../algo/material.js';
import { kmpSearch } from '../algo/strings.js';
import { useToast, highlight } from '../components/ui.jsx';
import { PLANTS } from '../data/inventory.js';

const plantName = (id) => PLANTS.find((p) => p.id === id)?.name || id;
const TEMPLATE = 'item_code,description,plant,qty,uom,unit_price\nMAIN-0001,"SS PIPE 304 2"" SCH 40",MAIN,24,M,2240\nMAIN-0002,GATE VALVE CS 2 INCH 150#,MAIN,3,EA,9440';

export default function Inventory() {
  const { inventory, source, mode } = useStore();
  const [q, setQ] = useState('');
  const [plant, setPlant] = useState('all');
  const [limit, setLimit] = useState(40);
  const [paste, setPaste] = useState('');
  const [over, setOver] = useState(false);
  const [last, setLast] = useState(null);
  const [toast, showToast] = useToast();

  const plants = [...new Set(inventory.map((i) => i.plant))];
  const Q = q.trim().toUpperCase();
  const rows = useMemo(() => inventory
    .filter((i) => plant === 'all' || i.plant === plant)
    .map((i) => ({ i, m: Q ? kmpSearch(i.desc.toUpperCase(), Q).matches : [], s: standardize(parsed(i.desc)) }))
    .filter((r) => !Q || r.m.length || kmpSearch(r.s.code, Q).matches.length || r.i.id.toUpperCase().includes(Q)), [inventory, plant, Q]);
  const value = rows.reduce((s, r) => s + r.i.qty * r.i.price, 0);

  const load = async (text, label) => {
    const { items, mapping } = importText(text);
    if (!items.length) { showToast('No rows with a description found'); return; }
    try {
      await actions.setInventory(items, label);
      setLast(mapping);
      setPlant('all');
      showToast(`Loaded ${items.length} records`);
    } catch (e) { showToast(`Could not load: ${e.message}`); }
  };
  const onFile = (f) => f && f.text().then((t) => load(t, f.name));

  return (
    <div className="wrap page">
      {toast}
      <div className="page-head">
        <div>
          <div className="eyebrow">Inventory</div>
          <h2>Your stores, in one place.</h2>
          <p>{source === 'sample' ? 'You are looking at sample data from three fictional plants. Load a CSV export from your ERP to use your own.' : `Loaded from ${source}. ${mode === 'server' ? 'Stored on the Mattermap server.' : 'Everything stays in this browser.'}`}</p>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr)', marginBottom: 34 }}>
        <label
          className={`dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files?.[0]); }}
        >
          <input type="file" accept=".csv,.tsv,.txt" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          <div style={{ fontFamily: 'var(--display)', fontSize: 26, letterSpacing: '-0.03em', color: 'var(--ice)' }}>Drop a CSV here, or click to choose</div>
          <p className="small muted" style={{ margin: '8px auto 0', maxWidth: 440 }}>
            Any export with a description column works. Item code, plant, quantity, unit and price columns are detected by name if present.
          </p>
          {last && (
            <p className="small" style={{ marginTop: 14, color: 'var(--ok)' }}>
              Detected: {Object.entries(last.columns).map(([k, v]) => `${k} ← “${v}”`).join(' · ')}
            </p>
          )}
        </label>
        <div className="card">
          <label className="label" htmlFor="paste">Or paste rows (CSV, or one description per line)</label>
          <textarea id="paste" className="input" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={TEMPLATE} />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn primary" disabled={!paste.trim()} onClick={() => load(paste, 'pasted data')}>Load</button>
            <button className="btn" onClick={() => setPaste(TEMPLATE)}>Show template</button>
            <span className="spacer" />
            <button className="btn ghost" onClick={async () => { await actions.resetSample(); setLast(null); showToast('Sample data restored'); }}>Use sample data</button>
          </div>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 14 }}>
        <input className="input" style={{ flex: '1 1 260px', borderRadius: 99 }} value={q} onChange={(e) => { setQ(e.target.value); setLimit(40); }} placeholder="Search descriptions, codes or standard codes" aria-label="Search inventory" />
        <div className="seg" style={{ overflowX: 'auto', maxWidth: '100%' }}>
          <button className={plant === 'all' ? 'on' : ''} onClick={() => setPlant('all')}>All plants</button>
          {plants.map((p) => <button key={p} className={plant === p ? 'on' : ''} onClick={() => setPlant(p)}>{plantName(p)}</button>)}
        </div>
      </div>
      <div className="small muted" style={{ marginBottom: 10 }}>{rows.length} records · {inrShort(value)} stock value</div>

      <div className="card" style={{ padding: 6 }}>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Item code</th><th>Description as recorded</th><th>Standard code</th><th>Plant</th><th className="r">Qty</th><th className="r">Unit price</th><th /></tr></thead>
            <tbody>
              {rows.slice(0, limit).map(({ i, m, s }) => (
                <tr key={i.id}>
                  <td className="mono small" style={{ whiteSpace: 'nowrap' }}>{i.id}</td>
                  <td className="mono small">{highlight(i.desc, m, Q.length)}</td>
                  <td className="mono small" style={{ color: 'var(--ice)', whiteSpace: 'nowrap' }}>{s.code}</td>
                  <td className="small" style={{ whiteSpace: 'nowrap' }}>{plantName(i.plant)}</td>
                  <td className="r" style={{ color: i.qty ? undefined : 'var(--dim)' }}>{i.qty} {i.unit}</td>
                  <td className="r">{i.price ? inr(i.price) : '—'}</td>
                  <td><button className="btn sm ghost" aria-label={`Remove ${i.id}`} onClick={() => actions.removeItem(i.id)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <div className="empty" style={{ margin: 12 }}>No records match “{q}”.</div>}
      </div>
      {rows.length > limit && <div style={{ textAlign: 'center', marginTop: 16 }}><button className="btn" onClick={() => setLimit(limit + 80)}>Show more ({rows.length - limit} left)</button></div>}
    </div>
  );
}
