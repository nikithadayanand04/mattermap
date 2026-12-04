// Material normaliser, attribute extractor, substitution rules, verdict engine and code generator.
// Port of src/algo/material.js — keep the two in sync (backend/tests/test_parity.py checks it).
#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <functional>
#include <limits>
#include <regex>
#include <set>
#include <unordered_map>
#include <unordered_set>

#include "mattermap.hpp"

namespace mm {
namespace {

using Dict = std::vector<std::pair<std::string, std::string>>;  // ordered, like a JS object literal

const Dict TYPE_MAP = {
    {"PIPE", "PIPE"}, {"PIPES", "PIPE"}, {"PIP", "PIPE"}, {"TUBE", "PIPE"},
    {"VALVE", "VALVE"}, {"VLV", "VALVE"}, {"VALVES", "VALVE"},
    {"FLANGE", "FLANGE"}, {"FLG", "FLANGE"}, {"FLANGES", "FLANGE"},
    {"ELBOW", "ELBOW"}, {"ELB", "ELBOW"}, {"BEND", "ELBOW"},
    {"BEARING", "BEARING"}, {"BRG", "BEARING"}, {"BEARINGS", "BEARING"},
    {"BOLT", "BOLT"}, {"BOLTS", "BOLT"}, {"BLT", "BOLT"},
    {"GASKET", "GASKET"}, {"GSKT", "GASKET"}, {"GASKETS", "GASKET"},
    {"NUT", "NUT"}, {"NUTS", "NUT"},
    {"WASHER", "WASHER"}, {"WASHERS", "WASHER"},
    {"SCREW", "SCREW"}, {"SCREWS", "SCREW"},
    {"TEE", "TEE"}, {"TEES", "TEE"},
    {"REDUCER", "REDUCER"}, {"REDUCERS", "REDUCER"},
    {"PLATE", "PLATE"}, {"PLATES", "PLATE"}, {"SHEET", "PLATE"}, {"SHEETS", "PLATE"}};
const std::unordered_map<std::string, std::string> TYPE_CODE = {
    {"PIPE", "PIP"}, {"VALVE", "VLV"}, {"FLANGE", "FLG"}, {"ELBOW", "ELB"}, {"BEARING", "BRG"}, {"BOLT", "BLT"}, {"GASKET", "GSK"},
    {"NUT", "NUT"}, {"WASHER", "WSH"}, {"SCREW", "SCR"}, {"TEE", "TEE"}, {"REDUCER", "RED"}, {"PLATE", "PLT"}};
const Dict MATERIAL_MAP = {
    {"SS", "SS"}, {"STAINLESS", "SS"}, {"INOX", "SS"}, {"CS", "CS"}, {"CARBON", "CS"}, {"MS", "CS"}, {"MILD", "CS"},
    {"GI", "GI"}, {"GALVANIZED", "GI"}, {"GALVANISED", "GI"}, {"ZINC", "GI"}, {"AS", "AS"}, {"ALLOY", "AS"}};
const std::unordered_map<std::string, std::string> MATERIAL_NAME = {
    {"SS", "STAINLESS STEEL"}, {"CS", "CARBON STEEL"}, {"GI", "GALVANIZED IRON"}, {"AS", "ALLOY STEEL"}};
const std::unordered_map<std::string, std::string> GRADE_MATERIAL = {
    {"304", "SS"}, {"304L", "SS"}, {"316", "SS"}, {"316L", "SS"}, {"321", "SS"}, {"310", "SS"},
    {"A106", "CS"}, {"A105", "CS"}, {"A53", "CS"}, {"A234", "CS"}, {"E250", "CS"}, {"E350", "CS"}, {"P11", "AS"}, {"P22", "AS"}};
const std::unordered_set<std::string> GRADES = {"304", "304L", "316", "316L", "321", "310", "A106", "A105", "A53", "A234", "E250", "E350", "P11", "P22", "8.8", "10.9", "12.9"};
// stainless fastener grades (ISO 3506): A2 is the 304 family, A4 the 316 family
const std::unordered_map<std::string, std::string> GRADE_ALIAS = {{"A2", "304"}, {"A4", "316"}};
// required grade -> grades acceptable as a substitute (conservative upgrades only)
const std::unordered_map<std::string, std::vector<std::string>> GRADE_SUBS = {
    {"304", {"316"}}, {"304L", {"316L"}}, {"A53", {"A106"}}, {"8.8", {"10.9", "12.9"}}, {"10.9", {"12.9"}}};
const std::unordered_map<std::string, int> SCHEDULE_RANK = {
    {"5", 0}, {"10", 1}, {"20", 2}, {"30", 3}, {"40", 4}, {"STD", 4}, {"60", 6}, {"80", 7}, {"XS", 7}, {"120", 9}, {"160", 10}, {"XXS", 11}};
const Dict SUBTYPES = {
    {"GATE", "GATE"}, {"BALL", "BALL"}, {"GLOBE", "GLOBE"}, {"CHECK", "CHECK"}, {"BUTTERFLY", "BUTTERFLY"},
    {"WN", "WELD NECK"}, {"WELDNECK", "WELD NECK"}, {"SO", "SLIP ON"}, {"SLIPON", "SLIP ON"}, {"BLIND", "BLIND"},
    {"SPIRAL", "SPIRAL WOUND"}, {"HEX", "HEX"}, {"SEAMLESS", "SEAMLESS"}, {"SMLS", "SEAMLESS"}, {"ERW", "ERW"},
    {"HEXAGON", "HEX"}, {"SHCS", "SOCKET CAP"}, {"FLAT", "FLAT"}, {"PLAIN", "FLAT"}, {"EQUAL", "EQUAL"},
    {"CONCENTRIC", "CONCENTRIC"}, {"CONC", "CONCENTRIC"}, {"ECCENTRIC", "ECCENTRIC"}, {"ECC", "ECCENTRIC"}};
const std::vector<std::string> NOISE = {"GR", "GRADE", "OF", "AND", "WITH", "TYPE", "B", "WOUND", "STEEL", "IRON", "DEG", "DEGREE", "NECK", "WELD", "ON", "SLIP", "X", "DIA", "DIAMETER", "NOMINAL", "BORE", "SIZE", "MEDIUM", "HEAVY", "LIGHT", "HEAD", "CAP", "PLATED", "THK", "THICK", "THICKNESS", "WP"};
const std::vector<std::pair<double, int>> NPS_TO_DN = {
    {0.25, 8}, {0.375, 10}, {0.5, 15}, {0.75, 20}, {1, 25}, {1.25, 32}, {1.5, 40}, {2, 50}, {2.5, 65}, {3, 80}, {4, 100}, {5, 125}, {6, 150}, {8, 200}, {10, 250}, {12, 300}, {14, 350}, {16, 400}, {18, 450}, {20, 500}, {24, 600}};
const Dict UNIT = {{"MM", "MM"}, {"MILLIMETER", "MM"}, {"MILLIMETRE", "MM"}, {"IN", "INCH"}, {"INCH", "INCH"}, {"INCHES", "INCH"}, {"INCHS", "INCH"}, {"NB", "MM"}};

const std::string* lookup(const Dict& d, const std::string& k) {
  for (auto& [a, b] : d) if (a == k) return &b;
  return nullptr;
}
bool in(const std::vector<std::string>& v, const std::string& s) { return std::find(v.begin(), v.end(), s) != v.end(); }

const std::vector<std::string>& vocab() {
  static std::vector<std::string> v = [] {
    std::vector<std::string> all;
    auto add = [&](const std::string& w) { if (!in(all, w)) all.push_back(w); };
    for (auto& d : {TYPE_MAP, MATERIAL_MAP, SUBTYPES, UNIT}) for (auto& [k, _] : d) add(k);
    for (auto& w : NOISE) add(w);
    for (auto w : {"SCHEDULE", "CLASS", "GALVANISED"}) add(w);
    std::vector<std::string> out;
    for (auto& w : all) if (w.size() >= 4) out.push_back(w);
    return out;
  }();
  return v;
}

bool has_digit(const std::string& s) { return std::any_of(s.begin(), s.end(), [](unsigned char c) { return std::isdigit(c); }); }

std::optional<std::string> correct_spelling(const std::string& tok) {
  const auto& V = vocab();
  if (tok.size() < 4 || has_digit(tok) || in(V, tok)) return std::nullopt;
  std::string best;
  int best_d = std::numeric_limits<int>::max();
  for (auto& w : V) {
    if (std::abs((int)w.size() - (int)tok.size()) > 2) continue;
    int d = levenshtein(tok, w);
    if (d < best_d) { best_d = d; best = w; }
  }
  int limit = tok.size() >= 7 ? 2 : 1;
  if (best_d <= limit) return best;
  return std::nullopt;
}

double nps_to_mm(double n) {
  for (auto& [k, v] : NPS_TO_DN) if (k == n) return v;
  return std::round(n * 25.4);
}
std::optional<double> dn_to_nps(double mm) {
  for (auto& [k, v] : NPS_TO_DN) if (v == mm) return k;
  return std::nullopt;
}

double js_number(const std::string& s) {  // JavaScript unary + on a token
  if (s.empty()) return 0;
  char* end = nullptr;
  double v = std::strtod(s.c_str(), &end);
  return (end && *end == '\0') ? v : std::numeric_limits<double>::quiet_NaN();
}

const std::regex RE_NUM(R"(^\d+(\.\d+)?$)");
bool is_num(const std::string* s) { return s && std::regex_match(*s, RE_NUM); }

// regex replace with a callback (std::regex_replace has no function form)
std::string replace_fn(const std::string& s, const std::regex& re, const std::function<std::string(const std::smatch&)>& fn, bool global = true) {
  std::string out;
  auto begin = std::sregex_iterator(s.begin(), s.end(), re);
  size_t last = 0;
  for (auto it = begin; it != std::sregex_iterator(); ++it) {
    const auto& m = *it;
    out.append(s, last, m.position(0) - last);
    out += fn(m);
    last = m.position(0) + m.length(0);
    if (!global) break;
  }
  out.append(s, last, std::string::npos);
  return out;
}

std::string upper(std::string s) {
  for (auto& c : s) c = (char)std::toupper((unsigned char)c);
  return s;
}
std::string collapse_ws(const std::string& s) {
  std::string out;
  bool sp = false;
  for (char c : s) {
    if (std::isspace((unsigned char)c)) { sp = true; continue; }
    if (sp && !out.empty()) out += ' ';
    sp = false;
    out += c;
  }
  return out;
}
std::vector<std::string> split_ws(const std::string& s) {
  std::vector<std::string> out;
  std::string cur;
  for (char c : s) {
    if (std::isspace((unsigned char)c)) { if (!cur.empty()) out.push_back(cur), cur.clear(); }
    else cur += c;
  }
  if (!cur.empty()) out.push_back(cur);
  return out;
}
std::string join(const std::vector<std::string>& v, const std::string& sep) {
  std::string out;
  for (size_t i = 0; i < v.size(); ++i) { if (i) out += sep; out += v[i]; }
  return out;
}
Value S(const std::string& s) { return Value{false, 0, s}; }
Value N(double d) { return Value{true, d, ""}; }

void set_attr(Parsed& p, const std::string& k, const Value& v) {
  if (!p.has(k)) p.attr_order.push_back(k);
  p.attrs[k] = v;
}
void erase_attr(Parsed& p, const std::string& k) {  // JS `delete attrs[k]`
  p.attrs.erase(k);
  p.attr_order.erase(std::remove(p.attr_order.begin(), p.attr_order.end(), k), p.attr_order.end());
}
bool truthy(const Value* v) { return v && (v->is_num ? (v->num != 0 && !std::isnan(v->num)) : !v->str.empty()); }

std::string fmt_inch(double n) {
  double w = std::floor(n), f = n - w;
  std::string frac;
  if (f == 0.25) frac = "1/4"; else if (f == 0.375) frac = "3/8"; else if (f == 0.5) frac = "1/2"; else if (f == 0.75) frac = "3/4";
  std::string s;
  if (w) s += fmt_num(w);
  if (w && !frac.empty()) s += "-";
  s += !frac.empty() ? frac : (w ? "" : fmt_num(n));
  return s + "\"";
}

std::vector<std::string> canonical_tokens(const Parsed& p) {
  std::vector<std::string> t;
  auto g = [&](const char* k) { return p.get(k); };
  auto push_words = [&](const std::string& s) { for (auto& w : split_ws(s)) t.push_back(w); };
  if (truthy(g("type"))) t.push_back(g("type")->str);
  if (truthy(g("subtype"))) push_words(g("subtype")->str);
  if (truthy(g("material"))) push_words(MATERIAL_NAME.at(g("material")->str));
  if (truthy(g("grade"))) t.push_back(g("grade")->str);
  if (truthy(g("sizeMm"))) t.push_back("DN" + g("sizeMm")->text());
  if (truthy(g("size2Mm"))) t.push_back("DN" + g("size2Mm")->text());
  if (truthy(g("thk"))) t.push_back("T" + g("thk")->text());
  if (truthy(g("schedule"))) t.push_back("SCH" + g("schedule")->text());
  if (truthy(g("rating"))) t.push_back("CL" + g("rating")->text());
  if (truthy(g("angle"))) t.push_back(g("angle")->text() + "DEG");
  if (truthy(g("thread"))) t.push_back(g("thread")->str);
  if (truthy(g("length"))) t.push_back("L" + g("length")->text());
  if (truthy(g("partNo"))) t.push_back(g("partNo")->str);
  return t;
}

// regexes, compiled once (UTF-8 byte sequences for ×, ”, ″)
const std::regex RE_BOLT(R"(\bM(\d{1,2})\s*(?:X|)" "\xC3\x97" R"(|\*)\s*(\d{2,4})\b)");
const std::regex RE_WELD_NECK(R"(\bWELD\s*NECK\b)");
const std::regex RE_SLIP_ON(R"(\bSLIP\s*ON\b)");
const std::regex RE_SOCKET_CAP(R"(\b(?:SOCKET\s+HEAD\s+CAP|SOCKET\s+CAP|ALLEN(?:\s+CAP)?)\b)");
const std::regex RE_THREAD(R"(\bM(\d{1,2})\b)");
const std::regex RE_REDUCER_WORD(R"(\b(REDUCER|REDUCERS)\b)");
const std::regex RE_REDUCER_SIZES(R"(\b(DN\s*)?(\d+(?:\.\d+)?)\s*(MM|INCH|IN|NB)?\s*(?:X|)" "\xC3\x97" R"(|\*)\s*(?:DN\s*)?(\d+(?:\.\d+)?)\s*(MM|INCH|IN|NB)?\b)");
const std::regex RE_GLUE_ANGLE(R"(^(45|90|180)D$)");
const std::regex RE_BEARING_WORD(R"(\b(BRG|BEARING|BEARINGS)\b)");
const std::regex RE_BEARING_NO(R"(\b(\d{4,5})(?:[-\s]?(2RS|2Z|ZZ|RS|Z))?\b)");
const std::regex RE_MIXED_FRAC(R"((\d+)[-\s](\d+)/(\d+))");
const std::regex RE_FRAC(R"((\d+)/(\d+))");
const std::regex RE_INCH(R"((\d+(?:\.\d+)?)\s*("|''|)" "\xE2\x80\x9D" "|" "\xE2\x80\xB3" ")");
const std::regex RE_HASH(R"((\d+)\s*#)");
const std::regex RE_LBS(R"((\d+)\s*LBS?\b)");
const std::regex RE_DEG(R"((\d+)\s*()" "\xC2\xB0" R"(|DEG(REE)?S?)\b)");
const std::regex RE_GLUE_PREFIX(R"(^(SS|CS|MS|GI|DN|NB|SCH|NPS|GR|CL|CLASS|WP)(\d.*)$)");
const std::regex RE_GLUE_UNIT(R"(^(\d+(?:\.\d+)?)(MM|IN|INCH|INCHES|NB|DEG|M)$)");

struct Spec { const char* key; const char* label; double w; bool critical; };
const Spec ATTR_SPEC[] = {
    {"type", "Item type", 3, true}, {"material", "Material", 2, true}, {"sizeMm", "Size (DN mm)", 2.5, true},
    {"size2Mm", "Reduced size (DN mm)", 2, true}, {"thk", "Thickness (mm)", 2.5, true},
    {"grade", "Grade", 2, false}, {"subtype", "Sub-type", 1.5, true}, {"schedule", "Schedule", 1, false},
    {"rating", "Pressure class", 1, false}, {"angle", "Angle", 1, true}, {"thread", "Thread", 2, true},
    {"length", "Length", 1.5, true}, {"partNo", "Part number", 3, true}};

struct AttrCmp { std::string status, dir; };
std::optional<AttrCmp> compare_attr(const std::string& key, const Value* va, const Value* vb) {
  if (!va && !vb) return std::nullopt;
  if (!va || !vb) return AttrCmp{"missing", ""};
  if (*va == *vb) return AttrCmp{"equal", ""};
  if (key == "partNo") {
    auto split = [](const std::string& s) {
      auto d = s.find('-');
      return d == std::string::npos ? std::make_pair(s, std::string()) : std::make_pair(s.substr(0, d), s.substr(d + 1));
    };
    auto [ba, sa] = split(va->text());
    auto [bb, sb] = split(vb->text());
    if (ba == bb && (sa.empty() || sb.empty())) return AttrCmp{"missing", ""};
    return AttrCmp{"conflict", ""};
  }
  if (key == "grade") {
    auto ia = GRADE_SUBS.find(va->str), ib = GRADE_SUBS.find(vb->str);
    if (ia != GRADE_SUBS.end() && in(ia->second, vb->str)) return AttrCmp{"sub", "BforA"};
    if (ib != GRADE_SUBS.end() && in(ib->second, va->str)) return AttrCmp{"sub", "AforB"};
    return AttrCmp{"conflict", ""};
  }
  if (key == "schedule") {
    auto ra = SCHEDULE_RANK.find(va->text()), rb = SCHEDULE_RANK.find(vb->text());
    if (ra != SCHEDULE_RANK.end() && rb != SCHEDULE_RANK.end()) {
      if (ra->second == rb->second) return AttrCmp{"equal", ""};
      return AttrCmp{"sub", rb->second > ra->second ? "BforA" : "AforB"};
    }
  }
  if (key == "rating") return AttrCmp{"sub", vb->num > va->num ? "BforA" : "AforB"};
  return AttrCmp{"conflict", ""};
}

std::string lower(std::string s) {
  for (auto& c : s) c = (char)std::tolower((unsigned char)c);
  return s;
}

}  // namespace

Parsed parse_material(const std::string& raw) {
  Parsed p;
  p.raw = raw;
  std::string s = " " + upper(raw) + " ";
  p.steps.push_back({"Uppercase", collapse_ws(s) == "" ? "" : s.substr(s.find_first_not_of(' '), s.find_last_not_of(' ') - s.find_first_not_of(' ') + 1)});

  // multi-word sub-types → one token
  s = std::regex_replace(s, RE_WELD_NECK, " WN ");
  s = std::regex_replace(s, RE_SLIP_ON, " SO ");
  s = std::regex_replace(s, RE_SOCKET_CAP, " SHCS ");
  // bolts: M16X80
  s = replace_fn(s, RE_BOLT, [&](const std::smatch& m) {
    set_attr(p, "thread", S("M" + m[1].str()));
    set_attr(p, "length", N(js_number(m[2].str())));
    return std::string(" ");
  });
  // thread size on its own: nut M10, washer M10 (first occurrence only)
  if (!p.has("thread")) {
    s = replace_fn(s, RE_THREAD, [&](const std::smatch& m) { set_attr(p, "thread", S("M" + m[1].str())); return std::string(" "); }, false);
  }
  // bearing designation 6205-2RS (first occurrence only)
  if (std::regex_search(s, RE_BEARING_WORD)) {
    s = replace_fn(s, RE_BEARING_NO, [&](const std::smatch& m) {
      std::string n = m[1].str();
      std::string suf = m[2].matched ? m[2].str() : "";
      if (suf == "2Z") suf = "ZZ";
      set_attr(p, "partNo", S(suf.empty() ? n : n + "-" + suf));
      return std::string(" ");
    }, false);
  }
  s = replace_fn(s, RE_MIXED_FRAC, [](const std::smatch& m) {
    return fmt_num(js_number(m[1].str()) + js_number(m[2].str()) / js_number(m[3].str()));
  });
  s = replace_fn(s, RE_FRAC, [](const std::smatch& m) { return fmt_num(js_number(m[1].str()) / js_number(m[2].str())); });
  s = replace_fn(s, RE_INCH, [](const std::smatch& m) { return m[1].str() + " INCH "; });
  // reducer sizes: 6 x 4", DN150 x DN100 (unit after the second size applies to both)
  if (std::regex_search(s, RE_REDUCER_WORD)) {
    s = replace_fn(s, RE_REDUCER_SIZES, [&](const std::smatch& m) {
      std::string u = m[5].matched ? m[5].str() : (m[3].matched ? m[3].str() : "");
      bool inch = u == "INCH" || u == "IN";
      if (!inch && u.empty() && !m[1].matched) return m[0].str();
      double a = js_number(m[2].str()), b = js_number(m[4].str());
      set_attr(p, "sizeMm", N(inch ? nps_to_mm(a) : a));
      if (inch) set_attr(p, "sizeInch", N(a));
      set_attr(p, "size2Mm", N(inch ? nps_to_mm(b) : b));
      return std::string(" ");
    }, false);
  }
  s = replace_fn(s, RE_HASH, [](const std::smatch& m) { return " CLASS " + m[1].str() + " "; });
  s = replace_fn(s, RE_LBS, [](const std::smatch& m) { return " CLASS " + m[1].str() + " "; });
  s = replace_fn(s, RE_DEG, [](const std::smatch& m) { return m[1].str() + " DEG "; });
  p.steps.push_back({"Regex rewrite (fractions, inch marks, class, bolt & bearing codes)", collapse_ws(s)});

  // punctuation → space; keep a '.' only when it sits between two digits
  std::string t;
  for (size_t i = 0; i < s.size(); ++i) {
    char c = s[i];
    if (c == '.') {
      bool prev_d = i > 0 && std::isdigit((unsigned char)s[i - 1]);
      bool next_d = i + 1 < s.size() && std::isdigit((unsigned char)s[i + 1]);
      t += (prev_d && next_d) ? '.' : ' ';
    } else if (std::string(",;:()[]{}/\\_-+").find(c) != std::string::npos) t += ' ';
    else t += c;
  }
  std::vector<std::string> tokens;
  for (auto& tok : split_ws(t)) {
    std::smatch m;
    if (std::regex_match(tok, m, RE_GLUE_PREFIX)) { tokens.push_back(m[1]); tokens.push_back(m[2]); }
    else if (std::regex_match(tok, m, RE_GLUE_ANGLE)) { tokens.push_back(m[1]); tokens.push_back("DEG"); }
    else if (std::regex_match(tok, m, RE_GLUE_UNIT)) { tokens.push_back(m[1]); tokens.push_back(m[2]); }
    else tokens.push_back(tok);
  }
  p.steps.push_back({"Tokenize & split glued tokens", join(tokens, " \xC2\xB7 ")});

  for (auto& tok : tokens) {
    if (auto c = correct_spelling(tok)) { p.corrections.push_back({tok, *c}); tok = *c; }
  }
  if (!p.corrections.empty()) {
    std::vector<std::string> cs;
    for (auto& c : p.corrections) cs.push_back(c.from + "\xE2\x86\x92" + c.to);
    p.steps.push_back({"Spell-correct (Levenshtein \xE2\x89\xA4 2 vs vocabulary)", join(cs, ", ")});
  }

  // attribute extraction: one left-to-right scan
  std::set<size_t> used;
  const size_t n = tokens.size();
  for (size_t i = 0; i < n; ++i) {
    const std::string& tk = tokens[i];
    const std::string* nx = i + 1 < n ? &tokens[i + 1] : nullptr;
    const std::string* nx2 = i + 2 < n ? &tokens[i + 2] : nullptr;
    if (auto ty = lookup(TYPE_MAP, tk); ty && !p.has("type")) { set_attr(p, "type", S(*ty)); used.insert(i); continue; }
    if (auto mt = lookup(MATERIAL_MAP, tk); mt && !p.has("material")) { set_attr(p, "material", S(*mt)); used.insert(i); continue; }
    if (auto st = lookup(SUBTYPES, tk); st && !p.has("subtype")) { set_attr(p, "subtype", S(*st)); used.insert(i); continue; }
    if ((tk == "SCH" || tk == "SCHEDULE") && nx) {
      bool word = *nx == "STD" || *nx == "XS" || *nx == "XXS";
      set_attr(p, "schedule", S(word ? *nx : fmt_num(js_number(*nx))));
      used.insert(i); used.insert(i + 1); ++i; continue;
    }
    if ((tk == "CLASS" || tk == "CL") && is_num(nx)) {
      if (nx->find('.') != std::string::npos) set_attr(p, "grade", S(*nx));
      else set_attr(p, "rating", N(js_number(*nx)));
      used.insert(i); used.insert(i + 1); ++i; continue;
    }
    if ((tk == "DN" || tk == "NB" || tk == "NPS") && is_num(nx)) {
      set_attr(p, "sizeMm", N(tk == "NPS" ? nps_to_mm(js_number(*nx)) : js_number(*nx)));
      used.insert(i); used.insert(i + 1); ++i; continue;
    }
    if ((tk == "DIA" || tk == "DIAMETER") && is_num(nx)) {
      const std::string* u = nx2 ? lookup(UNIT, *nx2) : nullptr;
      std::string unit = u ? *u : "MM";
      set_attr(p, "sizeMm", N(unit == "INCH" ? nps_to_mm(js_number(*nx)) : js_number(*nx)));
      used.insert(i); used.insert(i + 1);
      if (u) used.insert(i + 2);
      i += u ? 2 : 1;
      continue;
    }
    const std::string* unx = nx ? lookup(UNIT, *nx) : nullptr;
    if (is_num(&tk) && unx && !p.has("sizeMm")) {
      set_attr(p, "sizeMm", N(*unx == "INCH" ? nps_to_mm(js_number(tk)) : js_number(tk)));
      if (*unx == "INCH") set_attr(p, "sizeInch", N(js_number(tk)));
      used.insert(i); used.insert(i + 1); ++i; continue;
    }
    if (is_num(&tk) && nx && *nx == "DEG") { set_attr(p, "angle", N(js_number(tk))); used.insert(i); used.insert(i + 1); ++i; continue; }
    if ((tk == "90" || tk == "45") && p.has("type") && p.get("type")->str == "ELBOW" && !truthy(p.get("angle"))) {
      set_attr(p, "angle", N(js_number(tk))); used.insert(i); continue;
    }
    auto alias = GRADE_ALIAS.find(tk);
    const std::string& gtk = alias != GRADE_ALIAS.end() ? alias->second : tk;
    if (GRADES.count(gtk) && !p.has("grade")) {
      std::string g = gtk;
      used.insert(i);
      if (nx && *nx == "L") { g += "L"; used.insert(i + 1); ++i; }
      set_attr(p, "grade", S(g));
      continue;
    }
    if (in(NOISE, tk)) used.insert(i);
  }
  // a hex-head screw (ISO 4017) is the fully threaded hex bolt (DIN 933)
  if (p.has("type") && p.get("type")->str == "SCREW" && p.has("subtype") && p.get("subtype")->str == "HEX") set_attr(p, "type", S("BOLT"));
  // on plate and sheet the size in mm is the thickness, not a pipe size
  if (p.has("type") && p.get("type")->str == "PLATE" && p.has("sizeMm")) {
    double thk = p.has("sizeInch") ? std::floor(p.get("sizeInch")->num * 25.4 * 10 + 0.5) / 10 : p.get("sizeMm")->num;
    set_attr(p, "thk", N(thk));
    erase_attr(p, "sizeMm");
    erase_attr(p, "sizeInch");
  }
  if (p.has("grade") && !p.has("material")) {
    auto gm = GRADE_MATERIAL.find(p.get("grade")->str);
    if (gm != GRADE_MATERIAL.end()) { set_attr(p, "material", S(gm->second)); p.material_inferred = true; }
  }
  if (truthy(p.get("sizeMm")) && !truthy(p.get("sizeInch"))) {
    if (auto nps = dn_to_nps(p.get("sizeMm")->num)) set_attr(p, "sizeInch", N(*nps));
  }
  p.tokens = tokens;
  for (size_t i = 0; i < n; ++i) if (!used.count(i)) p.leftovers.push_back(tokens[i]);
  p.canonical = canonical_tokens(p);
  p.canonical_text = join(p.canonical, " ");
  std::vector<std::string> kv;
  for (auto& k : p.attr_order) kv.push_back(k + "=" + p.attrs.at(k).text());
  p.steps.push_back({"Extract attributes", kv.empty() ? "\xE2\x80\x94" : join(kv, ", ")});
  return p;
}

Standard standardize(const Parsed& p) {
  auto g = [&](const char* k) { return p.get(k); };
  std::vector<std::string> parts;
  auto tc = truthy(g("type")) ? TYPE_CODE.find(g("type")->str) : TYPE_CODE.end();
  parts.push_back(tc != TYPE_CODE.end() ? tc->second : "UNK");
  if (truthy(g("subtype"))) {
    std::string ini;
    for (auto& w : split_ws(g("subtype")->str)) ini += w[0];
    parts.push_back(ini);
  }
  if (truthy(g("material")) || truthy(g("grade"))) {
    std::string grade = truthy(g("grade")) ? g("grade")->str : "";
    auto dot = grade.find('.');
    if (dot != std::string::npos) grade.erase(dot, 1);
    parts.push_back((truthy(g("material")) ? g("material")->str : "") + grade);
  }
  if (truthy(g("sizeMm"))) parts.push_back("DN" + g("sizeMm")->text() + (truthy(g("size2Mm")) ? "X" + g("size2Mm")->text() : ""));
  if (truthy(g("thk"))) parts.push_back("T" + g("thk")->text());
  if (truthy(g("thread"))) parts.push_back(g("thread")->str + (truthy(g("length")) ? "X" + g("length")->text() : ""));
  if (truthy(g("partNo"))) parts.push_back(g("partNo")->str);
  if (truthy(g("schedule"))) parts.push_back("S" + g("schedule")->text());
  if (truthy(g("rating"))) parts.push_back("C" + g("rating")->text());
  if (truthy(g("angle"))) parts.push_back(g("angle")->text() + "D");

  std::vector<std::string> d;
  d.push_back(truthy(g("type")) ? g("type")->str : "UNKNOWN ITEM");
  if (truthy(g("subtype"))) d.push_back(g("subtype")->str);
  if (truthy(g("angle"))) d.push_back(g("angle")->text() + " DEG");
  if (truthy(g("material"))) d.push_back(MATERIAL_NAME.at(g("material")->str));
  if (truthy(g("grade"))) d.push_back("GR " + g("grade")->str);
  if (truthy(g("sizeMm"))) d.push_back("DN " + g("sizeMm")->text() + (truthy(g("sizeInch")) ? " (" + fmt_inch(g("sizeInch")->num) + ")" : ""));
  if (truthy(g("size2Mm"))) d.push_back("REDUCED TO DN " + g("size2Mm")->text());
  if (truthy(g("thk"))) d.push_back(g("thk")->text() + " MM THICK");
  if (truthy(g("thread"))) d.push_back(truthy(g("length")) ? g("thread")->str + " x " + g("length")->text() + " MM" : g("thread")->str);
  if (truthy(g("partNo"))) d.push_back(g("partNo")->str);
  if (truthy(g("schedule"))) d.push_back("SCH " + g("schedule")->text());
  if (truthy(g("rating"))) d.push_back("CLASS " + g("rating")->text());
  return {join(parts, "-"), join(d, ", ")};
}

Comparison compare_materials(const Parsed& pa, const Parsed& pb) {
  Comparison c;
  double got = 0, possible = 0;
  bool critical_conflict = false, conflict = false;
  int missing_critical = 0;
  std::set<std::string> dirs;
  for (const auto& sp : ATTR_SPEC) {
    const Value* va = pa.get(sp.key);
    const Value* vb = pb.get(sp.key);
    auto r = compare_attr(sp.key, va, vb);
    if (!r) continue;
    possible += sp.w;
    if (r->status == "equal") got += sp.w;
    else if (r->status == "sub") { got += sp.w * 0.7; dirs.insert(r->dir); }
    else if (r->status == "missing") { got += sp.w * 0.35; if (sp.critical) ++missing_critical; }
    else { conflict = true; if (sp.critical) critical_conflict = true; }
    AttrRow row{sp.key, sp.label, r->status, r->dir, sp.w, sp.critical, std::nullopt, std::nullopt};
    if (va) row.va = *va;
    if (vb) row.vb = *vb;
    c.rows.push_back(row);
  }
  c.attr_score = possible ? got / possible : 0;
  auto nospace = [](std::string s) { s.erase(std::remove(s.begin(), s.end(), ' '), s.end()); return s; };
  c.shingle = shingle_similarity(nospace(pa.canonical_text), nospace(pb.canonical_text), 3);
  c.align = align_tokens(pa.canonical, pb.canonical);
  c.text_score = 0.5 * c.shingle.score + 0.5 * c.align.similarity;
  double score = 0.7 * c.attr_score + 0.3 * c.text_score;
  auto txt = [](const std::optional<Value>& v) { return v ? v->text() : std::string("undefined"); };

  if (critical_conflict) {
    c.verdict = "DIFFERENT";
    for (auto& r : c.rows) if (r.status == "conflict" && r.critical) {
      c.reason = r.label + " differs (" + txt(r.va) + " vs " + txt(r.vb) + ") \xE2\x80\x94 technically different items.";
      break;
    }
    score = std::min(score, 0.45) * 0.8;
  } else if (conflict) {
    c.verdict = "DIFFERENT";
    for (auto& r : c.rows) if (r.status == "conflict") {
      c.reason = r.label + " " + txt(r.va) + " cannot replace " + txt(r.vb) + " (or vice-versa) \xE2\x80\x94 not interchangeable.";
      break;
    }
    score = std::min(score, 0.55);
  } else if (dirs.size() == 2) {
    c.verdict = "DIFFERENT";
    c.reason = "Each item is better on a different attribute \xE2\x80\x94 neither can safely replace the other.";
    score = std::min(score, 0.55);
  } else if (missing_critical > 0 || !truthy(pa.get("type")) || !truthy(pb.get("type"))) {
    c.verdict = "REVIEW";
    std::vector<std::string> m;
    for (auto& r : c.rows) if (r.status == "missing") m.push_back(r.label);
    c.reason = !m.empty() ? "Insufficient data: " + join(m, ", ") + " missing on one side. Send to human review." : "Item type could not be identified.";
  } else if (dirs.size() == 1) {
    c.verdict = "SUBSTITUTE";
    std::string d = *dirs.begin();
    std::vector<std::string> subs;
    for (auto& r : c.rows) if (r.status == "sub")
      subs.push_back(lower(r.label) + " " + (d == "BforA" ? txt(r.vb) + " \xE2\x89\xA5 " + txt(r.va) : txt(r.va) + " \xE2\x89\xA5 " + txt(r.vb)));
    c.reason = std::string(d == "BforA" ? "B can substitute for A" : "A can substitute for B") + " (" + join(subs, "; ") + "), but not the other way round.";
    score = std::min(score, 0.86);
    c.direction = d;
  } else {
    c.verdict = "IDENTICAL";
    c.reason = "All comparable attributes agree after normalisation.";
  }
  c.score = score;
  return c;
}

}  // namespace mm
