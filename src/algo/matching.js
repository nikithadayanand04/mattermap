// Bipartite matching: Hungarian algorithm (optimal) vs greedy

/**
 * Hungarian algorithm (Kuhn–Munkres, O(n^3)) for MAXIMUM weight assignment.
 * weights: n x m matrix (values in [0,1]). Pads to square internally.
 * Returns pairs [i, j] for real rows/cols only.
 */
export function hungarianMax(weights) {
  const n0 = weights.length;
  const m0 = n0 ? weights[0].length : 0;
  const N = Math.max(n0, m0);
  if (!N) return { pairs: [], total: 0 };
  let maxW = 0;
  for (const row of weights) for (const w of row) maxW = Math.max(maxW, w);
  // cost = maxW - weight (minimisation), padded cells cost maxW (weight 0)
  const cost = Array.from({ length: N + 1 }, () => new Array(N + 1).fill(0));
  for (let i = 1; i <= N; i++)
    for (let j = 1; j <= N; j++) cost[i][j] = i <= n0 && j <= m0 ? maxW - weights[i - 1][j - 1] : maxW;

  const INF = 1e18;
  const u = new Array(N + 1).fill(0), v = new Array(N + 1).fill(0);
  const p = new Array(N + 1).fill(0), way = new Array(N + 1).fill(0);
  for (let i = 1; i <= N; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(N + 1).fill(INF);
    const used = new Array(N + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF, j1 = 0;
      for (let j = 1; j <= N; j++) {
        if (used[j]) continue;
        const cur = cost[i0][j] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= N; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const pairs = [];
  let total = 0;
  for (let j = 1; j <= N; j++) {
    const i = p[j];
    if (i >= 1 && i <= n0 && j <= m0) {
      pairs.push([i - 1, j - 1]);
      total += weights[i - 1][j - 1];
    }
  }
  return { pairs, total };
}

/** Greedy matching: sort all edges by weight desc, take if both endpoints free. O(E log E) */
export function greedyMatch(weights) {
  const edges = [];
  weights.forEach((row, i) => row.forEach((w, j) => edges.push([w, i, j])));
  edges.sort((a, b) => b[0] - a[0]);
  const usedA = new Set(), usedB = new Set();
  const pairs = [];
  let total = 0;
  for (const [w, i, j] of edges) {
    if (usedA.has(i) || usedB.has(j)) continue;
    usedA.add(i); usedB.add(j);
    pairs.push([i, j]);
    total += w;
  }
  return { pairs, total };
}
