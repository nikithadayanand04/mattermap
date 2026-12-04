"""The C++ core must give exactly the same answers as the JavaScript engine in the website."""
import json
import math
from pathlib import Path

import pytest

import mattermap_core as core

FIX = json.loads((Path(__file__).parent / "fixtures" / "parity.json").read_text())


def norm(v):
    # JSON numbers from JS (50) and from Python (50 / 50.0) compare equal
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else v


@pytest.mark.parametrize("case", FIX["parse"], ids=lambda c: c["raw"][:40] or "<empty>")
def test_parse_matches_js(case):
    p = core.parse(case["raw"])
    d = p.to_dict()
    js_attrs = {k: norm(v) for k, v in case["attrs"].items() if k != "materialInferred"}
    assert {k: norm(v) for k, v in d["attrs"].items()} == js_attrs
    assert list(d["attrs"].keys()) == [k for k in case["attrs"] if k != "materialInferred"], "attribute order"
    assert d["material_inferred"] == bool(case["attrs"].get("materialInferred"))
    assert d["tokens"] == case["tokens"]
    assert d["canonical"] == case["canonical"]
    assert d["corrections"] == case["corrections"]
    assert d["steps"] == case["steps"]
    s = core.standardize(p)
    assert s["code"] == case["code"]
    assert s["description"] == case["description"]


def test_compare_matches_js():
    cache = {}
    get = lambda t: cache.setdefault(t, core.parse(t))
    mismatches = []
    for c in FIX["pairs"]:
        r = core.compare(get(c["a"]), get(c["b"]))
        ok = (
            r["verdict"] == c["verdict"]
            and r["reason"] == c["reason"]
            and math.isclose(r["score"], c["score"], abs_tol=1e-12)
            and r["direction"] == c["direction"]
            and r["align"]["dist"] == c["dist"]
            and r["shingle"]["shared"] == c["shared"]
        )
        if not ok:
            mismatches.append((c["a"], c["b"], c["verdict"], r["verdict"], c["reason"], r["reason"]))
    assert not mismatches, f"{len(mismatches)} of {len(FIX['pairs'])} differ, first: {mismatches[:3]}"
