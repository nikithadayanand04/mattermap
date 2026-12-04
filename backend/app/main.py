"""MATTERMAP API — FastAPI server over the C++ core. Also serves the built website.

Run:  uvicorn app.main:app --port 8000      (from backend/)
Docs: http://localhost:8000/docs
"""
from __future__ import annotations

import os
import threading
import time
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import mattermap_core as core

from . import engine
from .db import Database

app = FastAPI(
    title="MATTERMAP API",
    version="1.0.0",
    description="Material matching and code harmonisation across plants. Matching runs in a C++ core (pybind11).",
)
origins = [o for o in os.environ.get("MATTERMAP_CORS", "").split(",") if o]
if origins:
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"])

db = Database()  # path from MATTERMAP_DB, default backend/data/mattermap.db
_dup_cache: dict = {"version": -1, "result": None}
_dup_lock = threading.Lock()
MAX_ITEMS = 200_000


def duplicates():
    with _dup_lock:
        if _dup_cache["version"] != db.version or _dup_cache["result"] is None:
            _dup_cache["result"] = engine.analyze_duplicates(db.items())
            _dup_cache["version"] = db.version
        return _dup_cache["result"]


# ---------- models ----------
class Item(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    desc: str = Field(min_length=1, max_length=500)
    plant: str = Field(default="MAIN", max_length=60)
    qty: float = 0
    unit: str = Field(default="EA", max_length=20)
    price: float = 0


class Inventory(BaseModel):
    items: list[Item] = Field(max_length=MAX_ITEMS)
    source: str = Field(default="upload", max_length=200)


class Text(BaseModel):
    text: str = Field(max_length=500)


class Pair(BaseModel):
    a: str = Field(max_length=500)
    b: str = Field(max_length=500)


class CheckReq(BaseModel):
    query: str = Field(max_length=500)
    log: bool = False


class Decision(BaseModel):
    decision: Optional[Literal["merged", "split"]] = None


class BulkDecision(BaseModel):
    keys: list[str] = Field(max_length=100_000)
    decision: Optional[Literal["merged", "split"]] = None


class MatchReq(BaseModel):
    left: list[str] = Field(max_length=300)
    right: list[str] = Field(max_length=300)


class ImportText(BaseModel):
    text: str = Field(max_length=50_000_000)
    source: str = "pasted data"


class SearchReq(BaseModel):
    text: str = Field(max_length=100_000)
    pattern: str = Field(max_length=500)


# ---------- routes ----------
@app.get("/api/health")
def health():
    return {"ok": True, "engine": "c++", "core": core.__doc__, "items": db.count(), "source": db.source()}


@app.get("/api/inventory")
def get_inventory():
    return {"items": db.items(), "source": db.source()}


@app.put("/api/inventory")
def put_inventory(inv: Inventory):
    db.replace_items([i.model_dump() for i in inv.items], inv.source)
    return {"loaded": len(inv.items)}


@app.post("/api/inventory/import")
async def import_inventory(file: UploadFile = File(...)):
    raw = await file.read()
    if len(raw) > 50 * 1024 * 1024:
        raise HTTPException(413, "File larger than 50 MB")
    text = raw.decode("utf-8-sig", errors="replace")
    items, mapping = engine.import_text(text)
    if not items:
        raise HTTPException(400, "No rows with a description found")
    db.replace_items(items[:MAX_ITEMS], file.filename or "upload")
    return {"loaded": min(len(items), MAX_ITEMS), "mapping": mapping}


@app.post("/api/inventory/import-text")
def import_inventory_text(body: ImportText):
    items, mapping = engine.import_text(body.text)
    if not items:
        raise HTTPException(400, "No rows with a description found")
    db.replace_items(items[:MAX_ITEMS], body.source)
    return {"loaded": min(len(items), MAX_ITEMS), "mapping": mapping}


@app.post("/api/inventory/items", status_code=201)
def add_item(item: Item):
    try:
        db.add_item(item.model_dump())
    except Exception as e:  # unique constraint
        raise HTTPException(409, f"Item {item.id} already exists") from e
    return item


@app.delete("/api/inventory/items/{item_id}")
def delete_item(item_id: str):
    if not db.remove_item(item_id):
        raise HTTPException(404, "No such item")
    return {"deleted": item_id}


@app.post("/api/inventory/reset-sample")
def reset_sample():
    db.load_sample()
    return {"loaded": db.count()}


@app.post("/api/check")
def check(req: CheckReq):
    res = engine.check_requirement(req.query, db.items())
    if req.log and res["q"]["attrs"].get("type"):
        db.log_check(req.query.strip(), res["std"]["code"], sum(r["item"]["qty"] for r in res["exact"]))
    return res


@app.get("/api/duplicates")
def get_duplicates():
    return duplicates()


@app.get("/api/decisions")
def get_decisions():
    return db.decisions()


@app.post("/api/decisions/bulk")
def bulk_decision(d: BulkDecision):
    db.decide_many(d.keys, d.decision)
    return {"count": len(d.keys), "decision": d.decision}


@app.put("/api/decisions/{key:path}")
def put_decision(key: str, d: Decision):
    db.decide(key, d.decision)
    return {"key": key, "decision": d.decision}


@app.get("/api/history")
def get_history():
    return db.history()


@app.delete("/api/history")
def clear_history():
    db.clear_history()
    return {"cleared": True}


@app.get("/api/export/mapping.csv", response_class=PlainTextResponse)
def export_mapping():
    dec = db.decisions()
    lines = [["old_item_code", "plant", "old_description", "new_standard_code", "new_standard_description", "qty"]]
    for c in duplicates()["clusters"]:
        if dec.get(c["key"]) == "merged":
            for m in c["members"]:
                lines.append([m["id"], m["plant"], m["desc"], c["std"]["code"], c["std"]["description"], m["qty"]])
    esc = lambda v: '"' + str(v).replace('"', '""') + '"'
    body = "\n".join(",".join(esc(v) for v in row) for row in lines)
    return PlainTextResponse(body, media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="mattermap-code-mapping.csv"'})


# ---------- engine endpoints (for integration and for the Engine pages) ----------
@app.post("/api/parse")
def parse(t: Text):
    return engine.parse_view(t.text)


@app.post("/api/compare")
def compare(p: Pair):
    a, b = engine.CACHE.get(p.a), engine.CACHE.get(p.b)
    r = core.compare(a, b, True)
    r["a"] = engine.parse_view(p.a)
    r["b"] = engine.parse_view(p.b)
    return r


@app.post("/api/match")
def match(req: MatchReq):
    L = [engine.CACHE.get(x) for x in req.left]
    R = [engine.CACHE.get(x) for x in req.right]
    t0 = time.perf_counter()
    W = [[core.compare(a, b, False)["score"] for b in R] for a in L]
    return {"weights": W, "hungarian": core.hungarian_max(W), "greedy": core.greedy_match(W), "ms": (time.perf_counter() - t0) * 1000}


@app.post("/api/search")
def search(req: SearchReq):
    t, p = req.text.upper(), req.pattern.upper()
    return {"kmp": core.kmp_search(t, p), "naive": core.naive_search(t, p)}


# ---------- website ----------
DIST = Path(os.environ.get("MATTERMAP_DIST", Path(__file__).resolve().parents[2] / "dist"))
if (DIST / "index.html").exists():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="site")
else:
    @app.get("/", response_class=HTMLResponse)
    def no_site(request: Request):
        return "<h1>MATTERMAP API</h1><p>The website is not built yet. Run <code>npm run build</code> in the project root, or open <a href='/docs'>/docs</a>.</p>"
