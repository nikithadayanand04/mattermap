import { useEffect, useState } from 'react';
import Landing from './pages/Landing.jsx';
import Check from './pages/Check.jsx';
import Cleanup from './pages/Cleanup.jsx';
import Inventory from './pages/Inventory.jsx';
import Engine from './pages/Engine.jsx';
import { useStore } from './store.js';

const ROUTES = {
  home: Landing,
  check: Check,
  cleanup: Cleanup,
  inventory: Inventory,
  engine: Engine,
};
const LINKS = [
  ['cleanup', 'Clean up'],
  ['inventory', 'Inventory'],
  ['engine', 'Engine'],
];

const routeOf = () => {
  const h = window.location.hash.slice(1);
  const base = h.split('-')[0];
  return ROUTES[base] ? { base, sub: h.includes('-') ? h.slice(base.length + 1) : null } : { base: 'home', sub: null };
};

export function go(hash) {
  window.location.hash = hash;
}

export default function App() {
  const [r, setR] = useState(routeOf);
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => { setR(routeOf()); setOpen(false); window.scrollTo({ top: 0 }); };
    const sc = () => setSolid(window.scrollY > 40);
    window.addEventListener('hashchange', on);
    window.addEventListener('scroll', sc, { passive: true });
    sc();
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('scroll', sc); };
  }, []);
  const { mode, error } = useStore();
  const Page = ROUTES[r.base];
  const isHome = r.base === 'home';

  return (
    <>
      <nav className={`nav ${solid || !isHome ? 'solid' : ''}`}>
        <div className="wrap nav-inner">
          <a className="brand" href="#home" aria-label="Mattermap home"><span className="mark"><i /><i /></span>Mattermap</a>
          <div className={`nav-links ${open ? 'open' : ''}`}>
            {LINKS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className={r.base === id ? 'on' : ''}>{label}</a>
            ))}
            <a href="#check" className={r.base === 'check' ? 'on' : ''} style={{ display: open ? undefined : 'none' }}>Check stock</a>
          </div>
          <a className="pill-cta" href="#check">Check stock <span className="arr">→</span></a>
          <button className="menu-btn" aria-label="Menu" onClick={() => setOpen((o) => !o)}>{open ? '✕' : '≡'}</button>
        </div>
      </nav>
      {error && <div className="toast" style={{ background: 'var(--bad)' }}>{error}</div>}
      <main key={r.base}>
        <Page sub={r.sub} />
      </main>
      <footer className="footer">
        <div className="wrap">
          <div className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
            <div style={{ maxWidth: 380 }}>
              <div className="brand" style={{ marginBottom: 10 }}><span className="mark"><i /><i /></span>Mattermap</div>
              Material intelligence for public-sector stores. Based on SIH26099 — standardisation of material codes across CPSEs.
              <div className="row small" style={{ marginTop: 14, gap: 8 }}><span className="dot" style={{ background: mode === 'server' ? 'var(--ok)' : 'var(--warn)' }} />{mode === 'server' ? 'Connected to the Mattermap server · C++ engine' : 'Offline mode · engine running in your browser'}</div>
            </div>
            <span className="spacer" />
            <div style={{ display: 'grid', gap: 6 }}>
              <a href="#check">Check stock</a><a href="#cleanup">Clean up</a><a href="#inventory">Inventory</a>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              <a href="#engine">Engine</a><a href="#engine-matching">Catalog matching</a><a href="#engine-complexity">Complexity</a>
            </div>
          </div>
          <div className="footer-mark">Mattermap</div>
        </div>
      </footer>
    </>
  );
}
