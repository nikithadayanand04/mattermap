import { useMemo } from 'react';
import HeroScene from '../components/HeroScene.jsx';
import { MediaSlot, Verdict } from '../components/ui.jsx';
import { useStore, useDuplicates, inrShort } from '../store.js';
import { compareMaterials } from '../algo/material.js';
import { PLANTS } from '../data/inventory.js';

const TOOLS = [
  ['check', 'Check before you buy', 'Type a requirement the way you would write it. In milliseconds Mattermap tells you whether it is already on a shelf, at your plant or a sister plant, or whether a higher-spec substitute will do.'],
  ['cleanup', 'Clean the master', 'Finds every material that lives under more than one code, ranks them by the money tied up, and lets an engineer merge or split each group in one click.'],
  ['inventory', 'Bring your own stores', 'Drop in a CSV export from your ERP. Columns are detected automatically. Run it on your own server so every plant shares one inventory, or use it entirely in the browser.'],
  ['engine', 'Open the engine', 'KMP, Rabin–Karp, dynamic programming, Hungarian matching, heaps and union–find, each one visualised step by step.'],
];

const RULES = [
  ['IDENTICAL', 'SS PIPE 304 2 INCH', 'PIPE, SS304, DIA 50 MM', 'Same item after units, abbreviations and spelling are normalised.'],
  ['SUBSTITUTE', 'GATE VALVE CS 2" 150#', 'VALVE GATE CS DN50 CLASS 300', 'Higher rating can replace lower — never the other way round.'],
  ['DIFFERENT', 'SS PIPE 316L 1-1/2" SCH 10', 'PIPE SS 304L DIA 40MM SCH10', 'Looks alike, but 304L cannot stand in for 316L.'],
  ['REVIEW', 'SS PIPE 2 INCH', 'Stainless Pipe 304, 50mm', 'Grade missing on one side, so it goes to a person instead of a guess.'],
];

export default function Landing() {
  const { inventory, mode } = useStore();
  const a = useDuplicates();
  const biggest = useMemo(() => [...a.clusters].sort((x, y) => y.members.length - x.members.length)[0], [a]);
  const dupValue = a.clusters.reduce((s, c) => s + c.value, 0);
  const dupCodes = a.clusters.reduce((s, c) => s + c.members.length - 1, 0);
  const rules = useMemo(() => RULES.map(([v, x, y, d]) => ({ v, x, y, d, r: compareMaterials(x, y) })), []);

  return (
    <>
      <section className="hero">
        <div className="hero-scene">
          <MediaSlot video="media/hero.mp4" image="media/hero.jpg" fallback={<HeroScene />} />
        </div>
        <div className="hero-title">
          <h1 className="display">Mattermap</h1>
          <span className="paren">(MATERIAL INTELLIGENCE)</span>
        </div>
        <div className="hero-actions">
          <a className="pill-cta light" href="#check">Check a requirement <span className="arr">→</span></a>
          <a className="pill-cta" href="#cleanup">Find duplicates <span className="arr">→</span></a>
        </div>
        <div className="hero-bar glass">
          <p>Find the part you already own. Mattermap reads every way your plants describe a material, spots the duplicates, and checks stock across sites before anyone raises a purchase.</p>
          <div className="meta">{mode === 'server' ? <>C++ matching engine<br />Self-hosted on your network</> : <>Runs in your browser<br />No data leaves your device</>}</div>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="eyebrow" style={{ marginBottom: 22 }}>The problem</div>
          <p className="statement">
            {biggest ? <>One material, <span style={{ whiteSpace: 'nowrap' }}>{biggest.std.code}</span>, sits in these stores under {biggest.members.length} different descriptions.</> : 'The same material sits in your stores under different descriptions.'}{' '}
            <span className="soft">Nobody can find it, so someone orders it again.</span>
          </p>
          {biggest && (
            <div className="variants">
              {biggest.members.map((m, i) => <span key={m.id} className="variant" style={{ animationDelay: `${i * 40}ms` }}>{m.desc}</span>)}
            </div>
          )}
          <div className="grid g4" style={{ marginTop: 70 }}>
            <div className="stat"><b>{inventory.length}</b><span>stock records across {new Set(inventory.map((i) => i.plant)).size} plants</span></div>
            <div className="stat"><b>{a.uniques}</b><span>actual unique materials</span></div>
            <div className="stat"><b>{dupCodes}</b><span>redundant codes to retire</span></div>
            <div className="stat"><b>{inrShort(dupValue)}</b><span>of stock held under duplicate codes</span></div>
          </div>
          <p className="small dim" style={{ marginTop: 18 }}>Figures are computed live from the {inventory.length === 0 ? 'empty' : 'loaded'} inventory — sample data for {PLANTS.map((p) => p.name).join(', ')} until you load your own.</p>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="eyebrow" style={{ marginBottom: 10 }}>What you can do</div>
          {TOOLS.map(([id, t, d]) => (
            <a key={id} className="tool-row" href={`#${id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
              <h3>{t}</h3>
              <p>{d}</p>
              <span className="go">→</span>
            </a>
          ))}
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="page-head" style={{ marginBottom: 40 }}>
            <div>
              <div className="eyebrow">How it decides</div>
              <h2>Not just similar text. Engineering rules.</h2>
              <p>Fuzzy matching alone would call 304L and 316L pipe “95% similar”. Mattermap extracts the attributes that matter and applies substitution rules that only work one way.</p>
            </div>
          </div>
          <div className="grid g4">
            {rules.map(({ v, x, y, d, r }) => (
              <div key={v} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Verdict v={r.verdict} />
                <div className="mono small" style={{ lineHeight: 1.7 }}>
                  <div>{x}</div>
                  <div className="dim">vs</div>
                  <div>{y}</div>
                </div>
                <p className="small muted" style={{ margin: 0, marginTop: 'auto' }}>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr)', gap: 40, alignItems: 'end' }}>
          <p className="statement" style={{ margin: 0 }}>Start with one requirement.<br /><span className="soft">See what is already on the shelf.</span></p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <a className="pill-cta light" href="#check">Check stock <span className="arr">→</span></a>
            <a className="pill-cta" href="#inventory">Load my CSV <span className="arr">→</span></a>
          </div>
        </div>
      </section>
    </>
  );
}
