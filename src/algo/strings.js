// String algorithms: KMP, naive search, Rabin–Karp shingling, edit distance (DP)

/** KMP failure (prefix) function. O(m) */
export function prefixFunction(p) {
  const pi = new Array(p.length).fill(0);
  let k = 0;
  for (let i = 1; i < p.length; i++) {
    while (k > 0 && p[i] !== p[k]) k = pi[k - 1];
    if (p[i] === p[k]) k++;
    pi[i] = k;
  }
  return pi;
}

/** KMP search. Returns match start indices and number of char comparisons. O(n + m) */
export function kmpSearch(text, pattern) {
  if (!pattern) return { matches: [], comparisons: 0, pi: [] };
  const pi = prefixFunction(pattern);
  const matches = [];
  let comparisons = 0;
  let k = 0;
  for (let i = 0; i < text.length; i++) {
    while (k > 0) {
      comparisons++;
      if (text[i] === pattern[k]) break;
      k = pi[k - 1];
    }
    if (k === 0) comparisons++;
    if (text[i] === pattern[k]) k++;
    if (k === pattern.length) {
      matches.push(i - pattern.length + 1);
      k = pi[k - 1];
    }
  }
  return { matches, comparisons, pi };
}

/** Naive search for comparison. O(n·m) worst case */
export function naiveSearch(text, pattern) {
  const matches = [];
  let comparisons = 0;
  for (let i = 0; i + pattern.length <= text.length; i++) {
    let j = 0;
    while (j < pattern.length) {
      comparisons++;
      if (text[i + j] !== pattern[j]) break;
      j++;
    }
    if (j === pattern.length) matches.push(i);
  }
  return { matches, comparisons };
}

const BASE = 257;
const MOD = 1000000007;

/** Rabin–Karp rolling hash over all k-grams of s. O(n) */
export function rollingHashes(s, k = 3) {
  const out = [];
  if (s.length < k) return s.length ? [{ gram: s, hash: hashStr(s) }] : out;
  let h = 0;
  let pow = 1;
  for (let i = 0; i < k; i++) {
    h = (h * BASE + s.charCodeAt(i)) % MOD;
    if (i < k - 1) pow = (pow * BASE) % MOD;
  }
  out.push({ gram: s.slice(0, k), hash: h });
  for (let i = k; i < s.length; i++) {
    h = (h - ((s.charCodeAt(i - k) * pow) % MOD) + MOD) % MOD;
    h = (h * BASE + s.charCodeAt(i)) % MOD;
    out.push({ gram: s.slice(i - k + 1, i + 1), hash: h });
  }
  return out;
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * BASE + s.charCodeAt(i)) % MOD;
  return h;
}

/** Jaccard similarity of Rabin–Karp shingle hash sets */
export function shingleSimilarity(a, b, k = 3) {
  const ha = rollingHashes(a, k);
  const hb = rollingHashes(b, k);
  const sa = new Set(ha.map((x) => x.hash));
  const sb = new Set(hb.map((x) => x.hash));
  let inter = 0;
  for (const h of sa) if (sb.has(h)) inter++;
  const union = sa.size + sb.size - inter;
  return { score: union ? inter / union : 0, shared: inter, union, ha, hb, sb, sa };
}

/** Character-level Levenshtein distance (DP, O(n·m)) with optional early cutoff */
export function levenshtein(a, b) {
  const n = a.length, m = b.length;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    for (let j = 1; j <= m; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[m];
}

/**
 * Token-level sequence alignment (edit distance DP) with full table + traceback.
 * Substitution cost is 0 for equal tokens, 0.5 for near-equal (edit distance 1), 1 otherwise.
 */
export function alignTokens(A, B) {
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  const subCost = (x, y) => (x === y ? 0 : x.length > 3 && levenshtein(x, y) <= 1 ? 0.5 : 1);
  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + subCost(A[i - 1], B[j - 1]));
  // traceback
  const path = [];
  const ops = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    path.push([i, j]);
    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + subCost(A[i - 1], B[j - 1])) {
      const c = subCost(A[i - 1], B[j - 1]);
      ops.push({ op: c === 0 ? 'match' : 'sub', a: A[i - 1], b: B[j - 1] });
      i--; j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      ops.push({ op: 'del', a: A[i - 1], b: null });
      i--;
    } else {
      ops.push({ op: 'ins', a: null, b: B[j - 1] });
      j--;
    }
  }
  path.push([0, 0]);
  const dist = dp[n][m];
  return { dp, path, ops: ops.reverse(), dist, similarity: Math.max(n, m) ? 1 - dist / Math.max(n, m) : 1 };
}
