// String algorithms: KMP, naive search, Rabin–Karp rolling hash, Levenshtein, token alignment DP.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <unordered_set>

#include "mattermap.hpp"

namespace mm {

std::string fmt_num(double v) {
  if (std::isnan(v)) return "NaN";
  if (std::isinf(v)) return v > 0 ? "Infinity" : "-Infinity";
  if (v == std::floor(v) && std::fabs(v) < 1e21) {
    char buf[32];
    std::snprintf(buf, sizeof buf, "%.0f", v);
    return buf;
  }
  // shortest representation that round-trips, like JavaScript's Number#toString
  char buf[40];
  for (int prec = 1; prec <= 17; ++prec) {
    std::snprintf(buf, sizeof buf, "%.*g", prec, v);
    if (std::strtod(buf, nullptr) == v) break;
  }
  return buf;
}

std::vector<int> prefix_function(const std::string& p) {
  std::vector<int> pi(p.size(), 0);
  int k = 0;
  for (size_t i = 1; i < p.size(); ++i) {
    while (k > 0 && p[i] != p[k]) k = pi[k - 1];
    if (p[i] == p[k]) ++k;
    pi[i] = k;
  }
  return pi;
}

// O(n + m): the text pointer never moves backwards.
SearchResult kmp_search(const std::string& text, const std::string& pattern) {
  SearchResult r;
  if (pattern.empty()) return r;
  r.pi = prefix_function(pattern);
  int k = 0;
  const int m = (int)pattern.size();
  for (int i = 0; i < (int)text.size(); ++i) {
    while (k > 0) {
      ++r.comparisons;
      if (text[i] == pattern[k]) break;
      k = r.pi[k - 1];
    }
    if (k == 0) ++r.comparisons;
    if (text[i] == pattern[k]) ++k;
    if (k == m) {
      r.matches.push_back(i - m + 1);
      k = r.pi[k - 1];
    }
  }
  return r;
}

// O(n · m) worst case — the baseline KMP is compared against.
SearchResult naive_search(const std::string& text, const std::string& pattern) {
  SearchResult r;
  const int n = (int)text.size(), m = (int)pattern.size();
  for (int i = 0; i + m <= n; ++i) {
    int j = 0;
    while (j < m) {
      ++r.comparisons;
      if (text[i + j] != pattern[j]) break;
      ++j;
    }
    if (j == m) r.matches.push_back(i);
  }
  return r;
}

static const long long BASE = 257, MOD = 1000000007LL;

static long long hash_str(const std::string& s) {
  long long h = 0;
  for (unsigned char c : s) h = (h * BASE + c) % MOD;
  return h;
}

// Rabin–Karp rolling hash over every k-gram: O(n).
std::vector<Gram> rolling_hashes(const std::string& s, int k) {
  std::vector<Gram> out;
  if ((int)s.size() < k) {
    if (!s.empty()) out.push_back({s, hash_str(s)});
    return out;
  }
  long long h = 0, pow = 1;
  for (int i = 0; i < k; ++i) {
    h = (h * BASE + (unsigned char)s[i]) % MOD;
    if (i < k - 1) pow = (pow * BASE) % MOD;
  }
  out.push_back({s.substr(0, k), h});
  for (int i = k; i < (int)s.size(); ++i) {
    h = (h - ((long long)(unsigned char)s[i - k] * pow) % MOD + MOD) % MOD;
    h = (h * BASE + (unsigned char)s[i]) % MOD;
    out.push_back({s.substr(i - k + 1, k), h});
  }
  return out;
}

Shingle shingle_similarity(const std::string& a, const std::string& b, int k) {
  std::unordered_set<long long> sa, sb;
  for (auto& g : rolling_hashes(a, k)) sa.insert(g.hash);
  for (auto& g : rolling_hashes(b, k)) sb.insert(g.hash);
  int inter = 0;
  for (auto h : sa) inter += sb.count(h) ? 1 : 0;
  int uni = (int)sa.size() + (int)sb.size() - inter;
  return {uni ? (double)inter / uni : 0.0, inter, uni};
}

// Classic edit-distance DP with two rolling rows: O(n · m) time, O(m) space.
int levenshtein(const std::string& a, const std::string& b) {
  const size_t n = a.size(), m = b.size();
  std::vector<int> prev(m + 1), cur(m + 1);
  for (size_t j = 0; j <= m; ++j) prev[j] = (int)j;
  for (size_t i = 1; i <= n; ++i) {
    cur[0] = (int)i;
    for (size_t j = 1; j <= m; ++j)
      cur[j] = std::min({prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1)});
    std::swap(prev, cur);
  }
  return prev[m];
}

static double sub_cost(const std::string& x, const std::string& y) {
  if (x == y) return 0;
  return (x.size() > 3 && levenshtein(x, y) <= 1) ? 0.5 : 1;
}

// Token-sequence alignment: edit distance over tokens with a full table and traceback.
Alignment align_tokens(const std::vector<std::string>& A, const std::vector<std::string>& B) {
  const int n = (int)A.size(), m = (int)B.size();
  Alignment al;
  al.dp.assign(n + 1, std::vector<double>(m + 1, 0));
  for (int i = 0; i <= n; ++i) al.dp[i][0] = i;
  for (int j = 0; j <= m; ++j) al.dp[0][j] = j;
  for (int i = 1; i <= n; ++i)
    for (int j = 1; j <= m; ++j)
      al.dp[i][j] = std::min({al.dp[i - 1][j] + 1, al.dp[i][j - 1] + 1, al.dp[i - 1][j - 1] + sub_cost(A[i - 1], B[j - 1])});
  int i = n, j = m;
  std::vector<AlignOp> ops;
  while (i > 0 || j > 0) {
    al.path.push_back({i, j});
    if (i > 0 && j > 0 && al.dp[i][j] == al.dp[i - 1][j - 1] + sub_cost(A[i - 1], B[j - 1])) {
      double c = sub_cost(A[i - 1], B[j - 1]);
      ops.push_back({c == 0 ? "match" : "sub", A[i - 1], B[j - 1]});
      --i; --j;
    } else if (i > 0 && al.dp[i][j] == al.dp[i - 1][j] + 1) {
      ops.push_back({"del", A[i - 1], ""});
      --i;
    } else {
      ops.push_back({"ins", "", B[j - 1]});
      --j;
    }
  }
  al.path.push_back({0, 0});
  std::reverse(ops.begin(), ops.end());
  al.ops = ops;
  al.dist = al.dp[n][m];
  int mx = std::max(n, m);
  al.similarity = mx ? 1 - al.dist / mx : 1;
  return al;
}

}  // namespace mm
