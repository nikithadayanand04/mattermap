// Data structures: Max-heap (priority queue), Union–Find, merge sort, BFS, force layout

export class MaxHeap {
  constructor(key = (x) => x.priority) {
    this.a = [];
    this.key = key;
  }
  get size() { return this.a.length; }
  peek() { return this.a[0]; }
  push(x) {
    const trace = [];
    this.a.push(x);
    let i = this.a.length - 1;
    trace.push(i);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.key(this.a[p]) >= this.key(this.a[i])) break;
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
      i = p;
      trace.push(i);
    }
    return trace; // indices visited during sift-up
  }
  pop() {
    if (!this.a.length) return { item: undefined, trace: [] };
    const top = this.a[0];
    const last = this.a.pop();
    const trace = [];
    if (this.a.length) {
      this.a[0] = last;
      let i = 0;
      trace.push(0);
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < this.a.length && this.key(this.a[l]) > this.key(this.a[m])) m = l;
        if (r < this.a.length && this.key(this.a[r]) > this.key(this.a[m])) m = r;
        if (m === i) break;
        [this.a[m], this.a[i]] = [this.a[i], this.a[m]];
        i = m;
        trace.push(i);
      }
    }
    return { item: top, trace };
  }
}

export class UnionFind {
  constructor(n) {
    this.p = Array.from({ length: n }, (_, i) => i);
    this.r = new Array(n).fill(0);
  }
  find(x) {
    while (this.p[x] !== x) { this.p[x] = this.p[this.p[x]]; x = this.p[x]; }
    return x;
  }
  union(a, b) {
    a = this.find(a); b = this.find(b);
    if (a === b) return false;
    if (this.r[a] < this.r[b]) [a, b] = [b, a];
    this.p[b] = a;
    if (this.r[a] === this.r[b]) this.r[a]++;
    return true;
  }
  groups() {
    const g = new Map();
    this.p.forEach((_, i) => {
      const r = this.find(i);
      if (!g.has(r)) g.set(r, []);
      g.get(r).push(i);
    });
    return [...g.values()];
  }
}

/** Merge sort with comparison counter. O(n log n) */
export function mergeSort(arr, cmp, counter = { c: 0 }) {
  if (arr.length <= 1) return arr.slice();
  const mid = arr.length >> 1;
  const L = mergeSort(arr.slice(0, mid), cmp, counter);
  const R = mergeSort(arr.slice(mid), cmp, counter);
  const out = [];
  let i = 0, j = 0;
  while (i < L.length && j < R.length) {
    counter.c++;
    out.push(cmp(L[i], R[j]) <= 0 ? L[i++] : R[j++]);
  }
  while (i < L.length) out.push(L[i++]);
  while (j < R.length) out.push(R[j++]);
  return out;
}

/** BFS over directed adjacency list; returns distance + parent maps */
export function bfs(adj, start) {
  const dist = new Map([[start, 0]]);
  const parent = new Map();
  const q = [start];
  while (q.length) {
    const u = q.shift();
    for (const v of adj.get(u) || []) {
      if (!dist.has(v)) { dist.set(v, dist.get(u) + 1); parent.set(v, u); q.push(v); }
    }
  }
  return { dist, parent };
}

/** Simple force-directed layout (Fruchterman–Reingold style), deterministic seed */
export function forceLayout(nodes, edges, w, h, iters = 300) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pos = nodes.map(() => ({ x: w * (0.2 + 0.6 * rnd()), y: h * (0.2 + 0.6 * rnd()) }));
  const k = Math.sqrt((w * h) / Math.max(nodes.length, 1)) * 0.75;
  for (let it = 0; it < iters; it++) {
    const t = (1 - it / iters) * 20;
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < pos.length; i++)
      for (let j = i + 1; j < pos.length; j++) {
        const dx = pos[i].x - pos[j].x, dy = pos[i].y - pos[j].y;
        const d = Math.max(Math.hypot(dx, dy), 0.01);
        const f = (k * k) / d;
        disp[i].x += (dx / d) * f; disp[i].y += (dy / d) * f;
        disp[j].x -= (dx / d) * f; disp[j].y -= (dy / d) * f;
      }
    for (const e of edges) {
      const a = pos[e.s], b = pos[e.t];
      const dx = a.x - b.x, dy = a.y - b.y;
      const d = Math.max(Math.hypot(dx, dy), 0.01);
      const f = ((d * d) / k) * (e.kind === 'incompatible' ? 0.15 : 1);
      disp[e.s].x -= (dx / d) * f; disp[e.s].y -= (dy / d) * f;
      disp[e.t].x += (dx / d) * f; disp[e.t].y += (dy / d) * f;
    }
    pos.forEach((p, i) => {
      // gravity to centre
      disp[i].x += (w / 2 - p.x) * 0.02 * k * 0.1;
      disp[i].y += (h / 2 - p.y) * 0.02 * k * 0.1;
      const d = Math.max(Math.hypot(disp[i].x, disp[i].y), 0.01);
      p.x = Math.min(w - 30, Math.max(30, p.x + (disp[i].x / d) * Math.min(d, t)));
      p.y = Math.min(h - 30, Math.max(30, p.y + (disp[i].y / d) * Math.min(d, t)));
    });
  }
  return pos;
}
