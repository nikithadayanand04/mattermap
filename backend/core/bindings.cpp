// pybind11 bindings: exposes the C++ core as the Python module `mattermap_core`.
#include <pybind11/pybind11.h>
#include <pybind11/stl.h>

#include <cmath>

#include "mattermap.hpp"

namespace py = pybind11;
using namespace mm;

static py::object val(const Value& v) {
  if (!v.is_num) return py::str(v.str);
  if (std::isfinite(v.num) && v.num == std::floor(v.num) && std::fabs(v.num) < 9e15) return py::int_((long long)v.num);
  return py::float_(v.num);
}
static py::object opt_val(const std::optional<Value>& v) { return v ? val(*v) : py::none(); }

static py::dict attrs_dict(const Parsed& p) {
  py::dict d;  // Python dicts keep insertion order, matching the JS object
  for (auto& k : p.attr_order) d[py::str(k)] = val(p.attrs.at(k));
  return d;
}

static py::dict parsed_dict(const Parsed& p) {
  py::dict d;
  py::list steps, corr;
  for (auto& s : p.steps) steps.append(py::dict(py::arg("name") = s.name, py::arg("value") = s.value));
  for (auto& c : p.corrections) corr.append(py::dict(py::arg("from") = c.from, py::arg("to") = c.to));
  d["raw"] = p.raw;
  d["tokens"] = p.tokens;
  d["attrs"] = attrs_dict(p);
  d["material_inferred"] = p.material_inferred;
  d["corrections"] = corr;
  d["steps"] = steps;
  d["canonical"] = p.canonical;
  d["canonical_text"] = p.canonical_text;
  d["leftovers"] = p.leftovers;
  return d;
}

static py::dict alignment_dict(const Alignment& a) {
  py::list ops;
  for (auto& o : a.ops)
    ops.append(py::dict(py::arg("op") = o.op, py::arg("a") = o.a.empty() ? py::object(py::none()) : py::object(py::str(o.a)),
                        py::arg("b") = o.b.empty() ? py::object(py::none()) : py::object(py::str(o.b))));
  py::list path;
  for (auto& [i, j] : a.path) path.append(py::make_tuple(i, j));
  return py::dict(py::arg("dp") = a.dp, py::arg("path") = path, py::arg("ops") = ops, py::arg("dist") = a.dist, py::arg("similarity") = a.similarity);
}

static py::dict comparison_dict(const Comparison& c, bool detail) {
  py::dict d;
  d["verdict"] = c.verdict;
  d["reason"] = c.reason;
  d["score"] = c.score;
  d["attr_score"] = c.attr_score;
  d["text_score"] = c.text_score;
  d["direction"] = c.direction.empty() ? py::object(py::none()) : py::object(py::str(c.direction));
  if (detail) {
    py::list rows;
    for (auto& r : c.rows) {
      py::dict row;
      row["key"] = r.key; row["label"] = r.label; row["status"] = r.status;
      row["dir"] = r.dir.empty() ? py::object(py::none()) : py::object(py::str(r.dir));
      row["w"] = r.w; row["critical"] = r.critical;
      row["va"] = opt_val(r.va); row["vb"] = opt_val(r.vb);
      rows.append(row);
    }
    d["rows"] = rows;
    d["shingle"] = py::dict(py::arg("score") = c.shingle.score, py::arg("shared") = c.shingle.shared, py::arg("union") = c.shingle.uni);
    d["align"] = alignment_dict(c.align);
  }
  return d;
}

static py::dict search_dict(const SearchResult& r) {
  return py::dict(py::arg("matches") = r.matches, py::arg("comparisons") = r.comparisons, py::arg("pi") = r.pi);
}
static py::dict assignment_dict(const Assignment& a) {
  py::list pairs;
  for (auto& [i, j] : a.pairs) pairs.append(py::make_tuple(i, j));
  return py::dict(py::arg("pairs") = pairs, py::arg("total") = a.total);
}

PYBIND11_MODULE(mattermap_core, m) {
  m.doc() = "MATTERMAP C++ core: material normalisation, matching and the algorithms behind them";

  py::class_<Parsed>(m, "Parsed", "A parsed material description (keep these around: parsing is the expensive step)")
      .def_readonly("raw", &Parsed::raw)
      .def_readonly("canonical_text", &Parsed::canonical_text)
      .def_property_readonly("attrs", &attrs_dict)
      .def("to_dict", &parsed_dict)
      .def("__repr__", [](const Parsed& p) { return "<Parsed " + p.canonical_text + ">"; });

  m.def("parse", &parse_material, py::arg("text"), "Normalise a description and extract attributes");
  m.def("standardize", [](const Parsed& p) { auto s = standardize(p); return py::dict(py::arg("code") = s.code, py::arg("description") = s.description); }, py::arg("parsed"));
  m.def("compare", [](const Parsed& a, const Parsed& b, bool detail) { return comparison_dict(compare_materials(a, b), detail); },
        py::arg("a"), py::arg("b"), py::arg("detail") = true, "Compare two parsed descriptions → verdict");

  m.def("kmp_search", [](const std::string& t, const std::string& p) { return search_dict(kmp_search(t, p)); });
  m.def("naive_search", [](const std::string& t, const std::string& p) { return search_dict(naive_search(t, p)); });
  m.def("prefix_function", &prefix_function);
  m.def("rolling_hashes", [](const std::string& s, int k) {
    py::list out;
    for (auto& g : rolling_hashes(s, k)) out.append(py::dict(py::arg("gram") = g.gram, py::arg("hash") = g.hash));
    return out;
  }, py::arg("s"), py::arg("k") = 3);
  m.def("shingle_similarity", [](const std::string& a, const std::string& b, int k) {
    auto s = shingle_similarity(a, b, k);
    return py::dict(py::arg("score") = s.score, py::arg("shared") = s.shared, py::arg("union") = s.uni);
  }, py::arg("a"), py::arg("b"), py::arg("k") = 3);
  m.def("levenshtein", &levenshtein);
  m.def("align_tokens", [](const std::vector<std::string>& a, const std::vector<std::string>& b) { return alignment_dict(align_tokens(a, b)); });

  m.def("hungarian_max", [](const std::vector<std::vector<double>>& w) { return assignment_dict(hungarian_max(w)); }, "Optimal max-weight bipartite assignment, O(n^3)");
  m.def("greedy_match", [](const std::vector<std::vector<double>>& w) { return assignment_dict(greedy_match(w)); }, "Greedy max-weight matching, O(E log E)");
  m.def("merge_sort_keys", [](const std::vector<std::string>& keys) {
    long long c = 0;
    auto order = merge_sort_keys(keys, c);
    return py::make_tuple(order, c);
  }, "Stable merge sort of indices by key; returns (order, comparisons)");

  py::class_<UnionFind>(m, "UnionFind")
      .def(py::init<int>())
      .def("find", &UnionFind::find)
      .def("union", &UnionFind::unite)
      .def("groups", &UnionFind::groups);

  py::class_<MaxHeap>(m, "MaxHeap")
      .def(py::init<>())
      .def("push", &MaxHeap::push, py::arg("priority"), py::arg("id"), "Insert; returns the sift-up trace")
      .def("pop", &MaxHeap::pop, "Extract max; returns ((priority, id) | None, sift-down trace)")
      .def("peek", &MaxHeap::peek)
      .def("__len__", &MaxHeap::size)
      .def_property_readonly("data", &MaxHeap::data);

  // Note: these hold the GIL. Both run in milliseconds, and releasing it around pybind11 object
  // conversion caused deadlocks under concurrent requests.
  m.def("find_duplicates", [](const std::vector<Parsed>& items) {
    DupResult r = find_duplicates(items);
    return py::dict(py::arg("groups") = r.groups, py::arg("comparisons") = r.comparisons,
                    py::arg("sort_comparisons") = r.sort_comparisons, py::arg("naive_comparisons") = r.naive_comparisons);
  }, py::arg("items"), "Sorted blocking + union–find duplicate detection");

  m.def("check_requirement", [](const Parsed& q, const std::vector<Parsed>& items) {
    CheckResult r = check_requirement(q, items);
    py::list hits;
    for (auto& h : r.hits) {
      py::dict d = comparison_dict(h.cmp, false);
      d["index"] = h.index;
      hits.append(d);
    }
    return py::dict(py::arg("compared") = r.compared, py::arg("hits") = hits);
  }, py::arg("query"), py::arg("items"), "Compare a requirement against every item of the same type");
}
