#!/usr/bin/env python3
"""bob (.glb) -> PARKOUR//ZERO v3 mesh (.pzmesh)

Reads the GLB exported by bob (Z-up, metres, PBR materials) and writes the compact binary
mesh used by the game: 32-byte Vert records (same layout as src/core.h) + uint32 indices.
Axes: bob's GLB export is already Y-up with the model front facing +Z (same as the game).

usage: python3 tools/bob_to_pzmesh.py <in.glb> <out.pzmesh> [--scale S]
"""
import json, struct, sys, os

# ---- material mapping: bob material name keyword -> (game MatId, colour multiplier, vert flags, e0)
# flags per src/core.h VertFlags: 1=VF_WIND 4=VF_PULSE 8=VF_TWOSIDED. e0 = wind amplitude byte
# (shader: amp = 0.022 + e0/255*0.095). Order matters: first substring wins.
MAT_RULES = [
    ("bannerfin", 15, (1.0, 1.0, 1.0), 9, 140),  # neon letters on the wind banner
    ("banner",    14, (1.0, 1.0, 1.0), 9, 140),  # cloth: wind + two-sided
    ("neon",      15, (1.0, 1.0, 1.0), 4, 0),    # pulsing emissive
    ("suit",      13, (1.0, 1.0, 1.0), 0, 0),    # runner suit (M_SUIT)
    ("glass",      5, (1.0, 1.0, 1.0), 0, 0),
    ("water",      6, (1.0, 1.0, 1.0), 0, 0),
    ("rubber",    12, (1.0, 1.0, 1.0), 0, 0),
    ("plastic",   14, (1.0, 1.0, 1.0), 0, 0),
    ("ceramic",    0, (1.0, 1.0, 1.0), 0, 0),
    ("marble",     0, (1.0, 1.0, 1.0), 0, 0),
    ("concrete",   1, (1.0, 1.0, 1.0), 0, 0),
    ("graphite",   2, (1.0, 1.0, 1.0), 0, 0),
    ("steel",      3, (1.0, 1.0, 1.0), 0, 0),
    ("aluminum",   3, (1.0, 1.0, 1.0), 0, 0),
    ("chrome",     3, (1.0, 1.0, 1.0), 0, 0),
    ("gold",       3, (1.0, 1.0, 1.0), 0, 0),
    ("brass",      3, (1.0, 1.0, 1.0), 0, 0),
    ("copper",     3, (1.0, 1.0, 1.0), 0, 0),
    ("fabric",     4, (1.0, 1.0, 1.0), 0, 0),
    ("wood",       1, (1.0, 1.0, 1.0), 0, 0),
    ("walnut",     1, (1.0, 1.0, 1.0), 0, 0),
]
DEFAULT_MAT = 0

def map_material(name):
    n = (name or "").lower()
    for key, mid, mul, flags, e0 in MAT_RULES:
        if key in n:
            return mid, mul, flags, e0
    return DEFAULT_MAT, (1.0, 1.0, 1.0), 0, 0

def srgb_byte(v):
    v = max(0.0, min(1.0, v))
    # bob colours are linear -> sRGB byte (the shader does pow(2.2) back to linear)
    s = v ** (1.0 / 2.2) if v > 0 else 0.0
    return max(0, min(255, int(round(s * 255.0))))

def load_glb(path):
    data = open(path, "rb").read()
    magic, ver, total = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and ver == 2, "not a GLB v2 file"
    off = 12
    js = None; binc = None
    while off < total:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            binc = chunk
        off += 8 + clen + ((4 - clen % 4) % 4 if False else 0)
        off += (0 if clen % 4 == 0 else 4 - clen % 4)
    return js, binc

COMP = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

def read_accessor(js, binc, idx):
    acc = js["accessors"][idx]
    bv = js["bufferViews"][acc["bufferView"]]
    fmt, size = COMP[acc["componentType"]]
    n = NCOMP[acc["type"]]
    count = acc["count"]
    stride = bv.get("byteStride", size * n)
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    out = []
    for i in range(count):
        vals = struct.unpack_from("<" + fmt * n, binc, base + i * stride)
        out.append(vals if n > 1 else vals[0])
    return out

def mat_mul(a, b):  # 4x4 row-major lists
    return [[sum(a[r][k] * b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]

def node_matrix(node):
    if "matrix" in node:
        m = node["matrix"]  # column-major
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = node.get("translation", [0, 0, 0])
    r = node.get("rotation", [0, 0, 0, 1])
    s = node.get("scale", [1, 1, 1])
    x, y, z, w = r
    R = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
        [0, 0, 0, 1],
    ]
    for i in range(3):
        for c in range(3): R[i][c] *= s[c]
    R[0][3], R[1][3], R[2][3] = t
    return R

def convert(src, dst, scale=1.0, flipx=False):
    js, binc = load_glb(src)
    verts = bytearray()
    indices = []
    nverts = 0
    nodes = js.get("nodes", [])
    scene = js.get("scenes", [{}])[js.get("scene", 0)]
    roots = scene.get("nodes", list(range(len(nodes))))
    ident = [[1 if r == c else 0 for c in range(4)] for r in range(4)]

    def walk(ni, parent):
        nonlocal nverts, verts, indices
        node = nodes[ni]
        M = mat_mul(parent, node_matrix(node))
        if "mesh" in node:
            mesh = js["meshes"][node["mesh"]]
            for prim in mesh.get("primitives", []):
                attrs = prim["attributes"]
                if "POSITION" not in attrs: continue
                pos = read_accessor(js, binc, attrs["POSITION"])
                nrm = read_accessor(js, binc, attrs["NORMAL"]) if "NORMAL" in attrs else None
                mat_name = ""
                col = [1.0, 1.0, 1.0, 1.0]
                mid = DEFAULT_MAT
                mflags = 0
                me0 = 0
                if "material" in prim:
                    m = js["materials"][prim["material"]]
                    mat_name = m.get("name", "")
                    pbr = m.get("pbrMetallicRoughness", {})
                    col = pbr.get("baseColorFactor", [1, 1, 1, 1])
                    mid, _, mflags, me0 = map_material(mat_name)
                    em = m.get("emissiveFactor", [0, 0, 0])
                    if (max(em[0], em[1], em[2]) > 0.05 or pbr.get("emissiveFactor")) and mid != 15:
                        mid = 10 if mid == DEFAULT_MAT else mid  # glow strip fallback
                rgb = (srgb_byte(col[0]), srgb_byte(col[1]), srgb_byte(col[2]))
                base = nverts
                for i, p in enumerate(pos):
                    gx = M[0][0] * p[0] + M[0][1] * p[1] + M[0][2] * p[2] + M[0][3]
                    gy = M[1][0] * p[0] + M[1][1] * p[1] + M[1][2] * p[2] + M[1][3]
                    gz = M[2][0] * p[0] + M[2][1] * p[1] + M[2][2] * p[2] + M[2][3]
                    # bob's GLB export is already Y-up, front = +Z (same as the game)
                    X = (-gx if flipx else gx) * scale; Y = gy * scale; Z = gz * scale
                    if nrm is not None:
                        n = nrm[i]
                        nx = M[0][0] * n[0] + M[0][1] * n[1] + M[0][2] * n[2]
                        ny = M[1][0] * n[0] + M[1][1] * n[1] + M[1][2] * n[2]
                        nz = M[2][0] * n[0] + M[2][1] * n[1] + M[2][2] * n[2]
                        NX, NY, NZ = (-nx if flipx else nx), ny, nz
                        ln = (NX * NX + NY * NY + NZ * NZ) ** 0.5 or 1.0
                        NX /= ln; NY /= ln; NZ /= ln
                    else:
                        NX, NY, NZ = 0.0, 1.0, 0.0
                    ix = max(-127, min(127, int(round(NX * 127))))
                    iy = max(-127, min(127, int(round(NY * 127))))
                    iz = max(-127, min(127, int(round(NZ * 127))))
                    verts += struct.pack("<3f4b4B2B2H4BH",
                                         X, Y, Z, ix, iy, iz, 0,
                                         rgb[0], rgb[1], rgb[2], 255, mid, mflags,
                                         32768, 32768,
                                         me0, 0, 0, 0, 0)
                    nverts += 1
                if "indices" in prim:
                    idx = read_accessor(js, binc, prim["indices"])
                    for k in range(0, len(idx) - 2, 3):
                        a, b, c = idx[k], idx[k + 1], idx[k + 2]
                        if a != b and b != c and a != c:
                            indices += [base + a, base + b, base + c]
                else:
                    for k in range(0, len(pos) - 2, 3):
                        indices += [base + k, base + k + 1, base + k + 2]
        for ch in node.get("children", []):
            walk(ch, M)

    for r in roots:
        walk(r, ident)

    # ---- weld identical vertices (glTF exports unindexed tris; the game likes indexed meshes)
    stride = 32
    seen = {}
    new_verts = bytearray()
    out_idx = []
    for k in range(0, len(verts), stride):
        rec = bytes(verts[k:k + stride])
        key = rec[:12] + rec[12:16] + rec[20:22] + rec[22:26]   # pos + nrm + colour/mat/flags + uv
        idx = seen.get(key)
        if idx is None:
            idx = len(new_verts) // stride
            seen[key] = idx
            new_verts += rec
        out_idx.append(idx)
    nverts = len(new_verts) // stride
    indices = out_idx
    with open(dst, "wb") as f:
        f.write(b"PZM1")
        f.write(struct.pack("<II", nverts, len(indices)))
        f.write(new_verts)
        f.write(struct.pack("<%dI" % len(indices), *indices))
    print("%s -> %s : %d verts, %d tris, %.1f KB" % (os.path.basename(src), os.path.basename(dst), nverts, len(indices) // 3, os.path.getsize(dst) / 1024.0))

if __name__ == "__main__":
    args = sys.argv[1:]
    sc = 1.0
    flipx = "--flipx" in args
    if flipx: args.remove("--flipx")
    if "--scale" in args:
        i = args.index("--scale"); sc = float(args[i + 1]); del args[i:i + 2]
    if len(args) < 2:
        print(__doc__); sys.exit(1)
    convert(args[0], args[1], sc, flipx)
