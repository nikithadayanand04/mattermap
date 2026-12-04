// MATTERMAP C++ core — material normalisation, matching and the algorithms behind them.
// Mirrors src/algo/*.js in the web app one-to-one so both produce identical verdicts.
#pragma once
#include <map>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace mm {

// ---------- strings.cpp ----------
std::vector<int> prefix_function(const std::string& p);
struct SearchResult { std::vector<int> matches; long long comparisons = 0; std::vector<int> pi; };
SearchResult kmp_search(const std::string& text, const std::string& pattern);
SearchResult naive_search(const std::string& text, const std::string& pattern);

struct Gram { std::string gram; long long hash; };
std::vector<Gram> rolling_hashes(const std::string& s, int k = 3);
struct Shingle { double score; int shared; int uni; };
Shingle shingle_similarity(const std::string& a, const std::string& b, int k = 3);

int levenshtein(const std::string& a, const std::string& b);

struct AlignOp { std::string op; std::string a; std::string b; };
struct Alignment {
  std::vector<std::vector<double>> dp;
  std::vector<std::pair<int, int>> path;
  std::vector<AlignOp> ops;
  double dist = 0, similarity = 1;
};
Alignment align_tokens(const std::vector<std::string>& A, const std::vector<std::string>& B);

std::string fmt_num(double v);  // JavaScript-compatible number → string

// ---------- material.cpp ----------
struct Value {
  bool is_num = false;
  double num = 0;
  std::string str;
  std::string text() const { return is_num ? fmt_num(num) : str; }
  bool operator==(const Value& o) const { return is_num == o.is_num && (is_num ? num == o.num : str == o.str); }
};
using Attrs = std::map<std::string, Value>;  // keys: type, material, subtype, grade, sizeMm, sizeInch, schedule, rating, angle, thread, length, partNo

struct Step { std::string name, value; };
struct Correction { std::string from, to; };
struct Parsed {
  std::string raw;
  std::vector<std::string> tokens, leftovers, canonical;
  std::string canonical_text;
  Attrs attrs;
  std::vector<std::string> attr_order;  // insertion order, as in the JS object
  bool material_inferred = false;
  bool has(const std::string& k) const { return attrs.count(k) > 0; }
  const Value* get(const std::string& k) const { auto it = attrs.find(k); return it == attrs.end() ? nullptr : &it->second; }
  std::vector<Correction> corrections;
  std::vector<Step> steps;
};
Parsed parse_material(const std::string& raw);

struct Standard { std::string code, description; };
Standard standardize(const Parsed& p);

struct AttrRow {
  std::string key, label, status, dir;
  double w; bool critical;
  std::optional<Value> va, vb;
};
struct Comparison {
  std::string verdict, reason, direction;  // direction: "BforA" | "AforB" | ""
  double score, attr_score, text_score;
  std::vector<AttrRow> rows;
  Shingle shingle;
  Alignment align;
};
Comparison compare_materials(const Parsed& a, const Parsed& b);

// ---------- algorithms.cpp ----------
struct Assignment { std::vector<std::pair<int, int>> pairs; double total = 0; };
Assignment hungarian_max(const std::vector<std::vector<double>>& w);
Assignment greedy_match(const std::vector<std::vector<double>>& w);

class UnionFind {
 public:
  explicit UnionFind(int n);
  int find(int x);
  bool unite(int a, int b);
  std::vector<std::vector<int>> groups();
 private:
  std::vector<int> p_, r_;
};

class MaxHeap {  // priority queue of (priority, id) with sift traces for visualisation
 public:
  std::vector<int> push(double priority, int id);
  std::pair<std::optional<std::pair<double, int>>, std::vector<int>> pop();
  std::optional<std::pair<double, int>> peek() const;
  size_t size() const { return a_.size(); }
  const std::vector<std::pair<double, int>>& data() const { return a_; }
 private:
  std::vector<std::pair<double, int>> a_;
};

// merge sort of indices by string key, counting comparisons
std::vector<int> merge_sort_keys(const std::vector<std::string>& keys, long long& comparisons);

// Duplicate detection: sort by blocking key (type|size), compare inside blocks, union identical items.
struct DupResult {
  std::vector<std::vector<int>> groups;  // all groups (singletons included)
  long long comparisons = 0, sort_comparisons = 0, naive_comparisons = 0;
};
DupResult find_duplicates(const std::vector<Parsed>& items);

// Requirement check: compare a query against every item of the same type.
struct CheckHit { int index; Comparison cmp; };
struct CheckResult { std::vector<CheckHit> hits; int compared = 0; };
CheckResult check_requirement(const Parsed& query, const std::vector<Parsed>& items);

}  // namespace mm
