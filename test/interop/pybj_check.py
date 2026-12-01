"""Interoperability of bjd (JavaScript) with pybj (https://github.com/NeuroJSON/pybj).

    python3 pybj_check.py write <dir>   pybj writes <dir>/py/<case>.bjd and <case>.py.json
    python3 pybj_check.py check <dir>   pybj reads <dir>/js/*.bjd (written by gen.js) and compares
                                        with <case>.json; compares <dir>/py/<case>.js.json (read.js)
                                        with <case>.py.json; and the bytes of the JSON-like cases
                                        with pybj's dumpb

Set PYBJ to a pybj checkout to test it instead of the installed bjdata module.
"""
import json
import math
import os
import sys
from decimal import Decimal

if os.environ.get("PYBJ"):
    sys.path.insert(0, os.environ["PYBJ"])
import numpy as np  # noqa: E402
import bjdata  # noqa: E402

DTYPES = {"int8": "int8", "uint8": "uint8", "int16": "int16", "uint16": "uint16", "int32": "int32",
          "uint32": "uint32", "int64": "int64", "uint64": "uint64", "float16": "single",
          "float32": "single", "float64": "double", "bool": "uint8"}


def num(x):
    if isinstance(x, (bool, np.bool_)):
        return bool(x)
    if isinstance(x, (int, np.integer)):
        x = int(x)
        return x if abs(x) <= 2**53 - 1 else {"big": str(x)}
    x = float(x)
    if math.isnan(x):
        return "NaN"
    if math.isinf(x):
        return "Inf" if x > 0 else "-Inf"
    if x == 0 and math.copysign(1, x) < 0:
        return "-0"
    return x


def canon(v):
    if v is None:
        return None
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, float, np.integer, np.floating)):
        return num(v)
    if isinstance(v, str):
        return v
    if isinstance(v, Decimal):
        return {"H": str(v)}
    if isinstance(v, bjdata.Extension):
        return {"E": v.type, "data": bytes(v.data).hex()}
    if isinstance(v, (bytes, bytearray)):
        return {"nd": "uint8", "shape": [len(v)], "data": list(v)}
    if isinstance(v, np.void):
        return {"obj": [[k, canon(v[k])] for k in v.dtype.names]}
    if isinstance(v, np.ndarray):
        if v.dtype.names:
            def rec(a):
                return [rec(e) for e in a] if a.ndim > 1 else [canon(e) for e in a]
            return rec(v) if v.ndim else canon(v[()])
        if v.dtype == object:
            return [canon(e) for e in v.tolist()]
        return {"nd": DTYPES[v.dtype.name], "shape": list(v.shape), "data": [num(e) for e in v.flatten(order="C").tolist()]}
    if isinstance(v, (list, tuple)):
        return [canon(e) for e in v]
    if isinstance(v, dict):
        return {"obj": [[k, canon(e)] for k, e in v.items()]}
    raise TypeError("no canonical form for %r" % type(v))


def eq(a, b, path="$"):
    """a == b, with an "nd" vector also equal to a list of the same numbers"""
    if isinstance(a, dict) and "nd" in a and isinstance(b, list):
        a, b = b, a
    if isinstance(b, dict) and "nd" in b and isinstance(a, list):
        flat = a
        while flat and all(isinstance(e, list) for e in flat):
            flat = [x for e in flat for x in e]
        return eq(flat, b["data"], path)
    if isinstance(a, dict) and isinstance(b, dict):
        if a.keys() != b.keys():
            return "%s: keys %s != %s" % (path, sorted(a), sorted(b))
        for k in a:
            r = eq(a[k], b[k], path + "." + k)
            if r:
                return r
        return None
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return "%s: length %d != %d" % (path, len(a), len(b))
        for i, (x, y) in enumerate(zip(a, b)):
            r = eq(x, y, "%s[%d]" % (path, i))
            if r:
                return r
        return None
    if isinstance(a, bool) or isinstance(b, bool):
        return None if a is b else "%s: %r != %r" % (path, a, b)
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return None if a == b else "%s: %r != %r" % (path, a, b)
    return None if a == b else "%s: %r != %r" % (path, a, b)


def plain(c):
    """The Python value of a canonical form (JSON-like cases only)"""
    if isinstance(c, dict) and "obj" in c:
        return {k: plain(v) for k, v in c["obj"]}
    if isinstance(c, list):
        return [plain(e) for e in c]
    if c == "NaN":
        return float("nan")
    if c == "Inf":
        return float("inf")
    if c == "-Inf":
        return float("-inf")
    if c == "-0":
        return -0.0
    if isinstance(c, float) and c.is_integer() and abs(c) < 2**53:
        return int(c)
    return c


def write(d):
    out = os.path.join(d, "py")
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(1)
    pt = np.dtype([("x", "<f8"), ("y", "<f4"), ("id", "<u4"), ("on", "?")])
    parts = np.zeros(5, dtype=pt)
    parts["x"] = rng.random(5)
    parts["y"] = rng.random(5)
    parts["id"] = np.arange(5) * 1000
    parts["on"] = [True, False, True, True, False]
    nested = np.zeros(3, dtype=[("id", "u1"), ("pos", [("x", "f8"), ("y", "f8")]), ("v", "i2", (2,))])
    nested["id"] = [1, 2, 3]
    nested["pos"]["x"] = [1.5, 2.5, 3.5]
    nested["pos"]["y"] = [-1, -2, -3]
    nested["v"] = [[1, 2], [3, 4], [5, 6]]
    cases = {
        "json": ({"a": 1, "b": [1.5, -2, "x", None, True, False], "c": {"d": "héllo"}, "e": 2**40, "f": -2**40,
                  "nan": float("nan"), "inf": float("-inf"), "s": "w" * 300}, {}),
        "json_count": ({"a": [1, 2, {"b": []}], "c": {}}, {"container_count": True}),
        "typed": ({t: np.arange(-3 if t[0] in "if" else 0, 5).astype(t) for t in
                   ["int8", "uint8", "int16", "uint16", "int32", "uint32", "int64", "uint64", "float16", "float32", "float64"]}, {}),
        "nd_c": ({"m": np.arange(24, dtype="i4").reshape(2, 3, 4), "f": rng.random((3, 2)).astype("f4")}, {}),
        "nd_f": ({"m": np.asfortranarray(np.arange(24, dtype="u2").reshape(2, 3, 4))}, {}),
        "uint64_big": ({"u": np.array([2**64 - 1, 2**63], dtype="u8"), "i": np.array([-2**63], dtype="i8"), "s": 2**64 - 1}, {}),
        "soa_row": (parts, {"soa_format": "row"}),
        "soa_col": (parts, {"soa_format": "col"}),
        "soa_nested_row": (nested, {"soa_format": "row"}),
        "soa_nested_col": (nested, {"soa_format": "col"}),
        "decimal_ext_bytes": ([Decimal("3.14159265358979323846264338327950288"), bjdata.Extension(10, bytes(range(16))),
                               bjdata.Extension(300, b"\x01\x02"), b"\x00\xffab", 2**70], {}),
        "bigendian": ({"a": [1, -300, 70000, 1.5], "t": np.array([1.0, 2.0]), "i": np.array([-1, 7], dtype="i4")}, {"islittle": False}),
    }
    for name, (value, opts) in cases.items():
        b = bjdata.dumpb(value, **opts)
        with open(os.path.join(out, name + ".bjd"), "wb") as f:
            f.write(b)
        back = bjdata.loadb(b, islittle=opts.get("islittle", True))
        with open(os.path.join(out, name + ".py.json"), "w") as f:
            json.dump(canon(back), f)
    print("wrote %d cases to %s" % (len(cases), out))


# pybj's own bugs: its reading of its own file is wrong, bjd's is right
KNOWN = {"bigendian": "pybj 0.6.8 does not byte-swap the typed arrays it reads with islittle=False"}


def check(d):
    bad = 0
    js = os.path.join(d, "js")
    for f in sorted(os.listdir(js)):
        if not f.endswith(".bjd"):
            continue
        name = f[:-4]
        ref = json.load(open(os.path.join(js, name + ".json")))
        opts = ref["opts"]
        data = open(os.path.join(js, f), "rb").read()
        try:
            v = bjdata.loadb(data, islittle=opts.get("endian") != "big")
            r = eq(canon(v), ref["value"])
        except Exception as e:  # noqa: BLE001
            r = "pybj failed: %s" % e
        if not r and name in ("json", "json_count", "json_sorted", "bigendian"):
            mine = bjdata.dumpb(plain(ref["value"]), container_count=bool(opts.get("count")), sort_keys=bool(opts.get("sortKeys")),
                                islittle=opts.get("endian") != "big")
            if mine != data:
                k = next(i for i in range(min(len(mine), len(data))) if mine[i] != data[i]) if mine[:len(data)] != data[:len(mine)] else min(len(mine), len(data))
                r = "bytes differ from pybj's at byte %d: %r vs %r" % (k, data[max(0, k - 8):k + 8], mine[max(0, k - 8):k + 8])
        print("%-5s js->pybj %s%s" % ("ok" if not r else "FAIL", name, "" if not r else ": " + r))
        bad += bool(r)
    py = os.path.join(d, "py")
    for f in sorted(os.listdir(py)):
        if not f.endswith(".py.json"):
            continue
        name = f[:-8]
        ref = json.load(open(os.path.join(py, f)))
        got = os.path.join(py, name + ".js.json")
        if not os.path.exists(got):
            r = "bjd did not read it"
        else:
            r = eq(json.load(open(got))[0], ref)
        if r and name in KNOWN:
            print("KNOWN pybj->js %s: %s" % (name, KNOWN[name]))
            continue
        print("%-5s pybj->js %s%s" % ("ok" if not r else "FAIL", name, "" if not r else ": " + r))
        bad += bool(r)
    print("%d mismatches" % bad)
    return bad


if __name__ == "__main__":
    if sys.argv[1] == "write":
        write(sys.argv[2])
    else:
        sys.exit(1 if check(sys.argv[2]) else 0)
