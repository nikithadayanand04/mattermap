"""Correctness of the C++ algorithms against brute-force references."""
import itertools
import random

import mattermap_core as core


def test_kmp_equals_naive_and_finds_overlaps():
    rnd = random.Random(1)
    for _ in range(300):
        text = "".join(rnd.choice("AB") for _ in range(rnd.randint(0, 40)))
        pat = "".join(rnd.choice("AB") for _ in range(rnd.randint(1, 5)))
        expected = [i for i in range(len(text) - len(pat) + 1) if text[i:i + len(pat)] == pat]
        assert core.kmp_search(text, pat)["matches"] == expected
        assert core.naive_search(text, pat)["matches"] == expected
    assert core.kmp_search("AAAA", "AA")["matches"] == [0, 1, 2]


def test_kmp_is_linear():
    text, pat = "A" * 5000, "A" * 50 + "B"
    assert core.kmp_search(text, pat)["comparisons"] <= 2 * len(text)
    assert core.naive_search(text, pat)["comparisons"] > 50 * (len(text) - 51)


def test_prefix_function():
    assert core.prefix_function("ABABCABAB") == [0, 0, 1, 2, 0, 1, 2, 3, 4]


def test_rolling_hash_equals_direct_hash():
    for g in core.rolling_hashes("STAINLESSSTEEL", 3):
        h = 0
        for ch in g["gram"]:
            h = (h * 257 + ord(ch)) % 1_000_000_007
        assert g["hash"] == h


def test_levenshtein():
    assert core.levenshtein("STAINLES", "STAINLESS") == 1
    assert core.levenshtein("KITTEN", "SITTING") == 3
    assert core.levenshtein("", "ABC") == 3


def test_hungarian_is_optimal_and_beats_or_ties_greedy():
    rnd = random.Random(7)
    for _ in range(150):
        n, m = rnd.randint(1, 6), rnd.randint(1, 6)
        w = [[round(rnd.random(), 3) for _ in range(m)] for _ in range(n)]
        k = min(n, m)
        # brute force over all injective assignments of the smaller side
        if n <= m:
            best = max(sum(w[i][p[i]] for i in range(n)) for p in itertools.permutations(range(m), n))
        else:
            best = max(sum(w[p[j]][j] for j in range(m)) for p in itertools.permutations(range(n), m))
        h = core.hungarian_max(w)
        g = core.greedy_match(w)
        assert abs(h["total"] - best) < 1e-9
        assert g["total"] <= h["total"] + 1e-9
        assert len({i for i, _ in h["pairs"]}) == len(h["pairs"]) == k


def test_greedy_can_be_suboptimal():
    w = [[0.9, 0.8], [0.8, 0.1]]
    assert core.greedy_match(w)["total"] < core.hungarian_max(w)["total"]


def test_heap_pops_in_descending_order():
    rnd = random.Random(3)
    h = core.MaxHeap()
    vals = [rnd.random() for _ in range(200)]
    for i, v in enumerate(vals):
        h.push(v, i)
    out = []
    while len(h):
        (p, _), _trace = h.pop()
        out.append(p)
    assert out == sorted(vals, reverse=True)
    assert h.pop()[0] is None


def test_union_find_groups():
    uf = core.UnionFind(6)
    uf.union(0, 3); uf.union(3, 5); uf.union(1, 2)
    assert uf.groups() == [[0, 3, 5], [1, 2], [4]]


def test_merge_sort_is_stable_and_n_log_n():
    keys = ["B", "A", "B", "A", "C"]
    order, comps = core.merge_sort_keys(keys)
    assert order == [1, 3, 0, 2, 4]
    keys = [str(random.Random(2).random()) for _ in range(1024)]
    order, comps = core.merge_sort_keys(keys)
    assert [keys[i] for i in order] == sorted(keys)
    assert comps <= 1024 * 10


def test_duplicates_match_all_pairs_union():
    items = [core.parse(t) for t in [
        "SS PIPE 304 2 INCH", "PIPE, SS304, DIA 50 MM", "Stainless Steel Pipe, Grade 304, 50mm",
        "GI PIPE 15 NB", "PIPE GALVANISED 15 MM", "BALL BRG 6205 2RS", "BRG BALL 6205 ZZ",
    ]]
    r = core.find_duplicates(items)
    groups = sorted(sorted(g) for g in r["groups"])
    assert groups == [[0, 1, 2], [3, 4], [5], [6]]
    assert r["comparisons"] < r["naive_comparisons"]
