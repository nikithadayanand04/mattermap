"""SQLite persistence: inventory items, clean-up decisions and recent checks."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("MATTERMAP_DB", APP_DIR.parent / "data" / "mattermap.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS items (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT UNIQUE NOT NULL,
  desc TEXT NOT NULL,
  plant TEXT NOT NULL DEFAULT 'MAIN',
  qty REAL NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'EA',
  price REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS decisions (
  cluster_key TEXT PRIMARY KEY,
  decision TEXT NOT NULL CHECK (decision IN ('merged', 'split')),
  decided_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS checks (
  q TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  found REAL NOT NULL,
  at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
"""


def _num(v):
    return int(v) if float(v).is_integer() else float(v)


class Database:
    def __init__(self, path: Path | str = DB_PATH):
        self.path = Path(path)
        if str(self.path) != ":memory:":
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(self.path), check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.lock = threading.RLock()  # one connection shared by worker threads: serialise every use
        self.version = 0  # bumped on every inventory change; used to invalidate caches
        with self.lock:
            self.conn.executescript(SCHEMA)
            self.conn.commit()
        if self.count() == 0 and self.get_meta("initialised") is None:
            self.load_sample()

    # ---------- meta ----------
    def get_meta(self, k):
        with self.lock:
            return self._get_meta(k)

    def _get_meta(self, k):
        r = self.conn.execute("SELECT v FROM meta WHERE k=?", (k,)).fetchone()
        return r["v"] if r else None

    def set_meta(self, k, v):
        self.conn.execute("INSERT INTO meta(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, v))

    # ---------- inventory ----------
    def count(self) -> int:
        with self.lock:
            return self.conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]

    def items(self) -> list[dict]:
        with self.lock:
            rows = self.conn.execute("SELECT id, desc, plant, qty, unit, price FROM items ORDER BY seq").fetchall()
        return [{"id": r["id"], "desc": r["desc"], "plant": r["plant"], "qty": _num(r["qty"]), "unit": r["unit"], "price": _num(r["price"])} for r in rows]

    def source(self) -> str:
        return self.get_meta("source") or "sample"

    def replace_items(self, items: list[dict], source: str):
        with self.lock:
            self.conn.execute("DELETE FROM items")
            self.conn.execute("DELETE FROM decisions")
            seen = set()
            for it in items:
                iid = str(it["id"])
                while iid in seen:  # keep ids unique even if the CSV repeats them
                    iid += "*"
                seen.add(iid)
                self.conn.execute(
                    "INSERT INTO items(id, desc, plant, qty, unit, price) VALUES(?,?,?,?,?,?)",
                    (iid, it["desc"], it.get("plant") or "MAIN", float(it.get("qty") or 0), it.get("unit") or "EA", float(it.get("price") or 0)),
                )
            self.set_meta("source", source)
            self.set_meta("initialised", "1")
            self.conn.commit()
            self.version += 1

    def add_item(self, it: dict):
        with self.lock:
            self.conn.execute(
                "INSERT INTO items(id, desc, plant, qty, unit, price) VALUES(?,?,?,?,?,?)",
                (it["id"], it["desc"], it.get("plant") or "MAIN", float(it.get("qty") or 0), it.get("unit") or "EA", float(it.get("price") or 0)),
            )
            self.conn.commit()
            self.version += 1

    def remove_item(self, iid: str) -> bool:
        with self.lock:
            cur = self.conn.execute("DELETE FROM items WHERE id=?", (iid,))
            self.conn.commit()
            self.version += 1
            return cur.rowcount > 0

    def load_sample(self):
        data = json.loads((APP_DIR / "sample_inventory.json").read_text())
        self.replace_items(data["items"], "sample")

    # ---------- decisions ----------
    def decisions(self) -> dict[str, str]:
        with self.lock:
            rows = self.conn.execute("SELECT cluster_key, decision FROM decisions").fetchall()
        return {r["cluster_key"]: r["decision"] for r in rows}

    def decide(self, key: str, decision: str | None):
        with self.lock:
            if decision is None:
                self.conn.execute("DELETE FROM decisions WHERE cluster_key=?", (key,))
            else:
                self.conn.execute(
                    "INSERT INTO decisions(cluster_key, decision, decided_at) VALUES(?,?,?) "
                    "ON CONFLICT(cluster_key) DO UPDATE SET decision=excluded.decision, decided_at=excluded.decided_at",
                    (key, decision, time.time()),
                )
            self.conn.commit()

    def decide_many(self, keys: list[str], decision: str | None):
        with self.lock:  # one transaction for the whole batch
            if decision is None:
                self.conn.executemany("DELETE FROM decisions WHERE cluster_key=?", [(k,) for k in keys])
            else:
                now = time.time()
                self.conn.executemany(
                    "INSERT INTO decisions(cluster_key, decision, decided_at) VALUES(?,?,?) "
                    "ON CONFLICT(cluster_key) DO UPDATE SET decision=excluded.decision, decided_at=excluded.decided_at",
                    [(k, decision, now) for k in keys],
                )
            self.conn.commit()

    # ---------- recent checks ----------
    def history(self, limit: int = 12) -> list[dict]:
        with self.lock:
            rows = self.conn.execute("SELECT q, code, found FROM checks ORDER BY at DESC LIMIT ?", (limit,)).fetchall()
        return [{"q": r["q"], "code": r["code"], "found": _num(r["found"])} for r in rows]

    def log_check(self, q: str, code: str, found: float):
        with self.lock:
            self.conn.execute(
                "INSERT INTO checks(q, code, found, at) VALUES(?,?,?,?) ON CONFLICT(q) DO UPDATE SET code=excluded.code, found=excluded.found, at=excluded.at",
                (q, code, found, time.time()),
            )
            self.conn.execute("DELETE FROM checks WHERE q NOT IN (SELECT q FROM checks ORDER BY at DESC LIMIT 50)")
            self.conn.commit()

    def clear_history(self):
        with self.lock:
            self.conn.execute("DELETE FROM checks")
            self.conn.commit()
