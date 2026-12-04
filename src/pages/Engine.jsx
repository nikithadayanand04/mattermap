import Playground from './Playground.jsx';
import CatalogMatch from './CatalogMatch.jsx';
import GraphView from './GraphView.jsx';
import ReviewQueue from './ReviewQueue.jsx';
import ComplexityLab from './ComplexityLab.jsx';

const SUBS = [
  ['compare', 'Compare two records', Playground, 'Normalisation, Levenshtein & alignment DP, Rabin–Karp, KMP'],
  ['matching', 'Catalog matching', CatalogMatch, 'Hungarian algorithm vs greedy'],
  ['graph', 'Material graph', GraphView, 'Union–find clusters, BFS replacement chains'],
  ['queue', 'Review queue', ReviewQueue, 'Binary max-heap, greedy priorities'],
  ['complexity', 'Complexity', ComplexityLab, 'O(n²) vs blocking vs hashing, measured live'],
];

export default function Engine({ sub }) {
  const cur = SUBS.find((s) => s[0] === sub) || SUBS[0];
  const Page = cur[2];
  return (
    <div className="engine">
      <div className="wrap" style={{ paddingTop: 120 }}>
        <div className="eyebrow">The engine</div>
        <p className="statement" style={{ fontSize: 'clamp(28px, 3.6vw, 48px)', margin: '12px 0 30px', maxWidth: 980 }}>
          Every decision in Mattermap comes from an algorithm you can open up and watch. <span className="soft">Built for the Advanced Algorithms EL.</span>
        </p>
        <div className="subnav">
          {SUBS.map(([id, label, , hint]) => (
            <a key={id} href={`#engine-${id}`} className={`chip ${cur[0] === id ? 'active' : ''}`} title={hint} style={{ textDecoration: 'none' }}>{label}</a>
          ))}
        </div>
      </div>
      <Page key={cur[0]} />
    </div>
  );
}
