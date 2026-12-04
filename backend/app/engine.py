"""Business logic on top of the C++ core: requirement checks, duplicate clusters, CSV import."""
from __future__ import annotations

import csv
import io
import re
import threading
import time
from collections import OrderedDict

import mattermap_core as core


class ParseCache:
    """LRU cache of parsed descriptions — parsing is the expensive step, comparisons are cheap."""

    def __init__(self, size: int = 50_000):
        self.size = size
        self.data: OrderedDict[str, core.Parsed] = OrderedDict()
        self.lock = threading.Lock()

    def get(self, desc: str) -> core.Parsed:
        with self.lock:
            p = self.data.get(desc)
            if p is not None:
                self.data.move_to_end(desc)
                return p
        p = core.parse(desc)
        with self.lock:
            self.data[desc] = p
            if len(self.data) > self.size:
                self.data.popitem(last=False)
        return p


CACHE = ParseCache()


def attr_count(p: core.Parsed) -> int:
    d = p.to_dict()
    return len(d["attrs"]) + (1 if d["material_inferred"] else 0)


def parse_view(text: str) -> dict:
    p = CACHE.get(text)
    d = p.to_dict()
    d["standard"] = core.standardize(p)
    return d


def check_requirement(query: str, items: list[dict]) -> dict:
    """Same result shape as checkRequirement() in src/store.js."""
    t0 = time.perf_counter()
    q = core.parse(query)
    parsed = [CACHE.get(it["desc"]) for it in items]
    res = core.check_requirement(q, parsed)
    qa = q.attrs
    exact, subs, lower, lookalike, review = [], [], [], [], []
    for h in res["hits"]:
        it = items[h["index"]]
        r = {k: h[k] for k in ("verdict", "reason", "score", "direction")}
        row = {"item": it, "r": r}
        v = h["verdict"]
        if v == "IDENTICAL":
            exact.append(row)
        elif v == "SUBSTITUTE":
            (subs if h["direction"] == "BforA" else lower).append(row)
        elif v == "REVIEW" and h["score"] > 0.4:
            review.append(row)
        elif v == "DIFFERENT" and qa.get("sizeMm") and parsed[h["index"]].attrs.get("sizeMm") == qa.get("sizeMm") and h["score"] > 0.3:
            lookalike.append(row)
    by = lambda x: (-x["item"]["qty"], -x["r"]["score"])
    for lst in (exact, subs, lower, review):
        lst.sort(key=by)
    lookalike.sort(key=lambda x: -x["r"]["score"])
    qd = q.to_dict()
    return {
        "q": {"attrs": qd["attrs"], "corrections": qd["corrections"], "canonical": qd["canonical"]},
        "std": core.standardize(q),
        "exact": exact, "subs": subs, "lower": lower,
        "lookalike": lookalike[:6], "review": review[:6],
        "compared": res["compared"],
        "ms": (time.perf_counter() - t0) * 1000,
        "engine": "c++",
    }


CONFIDENT_SCORE = 0.8


def group_confidence(g: list[int], parsed: list) -> dict:
    """Same as groupConfidence() in src/store.js: re-check every pair inside a union–find group."""
    weakest = None
    for x in range(len(g)):
        for y in range(x + 1, len(g)):
            r = core.compare(parsed[g[x]], parsed[g[y]], False)
            bad = r["verdict"] != "IDENTICAL"
            if weakest is None or (bad and not weakest["bad"]) or (bad == weakest["bad"] and r["score"] < weakest["score"]):
                weakest = {"a": x, "b": y, "score": r["score"], "verdict": r["verdict"], "bad": bad}
    return {
        "confident": (not weakest["bad"]) and weakest["score"] >= CONFIDENT_SCORE,
        "minScore": weakest["score"],
        "weakest": {"a": weakest["a"], "b": weakest["b"], "verdict": weakest["verdict"]},
    }


def analyze_duplicates(items: list[dict]) -> dict:
    """Same result shape as analyzeDuplicates() in src/store.js."""
    parsed = [CACHE.get(it["desc"]) for it in items]
    r = core.find_duplicates(parsed)
    clusters = []
    for g in r["groups"]:
        if len(g) < 2:
            continue
        members = [items[i] for i in g]
        best = g[0]
        for b in g[1:]:
            if attr_count(parsed[b]) > attr_count(parsed[best]):
                best = b
        std = core.standardize(parsed[best])
        plants = list(dict.fromkeys(m["plant"] for m in members))
        clusters.append({
            "key": std["code"] + "|" + ",".join(sorted(m["id"] for m in members)),
            "std": std,
            "members": members,
            "value": sum(m["qty"] * m["price"] for m in members),
            "plants": plants,
            "qty": sum(m["qty"] for m in members),
            **group_confidence(g, parsed),
        })
    clusters.sort(key=lambda c: -c["value"])
    return {
        "clusters": clusters,
        "uniques": len(r["groups"]),
        "comps": r["comparisons"],
        "naive": r["naive_comparisons"],
        "sortComps": r["sort_comparisons"],
    }


# ---------- CSV import (same column detection as importText() in src/store.js) ----------
DESC_STRONG = re.compile(r"desc|short.?text|long.?text|specification|item.?name", re.I)
DESC_WEAK = re.compile(r"material|name", re.I)
IDLIKE = re.compile(r"code|\bid\b|number|\bno\b|sku", re.I)
COLS = {
    "desc": re.compile(r"desc|material|item.?name|short.?text|specification|name", re.I),
    "qty": re.compile(r"qty|quant|stock|on.?hand|balance", re.I),
    "price": re.compile(r"price|rate|cost|value", re.I),
    "plant": re.compile(r"plant|location|store|site|warehouse|unit", re.I),
    "id": re.compile(r"code|id|number|no\b|sku|part", re.I),
    "unit": re.compile(r"uom|unit.?of|^unit$", re.I),
}


def _num(v) -> float:
    s = re.sub(r"[^\d.-]", "", str(v or ""))
    try:
        return float(s)
    except ValueError:
        return 0.0


def import_text(text: str) -> tuple[list[dict], dict | None]:
    text = text.strip().lstrip("﻿")
    if not text:
        return [], None
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    rows = [r for r in csv.reader(io.StringIO(text), dialect) if any(c.strip() for c in r)]
    if not rows:
        return [], None
    head = [h.strip() for h in rows[0]]
    desc_col = next((i for i, h in enumerate(head) if DESC_STRONG.search(h)), None)
    if desc_col is None:
        desc_col = next((i for i, h in enumerate(head) if DESC_WEAK.search(h) and not IDLIKE.search(h)), None)
    has_header = desc_col is not None and len(rows) > 1
    mapping: dict[str, int] = {}
    if has_header:
        mapping["desc"] = desc_col
        taken: set[int] = {desc_col}
        for k in ("qty", "price", "unit", "plant", "id"):
            for i, h in enumerate(head):
                if i not in taken and COLS[k].search(h):
                    mapping[k] = i
                    taken.add(i)
                    break
    else:
        mapping["desc"] = 0
    body = rows[1:] if has_header else rows
    cell = lambda r, k: r[mapping[k]].strip() if k in mapping and mapping[k] < len(r) else ""
    items = []
    for i, r in enumerate(body):
        desc = cell(r, "desc")
        if not desc:
            continue
        items.append({
            "id": cell(r, "id") or f"ITEM-{i + 1:05d}",
            "desc": desc,
            "qty": _num(cell(r, "qty")) if "qty" in mapping else 0,
            "price": _num(cell(r, "price")) if "price" in mapping else 0,
            "unit": cell(r, "unit") or "EA",
            "plant": cell(r, "plant") or "MAIN",
        })
    info = {"hasHeader": has_header, "columns": {k: (head[v] if has_header else f"column {v + 1}") for k, v in mapping.items()}}
    return items, info
