import { useState } from 'react';
import { useStore, actions, useDuplicates, inr, inrShort, toCSV } from '../store.js';
import { useToast, Meter } from '../components/ui.jsx';
import { PLANTS } from '../data/inventory.js';

const plantName = (id) => PLANTS.find((p) => p.id === id)?.name || id;
const FILTERS = [['todo', 'To review'], ['merged', 'Merged'], ['split', 'Kept separate'], ['all', 'All']];

export default function Cleanup() {
  const { inventory, decisions, mode } = useStore();
  const a = useDuplicates();
  const [filter, setFilter] = useState('todo');
  const [open, setOpen] = useState(null);
  const [toast, showToast] = useToast();

  const st = (c) => decisions[c.key];
  const shown = a.clusters.filter((c) => filter === 'all' || (filter === 'todo' ? !st(c) : st(c) === filter));
  const reviewed = a.clusters.filter(st).length;
  const merged = a.clusters.filter((c) => st(c) === 'merged');
  const retired = merged.reduce((s, c) => s + c.members.length - 1, 0);
  const totalValue = a.clusters.reduce((s, c) => s + c.value, 0);
  const firstTodo = a.clusters.find((c) => !st(c));
  // groups the engine is sure about: every pair inside is identical with a high score
  const confidentTodo = a.clusters.filter((c) => !st(c) && c.confident);
  const unsureTodo = a.clusters.filter((c) => !st(c) && !c.confident);
  const [lastAuto, setLastAuto] = useState(null);

  const mergeConfident = async () => {
    const keys = confidentTodo.map((c) => c.key);
    const codes = confidentTodo.reduce((s, c) => s + c.members.length, 0);
    await actions.decideMany(keys, 'merged');
    setLastAuto(keys);
    setOpen(null);
    showToast(`Merged ${keys.length} groups · ${codes} codes → ${keys.length} standard codes`);
  };
  const undoAuto = async () => {
    await actions.decideMany(lastAuto, undefined);
    showToast(`Undid ${lastAuto.length} automatic merges`);
    setLastAuto(null);
  };

  const decide = (c, v) => {
    actions.decide(c.key, v);
    showToast(v === 'merged' ? `${c.members.length} codes → ${c.std.code}` : v === 'split' ? 'Kept as separate items' : 'Decision undone');
    const next = a.clusters.find((x) => x !== c && !decisions[x.key]);
    setOpen(next ? next.key : null);
  };

  const mapping = () => toCSV([
    ['old_item_code', 'plant', 'old_description', 'new_standard_code', 'new_standard_description', 'qty'],
    ...merged.flatMap((c) => c.members.map((m) => [m.id, m.plant, m.desc, c.std.code, c.std.description, m.qty])),
  ]);
  const copy = async () => { try { await navigator.clipboard.writeText(mapping()); showToast(`Copied ${retired + merged.length} rows`); } catch { showToast('Clipboard blocked by the browser'); } };
  const download = () => {
    try {
      const url = URL.createObjectURL(new Blob([mapping()], { type: 'text/csv' }));
      const l = document.createElement('a'); l.href = url; l.download = 'mattermap-code-mapping.csv'; l.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { copy(); }
  };

  return (
    <div className="wrap page">
      {toast}
      <div className="page-head">
        <div>
          <div className="eyebrow">Clean the master</div>
          <h2>{a.clusters.length} materials live under more than one code.</h2>
          <p>Ranked by the value of stock they hide, so you can work on the biggest groups first. Merge a group to give it one standard code, or keep its items separate if an engineer disagrees.</p>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 30 }}>
        <div className="card stat"><b>{inrShort(totalValue)}</b><span>stock under duplicate codes</span></div>
        <div className="card stat"><b>{a.uniques}<span className="dim" style={{ fontSize: '.5em' }}> / {inventory.length}</span></b><span>unique materials / records</span></div>
        <div className="card stat"><b>{retired}</b><span>codes retired so far</span></div>
        <div className="card stat">
          <b>{a.clusters.length ? Math.round((reviewed / a.clusters.length) * 100) : 0}%</b>
          <span>{reviewed} of {a.clusters.length} groups reviewed</span>
          <div style={{ marginTop: 8 }}><Meter value={a.clusters.length ? reviewed / a.clusters.length : 0} color="var(--ok)" /></div>
        </div>
      </div>

      {(confidentTodo.length > 0 || lastAuto) && (
        <div className="card auto-merge">
          <div>
            <div className="eyebrow">Automatic merge</div>
            {confidentTodo.length > 0 ? (
              <>
                <h3><b>{confidentTodo.length}</b> of {confidentTodo.length + unsureTodo.length} open groups are safe to merge without a person.</h3>
                <p className="small muted">In each one, every pair of items was compared again and judged identical with at least {Math.round(0.8 * 100)}% match. {unsureTodo.length ? `The other ${unsureTodo.length} stay here for review.` : 'Nothing else is left to review.'}</p>
              </>
            ) : (
              <>
                <h3>Merged {lastAuto.length} confident groups.</h3>
                <p className="small muted">{unsureTodo.length ? `${unsureTodo.length} groups still need a person.` : 'Nothing is left to review. Export the mapping to update your ERP.'}</p>
              </>
            )}
          </div>
          <div className="row" style={{ gap: 10 }}>
            {lastAuto && <button className="btn" onClick={undoAuto}>Undo automatic merge</button>}
            {confidentTodo.length > 0 && <button className="btn primary" onClick={mergeConfident}>Merge all {confidentTodo.length} confident groups</button>}
          </div>
        </div>
      )}

      <div className="row" style={{ marginBottom: 18 }}>
        <div className="seg">
          {FILTERS.map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        <span className="spacer" />
        {firstTodo && <button className="btn" onClick={() => { setFilter('todo'); setOpen(firstTodo.key); }}>Review next</button>}
        <button className="btn" disabled={!merged.length} onClick={copy}>Copy mapping</button>
        <button className="btn primary" disabled={!merged.length} onClick={download}>Export code mapping</button>
      </div>

      {shown.length === 0 && (
        <div className="empty">{filter === 'todo' ? (a.clusters.length ? 'Every group has been reviewed. Export the mapping to update your ERP.' : 'No duplicates found in this inventory.') : 'Nothing here yet.'}</div>
      )}

      <div className="grid" style={{ gap: 10 }}>
        {shown.map((c) => {
          const isOpen = open === c.key;
          const s = st(c);
          return (
            <div key={c.key} className={`cluster ${s ? 'done' : ''}`} style={isOpen ? { borderColor: 'var(--line2)', opacity: 1 } : undefined}>
              <div className="cluster-h" onClick={() => setOpen(isOpen ? null : c.key)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(isOpen ? null : c.key)}>
                <div>
                  <div className="row" style={{ gap: 12 }}>
                    <span className="code">{c.std.code}</span>
                    {s && <span className="pill" style={{ color: s === 'merged' ? 'var(--ok)' : 'var(--muted)' }}>{s === 'merged' ? 'merged' : 'kept separate'}</span>}
                    {!s && c.confident !== undefined && (
                      <span className="pill" style={{ color: c.confident ? 'var(--ok)' : 'var(--warn)' }}>{c.confident ? 'confident' : 'needs a look'}</span>
                    )}
                  </div>
                  <div className="small muted" style={{ marginTop: 4 }}>{c.std.description}</div>
                </div>
                <div className="row" style={{ gap: 26, justifyContent: 'flex-end' }}>
                  <div className="stat" style={{ alignItems: 'flex-end' }}><b style={{ fontSize: 22 }}>{c.members.length}</b><span>codes</span></div>
                  <div className="stat" style={{ alignItems: 'flex-end' }}><b style={{ fontSize: 22 }}>{c.plants.length}</b><span>plants</span></div>
                  <div className="stat" style={{ alignItems: 'flex-end', minWidth: 96 }}><b style={{ fontSize: 22 }}>{inrShort(c.value)}</b><span>in stock</span></div>
                </div>
              </div>
              {isOpen && (
                <div className="cluster-body">
                  <div className="scroll-x">
                    <table className="tbl">
                      <thead><tr><th>Item code</th><th>Plant</th><th>Description as recorded</th><th className="r">Qty</th><th className="r">Value</th></tr></thead>
                      <tbody>
                        {c.members.map((m) => (
                          <tr key={m.id}>
                            <td className="mono small">{m.id}</td>
                            <td className="small" style={{ whiteSpace: 'nowrap' }}>{plantName(m.plant)}</td>
                            <td className="mono small">{m.desc}</td>
                            <td className="r">{m.qty} {m.unit}</td>
                            <td className="r">{inr(m.qty * m.price)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {c.weakest && (
                    <p className="small" style={{ marginTop: 12, color: c.confident ? 'var(--muted)' : 'var(--warn)' }}>
                      {c.confident
                        ? `Every pair matches. Weakest pair: ${Math.round(c.minScore * 100)}%.`
                        : c.weakest.verdict !== 'IDENTICAL'
                          ? `${c.members[c.weakest.a].id} and ${c.members[c.weakest.b].id} were joined through another item, but compared directly the engine says "${c.weakest.verdict.toLowerCase()}". Check before merging.`
                          : `Weakest pair (${c.members[c.weakest.a].id} vs ${c.members[c.weakest.b].id}) matches only ${Math.round(c.minScore * 100)}%. Check before merging.`}
                    </p>
                  )}
                  <div className="row" style={{ marginTop: 16 }}>
                    {s ? (
                      <button className="btn" onClick={() => decide(c, undefined)}>Undo decision</button>
                    ) : (
                      <>
                        <button className="btn primary" onClick={() => decide(c, 'merged')}>Merge into {c.std.code}</button>
                        <button className="btn" onClick={() => decide(c, 'split')}>Not the same item</button>
                      </>
                    )}
                    <span className="spacer" />
                    <span className="small dim">{c.qty} units across {c.plants.map(plantName).join(', ')}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="small dim" style={{ marginTop: 30 }}>
        Found with merge-sort blocking + union–find: {a.comps.toLocaleString()} pair comparisons instead of {a.naive.toLocaleString()} for all pairs. {mode === 'server' ? 'Decisions are saved on the server and shared with everyone using it.' : 'Decisions are saved in this browser.'}
      </p>
    </div>
  );
}
