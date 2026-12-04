"""API tests. Each test gets a fresh SQLite database seeded with the sample inventory."""
import importlib
import json
import math
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

STORE = json.loads((Path(__file__).parent / "fixtures" / "store.json").read_text())


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("MATTERMAP_DB", str(tmp_path / "test.db"))
    import app.db
    import app.main
    importlib.reload(app.db)
    importlib.reload(app.main)
    return TestClient(app.main.app)


def ids(rows):
    return [r["item"]["id"] for r in rows]


def test_health_reports_cpp_engine(client):
    h = client.get("/api/health").json()
    assert h["ok"] and h["engine"] == "c++" and h["items"] == 193 and h["source"] == "sample"


@pytest.mark.parametrize("case", STORE["checks"], ids=lambda c: c["q"])
def test_check_matches_website(client, case):
    r = client.post("/api/check", json={"query": case["q"]}).json()
    assert r["std"]["code"] == case["code"]
    assert r["compared"] == case["compared"]
    for group in ("exact", "subs", "lower", "lookalike", "review"):
        assert ids(r[group]) == case[group], group


def test_duplicates_match_website(client):
    d = client.get("/api/duplicates").json()
    ref = STORE["dups"]
    assert d["uniques"] == ref["uniques"]
    assert d["comps"] == ref["comps"]
    assert d["sortComps"] == ref["sortComps"]
    assert [c["key"] for c in d["clusters"]] == [c["key"] for c in ref["clusters"]]
    assert all(math.isclose(a["value"], b["value"]) for a, b in zip(d["clusters"], ref["clusters"]))
    assert [c["confident"] for c in d["clusters"]] == [c["confident"] for c in ref["clusters"]]
    assert [c["weakest"] for c in d["clusters"]] == [c["weakest"] for c in ref["clusters"]]
    assert all(math.isclose(a["minScore"], b["minScore"], rel_tol=1e-9) for a, b in zip(d["clusters"], ref["clusters"]))


def test_decisions_and_mapping_export(client):
    top = client.get("/api/duplicates").json()["clusters"][0]
    assert client.put(f"/api/decisions/{top['key']}", json={"decision": "merged"}).status_code == 200
    assert client.get("/api/decisions").json() == {top["key"]: "merged"}
    csv = client.get("/api/export/mapping.csv").text.splitlines()
    assert len(csv) == 1 + len(top["members"])
    assert top["std"]["code"] in csv[1]
    client.put(f"/api/decisions/{top['key']}", json={"decision": None})
    assert client.get("/api/decisions").json() == {}


def test_csv_import_detects_columns(client):
    text = 'Material Code,Short Text,Plant,Stock Qty,UoM,Rate\nX1,"SS PIPE 304 2"" SCH 40",P1,10,M,2000\nX2,PIPE SS304 DIA 50 MM SCH40,P2,5,M,2100\n'
    r = client.post("/api/inventory/import", files={"file": ("stores.csv", text, "text/csv")}).json()
    assert r["loaded"] == 2
    assert r["mapping"]["columns"] == {"desc": "Short Text", "qty": "Stock Qty", "price": "Rate", "unit": "UoM", "plant": "Plant", "id": "Material Code"}
    inv = client.get("/api/inventory").json()
    assert inv["source"] == "stores.csv"
    assert inv["items"][0] == {"id": "X1", "desc": 'SS PIPE 304 2" SCH 40', "plant": "P1", "qty": 10, "unit": "M", "price": 2000}
    d = client.get("/api/duplicates").json()
    assert len(d["clusters"]) == 1 and d["clusters"][0]["value"] == 10 * 2000 + 5 * 2100


def test_plain_list_import_and_item_crud(client):
    r = client.post("/api/inventory/import-text", json={"text": "GATE VALVE CS 2 INCH 150#\nBALL BRG 6205 2RS"}).json()
    assert r["loaded"] == 2 and r["mapping"]["hasHeader"] is False
    assert client.post("/api/inventory/items", json={"id": "N1", "desc": "HEX BOLT M16X80 GR 8.8", "qty": 100}).status_code == 201
    assert client.post("/api/inventory/items", json={"id": "N1", "desc": "dup"}).status_code == 409
    assert client.delete("/api/inventory/items/N1").status_code == 200
    assert client.delete("/api/inventory/items/N1").status_code == 404
    assert client.post("/api/inventory/reset-sample").json()["loaded"] == 193


def test_history_logging(client):
    client.post("/api/check", json={"query": "2 inch SS 304 pipe sch 40", "log": True})
    client.post("/api/check", json={"query": "not a material", "log": True})  # no item type → not logged
    h = client.get("/api/history").json()
    assert [x["q"] for x in h] == ["2 inch SS 304 pipe sch 40"]
    client.delete("/api/history")
    assert client.get("/api/history").json() == []


def test_engine_endpoints(client):
    c = client.post("/api/compare", json={"a": "SS PIPE 304 2 INCH", "b": "PIPE, SS304, DIA 50 MM"}).json()
    assert c["verdict"] == "IDENTICAL" and c["a"]["standard"]["code"] == "PIP-SS304-DN50"
    m = client.post("/api/match", json={"left": ["SS PIPE 304 2 INCH", "GI PIPE 15 NB"], "right": ["PIPE GALVANISED 15 MM", "PIPE, SS304, DIA 50 MM"]}).json()
    assert sorted(map(tuple, m["hungarian"]["pairs"])) == [(0, 1), (1, 0)]
    s = client.post("/api/search", json={"text": "ss pipe ss", "pattern": "ss"}).json()
    assert s["kmp"]["matches"] == [0, 8]


def test_validation(client):
    assert client.post("/api/check", json={"query": "x" * 600}).status_code == 422
    assert client.put("/api/decisions/abc", json={"decision": "maybe"}).status_code == 422


def test_merge_all_confident_groups_in_one_request(client):
    clusters = client.get("/api/duplicates").json()["clusters"]
    confident = [c["key"] for c in clusters if c["confident"]]
    unsure = [c for c in clusters if not c["confident"]]
    assert confident and unsure  # the sample has both kinds
    # a chained group (two members that differ when compared directly) is never confident
    assert any(c["weakest"]["verdict"] != "IDENTICAL" for c in unsure)
    r = client.post("/api/decisions/bulk", json={"keys": confident, "decision": "merged"})
    assert r.status_code == 200 and r.json()["count"] == len(confident)
    dec = client.get("/api/decisions").json()
    assert set(dec) == set(confident) and set(dec.values()) == {"merged"}
    client.post("/api/decisions/bulk", json={"keys": confident, "decision": None})  # undo
    assert client.get("/api/decisions").json() == {}
    assert client.post("/api/decisions/bulk", json={"keys": ["x"], "decision": "maybe"}).status_code == 422
