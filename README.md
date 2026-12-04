# MATTERMAP — Intelligent Material Matching System

Advanced Algorithms EL project based on **SIH26099** (AI-driven standardisation and harmonisation of
material codes across CPSEs).

## Run

One command builds the C++ core, builds the website and starts the server (needs Python 3.10+, Node 18+, a C++17 compiler):

```bash
./run.sh          # → http://localhost:8000   (API docs at /docs)
```

Or with Docker (no local toolchain needed):

```bash
docker build -t mattermap . && docker run -p 8000:8000 -v mattermap-data:/app/backend/data mattermap
```

For development, run the API and the website separately (the website proxies `/api` to port 8000):

```bash
npm run dev:api   # FastAPI + C++ core on :8000, reloads on change
npm run dev       # website on :5173
npm test          # 293 backend tests, incl. C++ ↔ JavaScript parity
```

If the server isn't reachable, the website falls back to the JavaScript engine and keeps data in
the browser (localStorage). The footer shows which engine is active.

## Architecture

```
React website (src/)  ──/api──▶  FastAPI (backend/app)  ──pybind11──▶  C++ core (backend/core)
      │                              │
      └─ fallback: same algorithms   └─ SQLite: inventory, decisions, check history
         in JavaScript (src/algo)
```

| Layer | Files | Role |
|---|---|---|
| C++ core | `backend/core/strings.cpp` | KMP, naive search, Rabin–Karp rolling hash, Levenshtein, token-alignment DP |
| | `backend/core/material.cpp` | normaliser, attribute extractor, substitution rules, verdict engine, standard codes |
| | `backend/core/algorithms.cpp` | Hungarian O(n³), greedy, union–find, max-heap, merge sort, blocking duplicate detection, requirement check |
| | `backend/core/bindings.cpp` | pybind11 module `mattermap_core` |
| API | `backend/app/main.py` | REST endpoints, serves the built website |
| | `backend/app/engine.py` | check / duplicate logic, LRU parse cache, CSV import with column detection |
| | `backend/app/db.py` | SQLite persistence (path: `MATTERMAP_DB`, default `backend/data/mattermap.db`) |
| Tests | `backend/tests/` | parity with the JS engine (263 parses, 1,200 comparisons, store-level checks), brute-force algorithm checks, API tests |

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | status, engine, item count |
| GET / PUT | `/api/inventory` | read / replace the inventory |
| POST | `/api/inventory/import` | upload a CSV (multipart `file`); columns auto-detected |
| POST | `/api/inventory/import-text` | same, from pasted text |
| POST / DELETE | `/api/inventory/items[/{id}]` | add / remove one item |
| POST | `/api/inventory/reset-sample` | restore sample data |
| POST | `/api/check` | `{query, log?}` → exact matches, substitutes, look-alikes, standard code |
| GET | `/api/duplicates` | duplicate clusters ranked by stock value |
| GET / PUT | `/api/decisions[/{key}]` | merge / keep-separate decisions |
| GET | `/api/export/mapping.csv` | old code → standard code mapping for merged groups |
| GET / DELETE | `/api/history` | recent checks |
| POST | `/api/parse`, `/api/compare`, `/api/match`, `/api/search` | engine internals (normalise, compare two records, Hungarian vs greedy, KMP vs naive) |

Interactive docs: `http://localhost:8000/docs`.

If you change `src/algo/*.js`, mirror the change in `backend/core/*.cpp`, then run
`npm run fixtures && npm test` to confirm both engines still agree.

## What it does

Stores and procurement teams buy parts they already own, because the same item sits in the ERP
under many descriptions (`SS PIPE 304 2"`, `Stainless Pipe Gr 304 50mm`, `PIPE SS304 DIA 50 MM`).
Mattermap solves that in the browser:

| Page | For whom | What it does |
|---|---|---|
| **Check stock** | Anyone raising a purchase requisition | Type a requirement in any style. As you type, it shows exact matches on the shelf (at your plant or a sister plant), higher-spec substitutes that can replace it, and look-alikes that must not be used. It gives a buy / don't-buy decision and the standard code to use. |
| **Clean up** | Master-data team | Every material held under more than one code, ranked by stock value. Merge or keep each group separate, then export an old-code → new-code mapping CSV. |
| **Inventory** | Everyone | Load your own CSV export (columns are detected automatically), search, and see the standard code for every row. |
| **Engine** | Examiners / developers | Step-by-step visualisations: alignment DP, Rabin–Karp, KMP, Hungarian vs greedy, union–find graph, heap queue, live complexity benchmark. |

With the server, all plants share one inventory stored in SQLite on your own machine or network. Without it, data stays in the browser.

## Code layout

```
src/algo/strings.js     KMP, naive search, Rabin–Karp rolling hash, Levenshtein, token alignment DP
src/algo/material.js    normaliser, attribute extractor, substitution rules, verdict engine, code generator
src/algo/matching.js    Hungarian algorithm, greedy matching
src/algo/structures.js  MaxHeap, UnionFind, merge sort, BFS
src/algo/generate.js    synthetic catalog generator + benchmark
src/data/catalogs.js    sample catalogs from three fictional plants
src/data/inventory.js   sample inventory with quantities and illustrative prices
src/store.js            browser store, real-time requirement check, duplicate analysis, CSV import/export
src/pages/*.jsx         one file per page
```

`src/algo/*` (JavaScript) and `backend/core/*` (C++) implement the same engine; the parity tests keep them identical.

## Verdict rules

- **Different**: a critical attribute conflicts (type, material, size, sub-type, part no, thread…),
  or a grade can't replace the other, or each item is better on a different attribute.
- **Substitute**: everything matches except attributes where one side is a safe upgrade
  (316 ≥ 304, 316L ≥ 304L, SCH 80 ≥ SCH 40, Class 300 ≥ 150, bolt 10.9 ≥ 8.8). The upgrade only works one way.
- **Needs review**: a critical attribute is missing on one side.
- **Identical**: all comparable attributes agree after normalisation.

## Visual assets

See [HIGGSFIELD.md](HIGGSFIELD.md) for the Higgsfield prompt and file name for the hero.
