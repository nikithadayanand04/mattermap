// Matching and data-structure algorithms: Hungarian, greedy, union–find, max-heap, merge sort,
// sorted-blocking duplicate detection and the requirement check.
#include <algorithm>
#include <limits>
#include <map>
#include <tuple>

#include "mattermap.hpp"

namespace mm {

// Kuhn–Munkres with dual potentials, O(n^3). Maximises total weight by minimising (max − w).
Assignment hungarian_max(const std::vector<std::vector<double>>& w) {
  Assignment res;
  const int n0 = (int)w.size(), m0 = n0 ? (int)w[0].size() : 0;
  const int N = std::max(n0, m0);
  if (!N) return res;
  double max_w = 0;
  for (auto& row : w) for (double x : row) max_w = std::max(max_w, x);
  std::vector<std::vector<double>> cost(N + 1, std::vector<double>(N + 1, 0));
  for (int i = 1; i <= N; ++i)
    for (int j = 1; j <= N; ++j) cost[i][j] = (i <= n0 && j <= m0) ? max_w - w[i - 1][j - 1] : max_w;
  const double INF = 1e18;
  std::vector<double> u(N + 1, 0), v(N + 1, 0);
  std::vector<int> p(N + 1, 0), way(N + 1, 0);
  for (int i = 1; i <= N; ++i) {
    p[0] = i;
    int j0 = 0;
    std::vector<double> minv(N + 1, INF);
    std::vector<char> used(N + 1, false);
    do {
      used[j0] = true;
      int i0 = p[j0], j1 = 0;
      double delta = INF;
      for (int j = 1; j <= N; ++j) {
        if (used[j]) continue;
        double cur = cost[i0][j] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (int j = 0; j <= N; ++j) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
        else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] != 0);
    do { int j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  for (int j = 1; j <= N; ++j) {
    int i = p[j];
    if (i >= 1 && i <= n0 && j <= m0) {
      res.pairs.push_back({i - 1, j - 1});
      res.total += w[i - 1][j - 1];
    }
  }
  return res;
}

// Greedy: heaviest edge first, keep it if both endpoints are free. O(E log E).
Assignment greedy_match(const std::vector<std::vector<double>>& w) {
  std::vector<std::tuple<double, int, int>> edges;
  for (int i = 0; i < (int)w.size(); ++i)
    for (int j = 0; j < (int)w[i].size(); ++j) edges.emplace_back(w[i][j], i, j);
  std::stable_sort(edges.begin(), edges.end(), [](auto& a, auto& b) { return std::get<0>(a) > std::get<0>(b); });
  std::vector<char> ua(w.size(), 0), ub(w.empty() ? 0 : w[0].size(), 0);
  Assignment res;
  for (auto& [x, i, j] : edges) {
    if (ua[i] || ub[j]) continue;
    ua[i] = ub[j] = 1;
    res.pairs.push_back({i, j});
    res.total += x;
  }
  return res;
}

UnionFind::UnionFind(int n) : p_(n), r_(n, 0) {
  for (int i = 0; i < n; ++i) p_[i] = i;
}
int UnionFind::find(int x) {
  while (p_[x] != x) { p_[x] = p_[p_[x]]; x = p_[x]; }  // path halving
  return x;
}
bool UnionFind::unite(int a, int b) {
  a = find(a); b = find(b);
  if (a == b) return false;
  if (r_[a] < r_[b]) std::swap(a, b);  // union by rank
  p_[b] = a;
  if (r_[a] == r_[b]) ++r_[a];
  return true;
}
std::vector<std::vector<int>> UnionFind::groups() {
  std::map<int, int> slot;  // root -> group index, in order of first appearance
  std::vector<std::vector<int>> g;
  for (int i = 0; i < (int)p_.size(); ++i) {
    int r = find(i);
    auto it = slot.find(r);
    if (it == slot.end()) { slot[r] = (int)g.size(); g.push_back({i}); }
    else g[it->second].push_back(i);
  }
  return g;
}

std::vector<int> MaxHeap::push(double priority, int id) {
  std::vector<int> trace;
  a_.push_back({priority, id});
  int i = (int)a_.size() - 1;
  trace.push_back(i);
  while (i > 0) {
    int p = (i - 1) >> 1;
    if (a_[p].first >= a_[i].first) break;
    std::swap(a_[p], a_[i]);
    i = p;
    trace.push_back(i);
  }
  return trace;
}
std::pair<std::optional<std::pair<double, int>>, std::vector<int>> MaxHeap::pop() {
  std::vector<int> trace;
  if (a_.empty()) return {std::nullopt, trace};
  auto top = a_[0];
  auto last = a_.back();
  a_.pop_back();
  if (!a_.empty()) {
    a_[0] = last;
    int i = 0;
    trace.push_back(0);
    for (;;) {
      int l = 2 * i + 1, r = l + 1, m = i;
      if (l < (int)a_.size() && a_[l].first > a_[m].first) m = l;
      if (r < (int)a_.size() && a_[r].first > a_[m].first) m = r;
      if (m == i) break;
      std::swap(a_[m], a_[i]);
      i = m;
      trace.push_back(i);
    }
  }
  return {top, trace};
}
std::optional<std::pair<double, int>> MaxHeap::peek() const {
  if (a_.empty()) return std::nullopt;
  return a_[0];
}

static std::vector<int> msort(const std::vector<int>& idx, const std::vector<std::string>& keys, long long& c) {
  if (idx.size() <= 1) return idx;
  size_t mid = idx.size() >> 1;
  auto L = msort(std::vector<int>(idx.begin(), idx.begin() + mid), keys, c);
  auto R = msort(std::vector<int>(idx.begin() + mid, idx.end()), keys, c);
  std::vector<int> out;
  out.reserve(idx.size());
  size_t i = 0, j = 0;
  while (i < L.size() && j < R.size()) {
    ++c;
    out.push_back(keys[L[i]] <= keys[R[j]] ? L[i++] : R[j++]);  // stable
  }
  while (i < L.size()) out.push_back(L[i++]);
  while (j < R.size()) out.push_back(R[j++]);
  return out;
}
std::vector<int> merge_sort_keys(const std::vector<std::string>& keys, long long& comparisons) {
  std::vector<int> idx(keys.size());
  for (size_t i = 0; i < keys.size(); ++i) idx[i] = (int)i;
  return msort(idx, keys, comparisons);
}

static std::string block_key(const Parsed& p) {
  const Value* t = p.get("type");
  const Value* s = p.get("sizeMm");
  std::string size = (s && s->num) ? s->text() : "0";
  if (size.size() < 5) size = std::string(5 - size.size(), '0') + size;
  return (t ? t->str : std::string("~")) + "|" + size;
}

DupResult find_duplicates(const std::vector<Parsed>& items) {
  DupResult r;
  const int n = (int)items.size();
  std::vector<std::string> keys(n);
  for (int i = 0; i < n; ++i) keys[i] = block_key(items[i]);
  auto order = merge_sort_keys(keys, r.sort_comparisons);
  UnionFind uf(n);
  for (int s = 0, k = 1; k <= n; ++k) {
    if (k == n || keys[order[k]] != keys[order[s]]) {
      for (int i = s; i < k; ++i)
        for (int j = i + 1; j < k; ++j) {
          ++r.comparisons;
          if (compare_materials(items[order[i]], items[order[j]]).verdict == "IDENTICAL") uf.unite(order[i], order[j]);
        }
      s = k;
    }
  }
  r.groups = uf.groups();
  r.naive_comparisons = (long long)n * (n - 1) / 2;
  return r;
}

CheckResult check_requirement(const Parsed& q, const std::vector<Parsed>& items) {
  CheckResult r;
  const Value* qt = q.get("type");
  for (int i = 0; i < (int)items.size(); ++i) {
    const Value* t = items[i].get("type");
    if (qt && t && qt->str != t->str) continue;  // block on item type
    ++r.compared;
    r.hits.push_back({i, compare_materials(q, items[i])});
  }
  return r;
}

}  // namespace mm
