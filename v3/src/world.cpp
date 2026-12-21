#include "world.h"
#include <cstddef>
#include <cstring>
#include <string>

// ============================================================ helpers
static const int CHUNK_OFF = 2048;
static int chunkKey(int gx, int gz) { return (gz + CHUNK_OFF) * 8192 + (gx + CHUNK_OFF); }
static int cellCoord(float v, int cs) { return (int)floorf(v / (float)cs); }

static Vert mkVert(Vector3 p, Vector3 n, Col c, MatId mat, uint8_t flags, float u, float v, float e0, float e1) {
    Vert t{};
    t.x = p.x; t.y = p.y; t.z = p.z;
    Vector3 nn = Vector3Normalize(n);
    t.nx = (int8_t)lroundf(clampf(nn.x, -1, 1) * 127.0f);
    t.ny = (int8_t)lroundf(clampf(nn.y, -1, 1) * 127.0f);
    t.nz = (int8_t)lroundf(clampf(nn.z, -1, 1) * 127.0f);
    t.nw = 0;
    t.r = c.r; t.g = c.g; t.b = c.b; t.a = c.a;
    t.mat = (uint8_t)mat; t.flags = flags;
    float uu = clampf(u, 0, 1) * 65535.0f, vv = clampf(v, 0, 1) * 65535.0f;
    t.u = (uint16_t)(uu + 0.5f); t.v = (uint16_t)(vv + 0.5f);
    t.e0 = cbyte(e0); t.e1 = cbyte(e1); t.e2 = 0; t.e3 = 0;
    t.pad_ = 0;
    return t;
}

static void noteBounds(WorldBuildChunk& c, Vector3 p) {
    if (c.empty) { c.bounds.mn = p; c.bounds.mx = p; c.empty = false; }
    else {
        c.bounds.mn.x = pzmin(c.bounds.mn.x, p.x); c.bounds.mn.y = pzmin(c.bounds.mn.y, p.y); c.bounds.mn.z = pzmin(c.bounds.mn.z, p.z);
        c.bounds.mx.x = pzmax(c.bounds.mx.x, p.x); c.bounds.mx.y = pzmax(c.bounds.mx.y, p.y); c.bounds.mx.z = pzmax(c.bounds.mx.z, p.z);
    }
}

static WorldBuildChunk& chunkFor(World& w, int gx, int gz) {
    if (w.buildBg) return w.bgChunk;
    return w.bchunks[chunkKey(gx, gz)];
}

static void pushIdx(World& w, int gx, int gz, int bucket, int mat, uint32_t a, uint32_t b, uint32_t c) {
    WorldBuildChunk& ch = chunkFor(w, gx, gz);
    std::vector<uint32_t>* arr = bucket == 0 ? &ch.idx[mat] : (bucket == 1 ? &ch.idxGlass[mat] : &ch.idxHolo);
    arr->push_back(a); arr->push_back(b); arr->push_back(c);
}

static void addTriV(World& w, int bucket, int mat, const Vert& a, const Vert& b, const Vert& c) {
    Vector3 cen = { (a.x + b.x + c.x) / 3.0f, (a.y + b.y + c.y) / 3.0f, (a.z + b.z + c.z) / 3.0f };
    int gx = cellCoord(cen.x, w.cellSize), gz = cellCoord(cen.z, w.cellSize);
    WorldBuildChunk& ch = chunkFor(w, gx, gz);
    uint32_t base = (uint32_t)w.verts.size();
    w.verts.push_back(a); w.verts.push_back(b); w.verts.push_back(c);
    noteBounds(ch, Vector3{ a.x, a.y, a.z }); noteBounds(ch, Vector3{ b.x, b.y, b.z }); noteBounds(ch, Vector3{ c.x, c.y, c.z });
    pushIdx(w, gx, gz, bucket, mat, base, base + 1, base + 2);
}

// flat polygon (convex), auto winding; optional per-vertex uv (for holo quads) & smooth normals
static void emitPoly(World& w, int bucket, int mat, uint8_t flags, Vector3* ptsIn, int n, Vector3 normal, Col col,
                     const Vector2* uvsIn = nullptr, float e0 = 0.0f, float e1 = 0.0f) {
    Vector3 pts[8]; Vector2 uvs[8];
    for (int i = 0; i < n; i++) pts[i] = ptsIn[i];
    if (uvsIn) for (int i = 0; i < n; i++) uvs[i] = uvsIn[i];
    Vector3 cr = Vector3CrossProduct(Vector3Subtract(pts[1], pts[0]), Vector3Subtract(pts[2], pts[0]));
    if (Vector3DotProduct(cr, normal) < 0) {
        for (int i = 0; i < n / 2; i++) {
            int j = n - 1 - i; if (i == j) break;
            Vector3 tmp = pts[1 + i]; pts[1 + i] = pts[j]; pts[j] = tmp;
            if (uvsIn) { Vector2 t2 = uvs[1 + i]; uvs[1 + i] = uvs[j]; uvs[j] = t2; }
        }
    }
    Vector3 cen = { 0, 0, 0 };
    for (int i = 0; i < n; i++) cen = Vector3Add(cen, pts[i]);
    cen = Vector3Scale(cen, 1.0f / n);
    int gx = cellCoord(cen.x, w.cellSize), gz = cellCoord(cen.z, w.cellSize);
    WorldBuildChunk& ch = chunkFor(w, gx, gz);
    uint32_t base = (uint32_t)w.verts.size();
    for (int i = 0; i < n; i++) {
        w.verts.push_back(mkVert(pts[i], normal, col, (MatId)mat, flags, uvsIn ? uvs[i].x : 0.0f, uvsIn ? uvs[i].y : 0.0f, e0, e1));
        noteBounds(ch, pts[i]);
    }
    for (int i = 1; i < n - 1; i++) pushIdx(w, gx, gz, bucket, mat, base, base + i, base + i + 1);
}

// smooth-shaded triangle
static void emitSmoothTri(World& w, int bucket, int mat, uint8_t flags, const Vert& a, const Vert& b, const Vert& c) {
    addTriV(w, bucket, mat, a, b, c);
}

// 8-corner oriented box from center/axes; emits 6 faces flat
static void orientedBox(World& w, int bucket, MatId mat, uint8_t flags, Vector3 c, Vector3 ax, Vector3 ay, Vector3 az,
                        float hx, float hy, float hz, Col col) {
    Vector3 p[8];
    for (int i = 0; i < 8; i++) {
        Vector3 q = c;
        q = Vector3Add(q, Vector3Scale(ax, (i & 1 ? 1 : -1) * hx));
        q = Vector3Add(q, Vector3Scale(ay, (i & 2 ? 1 : -1) * hy));
        q = Vector3Add(q, Vector3Scale(az, (i & 4 ? 1 : -1) * hz));
        p[i] = q;
    }
    Vector3 axN = Vector3Normalize(ax), ayN = Vector3Normalize(ay), azN = Vector3Normalize(az);
    Vector3 f[4], nrm; int idx[4];
    // +x
    idx[0] = 1; idx[1] = 3; idx[2] = 7; idx[3] = 5;
    for (int i = 0; i < 4; i++) f[i] = p[idx[i]];
    emitPoly(w, bucket, mat, flags, f, 4, axN, Mul(col, 1.02f));
    // -x
    idx[0] = 0; idx[1] = 4; idx[2] = 6; idx[3] = 2;
    for (int i = 0; i < 4; i++) f[i] = p[idx[i]];
    emitPoly(w, bucket, mat, flags, f, 4, Vector3Negate(axN), Mul(col, 0.92f));
    // +y
    idx[0] = 2; idx[1] = 6; idx[2] = 7; idx[3] = 3;
    for (int i = 0; i < 4; i++) f[i] = p[idx[i]];
    emitPoly(w, bucket, mat, flags, f, 4, ayN, Mul(col, 1.05f));
    // -y
    idx[0] = 0; idx[1] = 1; idx[2] = 5; idx[3] = 4;
    for (int i = 0; i < 4; i++) f[i] = p[idx[i]];
    emitPoly(w, bucket, mat, flags, f, 4, Vector3Negate(ayN), Mul(col, 0.84f));
    // +z
    idx[0] = 4; idx[1] = 5; idx[2] = 7; idx[3] = 6;
    for (int i = 0; i < 4; i++) f[i] = p[idx[i]];
    emitPoly(w, bucket, mat, flags, f, 4, azN, Mul(col, 1.0f));
    // -z
    idx[0] = 0; idx[1] = 2; idx[2] = 3; idx[3] = 1;
    for (int i = 0; i < 4; i++) f[i] = p[idx[i]];
    emitPoly(w, bucket, mat, flags, f, 4, Vector3Negate(azN), Mul(col, 0.95f));
    (void)nrm;
}

// ============================================================ build api
void World::begin(const char* nm, const char* subtitle, int themeId, int levelId, float parTime) {
    name = nm; sub = subtitle ? subtitle : ""; theme = themeId; id = levelId; par = parTime;
    verts.clear(); bchunks.clear(); bgChunk = WorldBuildChunk();
    solids.clear(); pads.clear(); wallruns.clear(); orbs.clear(); checks.clear(); lasers.clear(); movers.clear(); signs.clear();
    chunks.clear(); bgChunks.clear(); orbCount = 0;
    if (vbo) { glDeleteBuffers(1, &vbo); vbo = 0; }
    if (ebo) { glDeleteBuffers(1, &ebo); ebo = 0; }
    if (vao) { glDeleteVertexArrays(1, &vao); vao = 0; }
    if (signTex) { glDeleteTextures(1, &signTex); signTex = 0; }
    cellAdj.clear(); cellSeen.clear();
    dynVerts.clear(); dynIdx.clear();
}

void World::box(MatId mat, Vector3 c, Vector3 s, Col col, bool solid, float bevel, uint8_t flags, float uvSeed) {
    (void)uvSeed;
    float b = pzmin(bevel, pzmin(s.x, pzmin(s.y, s.z)) * 0.42f);
    int nx = (int)ceilf(s.x / 11.5f), ny = (int)ceilf(s.y / 13.0f), nz = (int)ceilf(s.z / 11.5f);
    nx = std::max(1, nx); ny = std::max(1, ny); nz = std::max(1, nz);
    for (int ix = 0; ix < nx; ix++) for (int iy = 0; iy < ny; iy++) for (int iz = 0; iz < nz; iz++) {
        Vector3 sc = { s.x / nx, s.y / ny, s.z / nz };
        Vector3 cc = { c.x - s.x * .5f + sc.x * (ix + .5f), c.y - s.y * .5f + sc.y * (iy + .5f), c.z - s.z * .5f + sc.z * (iz + .5f) };
        Vector3 h = { sc.x * .5f, sc.y * .5f, sc.z * .5f };
        float bb = pzmin(b, pzmin(h.x, pzmin(h.y, h.z)) * 0.42f);
        if (bb < 0.004f) bb = 0;
        Vector3 ax = { 1, 0, 0 }, ay = { 0, 1, 0 }, az = { 0, 0, 1 };
        if (bb > 0.0f) {
            // 6 inset faces
            auto face = [&](int axis, float sign) {
                Vector3 n = axis == 0 ? Vector3{ sign, 0, 0 } : (axis == 1 ? Vector3{ 0, sign, 0 } : Vector3{ 0, 0, sign });
                Vector3 u = axis == 0 ? ay : (axis == 1 ? az : ax);
                Vector3 v = axis == 0 ? az : (axis == 1 ? ax : ay);
                float H = axis == 0 ? h.x : (axis == 1 ? h.y : h.z);
                float U = axis == 0 ? h.y : (axis == 1 ? h.z : h.x);
                float V = axis == 0 ? h.z : (axis == 1 ? h.x : h.y);
                Vector3 fc = Vector3Add(cc, Vector3Scale(n, H));
                Vector3 q[4];
                q[0] = Vector3Add(fc, Vector3Add(Vector3Scale(u, -U + bb), Vector3Scale(v, -V + bb)));
                q[1] = Vector3Add(fc, Vector3Add(Vector3Scale(u,  U - bb), Vector3Scale(v, -V + bb)));
                q[2] = Vector3Add(fc, Vector3Add(Vector3Scale(u,  U - bb), Vector3Scale(v,  V - bb)));
                q[3] = Vector3Add(fc, Vector3Add(Vector3Scale(u, -U + bb), Vector3Scale(v,  V - bb)));
                float shade = sign > 0 ? (axis == 1 ? 1.04f : 1.0f) : (axis == 1 ? 0.86f : 0.92f);
                emitPoly(*this, 0, (int)mat, flags, q, 4, n, Mul(col, shade));
            };
            for (int a = 0; a < 3; a++) { face(a, 1); face(a, -1); }
            // 12 chamfer edges
            for (int a = 0; a < 3; a++) for (int bAx = a + 1; bAx < 3; bAx++) {
                int cAx = 3 - a - bAx;
                Vector3 ea = a == 0 ? ax : (a == 1 ? ay : az);
                Vector3 eb = bAx == 0 ? ax : (bAx == 1 ? ay : az);
                Vector3 ec = cAx == 0 ? ax : (cAx == 1 ? ay : az);
                float Ha = a == 0 ? h.x : (a == 1 ? h.y : h.z);
                float Hb = bAx == 0 ? h.x : (bAx == 1 ? h.y : h.z);
                float Hc = cAx == 0 ? h.x : (cAx == 1 ? h.y : h.z);
                for (int sa = -1; sa <= 1; sa += 2) for (int sb = -1; sb <= 1; sb += 2) {
                    Vector3 nrm = Vector3Normalize(Vector3Add(Vector3Scale(ea, (float)sa), Vector3Scale(eb, (float)sb)));
                    Vector3 q[4];
                    // edge runs along ec
                    q[0] = Vector3Add(cc, Vector3Add(Vector3Add(Vector3Scale(ea, sa * Ha), Vector3Scale(eb, sb * (Hb - bb))), Vector3Scale(ec, -(Hc - bb))));
                    q[1] = Vector3Add(cc, Vector3Add(Vector3Add(Vector3Scale(ea, sa * Ha), Vector3Scale(eb, sb * (Hb - bb))), Vector3Scale(ec,  (Hc - bb))));
                    q[2] = Vector3Add(cc, Vector3Add(Vector3Add(Vector3Scale(ea, sa * (Ha - bb)), Vector3Scale(eb, sb * Hb)), Vector3Scale(ec,  (Hc - bb))));
                    q[3] = Vector3Add(cc, Vector3Add(Vector3Add(Vector3Scale(ea, sa * (Ha - bb)), Vector3Scale(eb, sb * Hb)), Vector3Scale(ec, -(Hc - bb))));
                    emitPoly(*this, 0, (int)mat, flags, q, 4, nrm, Mul(col, 1.0f + 0.02f * sb));
                }
            }
            // 8 corners
            for (int sx = -1; sx <= 1; sx += 2) for (int sy = -1; sy <= 1; sy += 2) for (int sz = -1; sz <= 1; sz += 2) {
                Vector3 nrm = Vector3Normalize(Vector3{ (float)sx, (float)sy, (float)sz });
                Vector3 q[3];
                q[0] = Vector3Add(cc, Vector3{ sx * h.x, sy * (h.y - bb), sz * (h.z - bb) });
                q[1] = Vector3Add(cc, Vector3{ sx * (h.x - bb), sy * h.y, sz * (h.z - bb) });
                q[2] = Vector3Add(cc, Vector3{ sx * (h.x - bb), sy * (h.y - bb), sz * h.z });
                emitPoly(*this, 0, (int)mat, flags, q, 3, nrm, Mul(col, 0.98f + 0.04f * (sy > 0)));
            }
        } else {
            orientedBox(*this, 0, mat, flags, cc, ax, ay, az, h.x, h.y, h.z, col);
        }
    }
    if (solid && !buildBg) {
        Solid sd; sd.b = BoxOf(c, s.x, s.y, s.z); sd.kind = 0;
        solids.push_back(sd);
        float topY = c.y + s.y * .5f, botY = c.y - s.y * .5f;
        // bake contact AO: verts near bottom slightly darker — handled by material shade; nothing else to do
        (void)topY; (void)botY;
    }
}

void World::boxRaw(MatId mat, Vector3 c, Vector3 s, Col col, uint8_t flags) {
    orientedBox(*this, 0, mat, flags, c, Vector3{ 1, 0, 0 }, Vector3{ 0, 1, 0 }, Vector3{ 0, 0, 1 }, s.x * .5f, s.y * .5f, s.z * .5f, col);
}

void World::ramp(MatId mat, Vector3 c, Vector3 s, int dir, float hLow, float hHigh, Col col, bool solid) {
    // c=(x,z) centre at bottom y; s = (sizeX, sizeY, sizeZ) footprint
    Vector3 along, across; float L, W;
    if (dir == 0) { along = { 1, 0, 0 }; across = { 0, 0, 1 }; L = s.x; W = s.z; }
    else if (dir == 1) { along = { -1, 0, 0 }; across = { 0, 0, 1 }; L = s.x; W = s.z; }
    else if (dir == 2) { along = { 0, 0, 1 }; across = { 1, 0, 0 }; L = s.z; W = s.x; }
    else { along = { 0, 0, -1 }; across = { 1, 0, 0 }; L = s.z; W = s.x; }
    Vector3 lowC = Vector3Add(c, Vector3Scale(along, -L * .5f));
    Vector3 hiC = Vector3Add(c, Vector3Scale(along, L * .5f));
    Vector3 A = Vector3Add(lowC, Vector3Scale(across, -W * .5f));
    Vector3 B = Vector3Add(lowC, Vector3Scale(across,  W * .5f));
    Vector3 Cc = Vector3Add(hiC, Vector3Scale(across,  W * .5f));
    Vector3 D = Vector3Add(hiC, Vector3Scale(across, -W * .5f));
    float y0 = c.y + hLow, y1 = c.y + hHigh;
    Vector3 Al = { A.x, y0, A.z }, Bl = { B.x, y0, B.z }, Cl = { Cc.x, y1, Cc.z }, Dl = { D.x, y1, D.z };
    Vector3 Ab = { A.x, c.y, A.z }, Bb = { B.x, c.y, B.z }, Cb = { Cc.x, c.y, Cc.z }, Db = { D.x, c.y, D.z };
    Vector3 up = Vector3Normalize(Vector3CrossProduct(Vector3Subtract(Cl, Al), Vector3Subtract(Bl, Al)));
    if (up.y < 0) up = Vector3Negate(up);
    Vector3 q[4];
    q[0] = Al; q[1] = Bl; q[2] = Cl; q[3] = Dl;
    emitPoly(*this, 0, (int)mat, 0, q, 4, up, Mul(col, 1.03f));
    q[0] = Ab; q[1] = Bb; q[2] = Cl; q[3] = Al; emitPoly(*this, 0, (int)mat, 0, q, 4, Vector3Negate(Vector3Normalize(across)), Mul(col, 0.9f));
    q[0] = Bb; q[1] = Cb; q[2] = Cl; q[3] = Bl; emitPoly(*this, 0, (int)mat, 0, q, 4, Vector3Normalize(across), Mul(col, 0.94f));
    q[0] = Db; q[1] = Cb; q[2] = Cl; q[3] = Dl; emitPoly(*this, 0, (int)mat, 0, q, 4, along, Mul(col, 0.95f));
    q[0] = Ab; q[1] = Al; q[2] = Dl; q[3] = Db; emitPoly(*this, 0, (int)mat, 0, q, 4, Vector3Negate(along), Mul(col, 0.9f));
    q[0] = Ab; q[1] = Bb; q[2] = Cb; q[3] = Db; emitPoly(*this, 0, (int)mat, 0, q, 4, Vector3{ 0, -1, 0 }, Mul(col, 0.8f));
    if (solid && !buildBg) {
        Solid sd; sd.kind = 1; sd.rampO = Vector3{ lowC.x, 0, lowC.z }; sd.rampDir = along; sd.rampLen = L;
        sd.h0 = y0; sd.h1 = y1;
        sd.b = BoxOf(Vector3{ c.x, (c.y + y1) * .5f, c.z }, s.x, pzmax(y1 - c.y, 0.5f), s.z);
        solids.push_back(sd);
    }
}

void World::quad(MatId mat, Vector3 a, Vector3 b, Vector3 c, Vector3 d, Col col, uint8_t flags, float u0, float v0, float u1, float v1, bool glass, bool holo) {
    Vector3 q[4] = { a, b, c, d };
    Vector2 uv[4] = { { u0, v0 }, { u1, v0 }, { u1, v1 }, { u0, v1 } };
    Vector3 n = Vector3Normalize(Vector3CrossProduct(Vector3Subtract(b, a), Vector3Subtract(c, a)));
    emitPoly(*this, holo ? 2 : (glass ? 1 : 0), (int)mat, flags, q, 4, n, col, uv);
}

void World::cyl(MatId mat, Vector3 base, float r, float h, int axis, Col col, int segs, bool solid, float rTop) {
    if (rTop < 0) rTop = r;
    Vector3 ax = axis == 0 ? Vector3{ 1, 0, 0 } : (axis == 1 ? Vector3{ 0, 1, 0 } : Vector3{ 0, 0, 1 });
    Vector3 u = axis == 1 ? Vector3{ 1, 0, 0 } : Vector3{ 0, 1, 0 };
    Vector3 v = Vector3CrossProduct(ax, u);
    Vector3 top = Vector3Add(base, Vector3Scale(ax, h));
    for (int i = 0; i < segs; i++) {
        float a0 = (float)i / segs * 2 * PI, a1 = (float)(i + 1) / segs * 2 * PI;
        Vector3 d0 = Vector3Add(Vector3Scale(u, cosf(a0)), Vector3Scale(v, sinf(a0)));
        Vector3 d1 = Vector3Add(Vector3Scale(u, cosf(a1)), Vector3Scale(v, sinf(a1)));
        float slope = (r - rTop) / pzmax(h, 1e-4f);
        Vector3 n0 = Vector3Normalize(Vector3Add(d0, Vector3Scale(ax, slope)));
        Vector3 n1 = Vector3Normalize(Vector3Add(d1, Vector3Scale(ax, slope)));
        Vector3 p00 = Vector3Add(base, Vector3Scale(d0, r)), p01 = Vector3Add(base, Vector3Scale(d1, r));
        Vector3 p10 = Vector3Add(top, Vector3Scale(d0, rTop)), p11 = Vector3Add(top, Vector3Scale(d1, rTop));
        Vector3 cen = Vector3Scale(Vector3Add(Vector3Add(p00, p01), Vector3Add(p10, p11)), 0.25f);
        int gx = cellCoord(cen.x, cellSize), gz = cellCoord(cen.z, cellSize);
        WorldBuildChunk& ch = chunkFor(*this, gx, gz);
        uint32_t b0 = (uint32_t)verts.size();
        Vert va = mkVert(p00, n0, Mul(col, 0.95f), mat, 0, 0, 0, 0, 0);
        Vert vb = mkVert(p01, n1, Mul(col, 0.95f), mat, 0, 0, 0, 0, 0);
        Vert vc = mkVert(p11, n1, Mul(col, 1.03f), mat, 0, 0, 0, 0, 0);
        Vert vd = mkVert(p10, n0, Mul(col, 1.03f), mat, 0, 0, 0, 0, 0);
        verts.push_back(va); verts.push_back(vb); verts.push_back(vc); verts.push_back(vd);
        noteBounds(ch, p00); noteBounds(ch, p01); noteBounds(ch, p10); noteBounds(ch, p11);
        Vector3 ctest = Vector3CrossProduct(Vector3Subtract(p01, p00), Vector3Subtract(p11, p00));
        float facing = Vector3DotProduct(ctest, n0);
        if (facing >= 0) { pushIdx(*this, gx, gz, 0, mat, b0, b0 + 1, b0 + 2); pushIdx(*this, gx, gz, 0, mat, b0, b0 + 2, b0 + 3); }
        else { pushIdx(*this, gx, gz, 0, mat, b0, b0 + 2, b0 + 1); pushIdx(*this, gx, gz, 0, mat, b0, b0 + 3, b0 + 2); }
    }
    // caps
    for (int cap = 0; cap < 2; cap++) {
        Vector3 cc = cap == 0 ? base : top;
        float rr = cap == 0 ? r : rTop;
        if (rr <= 0.0001f) continue;
        Vector3 nrm = cap == 0 ? Vector3Negate(Vector3Normalize(ax)) : Vector3Normalize(ax);
        // emit as triangle fan around center
        int gx = cellCoord(cc.x, cellSize), gz = cellCoord(cc.z, cellSize);
        WorldBuildChunk& ch = chunkFor(*this, gx, gz);
        uint32_t cbase = (uint32_t)verts.size();
        Col colc = Mul(col, cap == 0 ? 0.82f : 1.05f);
        verts.push_back(mkVert(cc, nrm, colc, mat, 0, 0, 0, 0, 0));
        noteBounds(ch, cc);
        for (int i = 0; i <= segs; i++) {
            float a = (float)i / segs * 2 * PI;
            Vector3 d = Vector3Add(Vector3Scale(u, cosf(a)), Vector3Scale(v, sinf(a)));
            Vector3 p = Vector3Add(cc, Vector3Scale(d, rr));
            verts.push_back(mkVert(p, nrm, colc, mat, 0, 0, 0, 0, 0));
            noteBounds(ch, p);
        }
        for (int i = 0; i < segs; i++) {
            uint32_t i0 = cbase, i1 = cbase + 1 + i, i2 = cbase + 2 + i;
            Vector3 c1 = Vector3CrossProduct(Vector3Subtract(Vector3{ verts[i1].x, verts[i1].y, verts[i1].z }, Vector3{ verts[i0].x, verts[i0].y, verts[i0].z }),
                                              Vector3Subtract(Vector3{ verts[i2].x, verts[i2].y, verts[i2].z }, Vector3{ verts[i0].x, verts[i0].y, verts[i0].z }));
            if (Vector3DotProduct(c1, nrm) >= 0) pushIdx(*this, gx, gz, 0, mat, i0, i1, i2);
            else pushIdx(*this, gx, gz, 0, mat, i0, i2, i1);
        }
    }
    if (solid) { Solid sd; sd.kind = 0; sd.b = BoxOf(Vector3Add(base, Vector3Scale(ax, h * .5f)), axis == 0 ? h : r * 2, axis == 1 ? h : r * 2, axis == 2 ? h : r * 2); solids.push_back(sd); }
}

void World::sphere(MatId mat, Vector3 c, float r, Col col, int segs, int rings, uint8_t flags, float squashY) {
    for (int j = 0; j < rings; j++) {
        float t0 = (float)j / rings * PI, t1 = (float)(j + 1) / rings * PI;
        for (int i = 0; i < segs; i++) {
            float p0 = (float)i / segs * 2 * PI, p1 = (float)(i + 1) / segs * 2 * PI;
            auto pt = [&](float th, float ph) -> Vector3 {
                return Vector3{ c.x + r * sinf(th) * cosf(ph), c.y + r * squashY * cosf(th), c.z + r * sinf(th) * sinf(ph) };
            };
            auto nr = [&](float th, float ph) -> Vector3 {
                return Vector3Normalize(Vector3{ sinf(th) * cosf(ph), cosf(th) / pzmax(squashY, 0.01f), sinf(th) * sinf(ph) });
            };
            Vector3 a = pt(t0, p0), b = pt(t1, p0), cc2 = pt(t1, p1), d = pt(t0, p1);
            Vector3 na = nr(t0, p0), nb = nr(t1, p0), nc = nr(t1, p1), nd = nr(t0, p1);
            Col shadeTop = Mul(col, 1.0f - 0.18f * (1.0f - cosf(t0)) * 0.5f);
            Vert va = mkVert(a, na, shadeTop, mat, flags, 0, 0, 0.5f, hashf((uint32_t)(i * 31 + j * 7)));
            Vert vb = mkVert(b, nb, Mul(col, 1.05f), mat, flags, 0, 0, 0.5f, hashf((uint32_t)(i * 31 + j * 7)));
            Vert vc = mkVert(cc2, nc, Mul(col, 0.86f), mat, flags, 0, 0, 0.5f, hashf((uint32_t)(i * 31 + j * 5 + 3)));
            Vert vd = mkVert(d, nd, Mul(col, 1.05f), mat, flags, 0, 0, 0.5f, hashf((uint32_t)(i * 31 + j * 5)));
            if (j > 0) emitSmoothTri(*this, 0, (int)mat, flags, va, vd, vc);
            if (j < rings - 1) emitSmoothTri(*this, 0, (int)mat, flags, va, vc, vb);
        }
    }
}

void World::torus(MatId mat, Vector3 c, float R, float r, int axis, Col col, int segs, int rings, uint8_t flags) {
    // emits as smooth quads via emitSmoothTri
    Vector3 ax = axis == 0 ? Vector3{ 1, 0, 0 } : (axis == 1 ? Vector3{ 0, 1, 0 } : Vector3{ 0, 0, 1 });
    Vector3 u = axis == 1 ? Vector3{ 1, 0, 0 } : Vector3{ 0, 1, 0 };
    Vector3 v = Vector3CrossProduct(ax, u);
    for (int i = 0; i < segs; i++) {
        float a0 = (float)i / segs * 2 * PI, a1 = (float)(i + 1) / segs * 2 * PI;
        for (int j = 0; j < rings; j++) {
            float b0 = (float)j / rings * 2 * PI, b1 = (float)(j + 1) / rings * 2 * PI;
            auto P = [&](float a, float b) -> Vector3 {
                Vector3 dir = Vector3Add(Vector3Scale(u, cosf(a)), Vector3Scale(v, sinf(a)));
                return Vector3Add(Vector3Add(c, Vector3Scale(dir, R + r * cosf(b))), Vector3Scale(ax, r * sinf(b)));
            };
            auto N = [&](float a, float b) -> Vector3 {
                Vector3 dir = Vector3Add(Vector3Scale(u, cosf(a)), Vector3Scale(v, sinf(a)));
                return Vector3Normalize(Vector3Add(Vector3Scale(dir, cosf(b)), Vector3Scale(ax, sinf(b))));
            };
            Vector3 p00 = P(a0, b0), p01 = P(a0, b1), p10 = P(a1, b0), p11 = P(a1, b1);
            Vert v00 = mkVert(p00, N(a0, b0), Mul(col, 0.96f), mat, flags, 0, 0, 0, 0);
            Vert v01 = mkVert(p01, N(a0, b1), Mul(col, 1.04f), mat, flags, 0, 0, 0, 0);
            Vert v10 = mkVert(p10, N(a1, b0), Mul(col, 0.96f), mat, flags, 0, 0, 0, 0);
            Vert v11 = mkVert(p11, N(a1, b1), Mul(col, 1.04f), mat, flags, 0, 0, 0, 0);
            emitSmoothTri(*this, 0, (int)mat, flags, v00, v10, v11);
            emitSmoothTri(*this, 0, (int)mat, flags, v00, v11, v01);
        }
    }
}

void World::glowLine(Vector3 a, Vector3 b, float thick, Col col, MatId mat, uint8_t flags) {
    Vector3 d = Vector3Subtract(b, a);
    float len = Vector3Length(d);
    if (len < 1e-4f) return;
    Vector3 dir = Vector3Scale(d, 1.0f / len);
    Vector3 up = fabsf(dir.y) > 0.95f ? Vector3{ 1, 0, 0 } : Vector3{ 0, 1, 0 };
    Vector3 right = Vector3Normalize(Vector3CrossProduct(dir, up));
    Vector3 upv = Vector3CrossProduct(right, dir);
    orientedBox(*this, 0, mat, flags, Vector3Scale(Vector3Add(a, b), 0.5f), dir, upv, right, len * .5f, thick * .5f, thick * .5f, col);
}

void World::rail(Vector3 a, Vector3 b, Col col, float post, float every) {
    Vector3 d = Vector3Subtract(b, a); d.y = 0; float len = Vector3Length(d);
    if (len < 1e-3f) return;
    Vector3 dir = Vector3Scale(d, 1.0f / len);
    int n = pzmax(1, (int)floorf(len / every));
    for (int i = 0; i <= n; i++) {
        float t = (float)i / n * len;
        Vector3 p = Vector3Add(a, Vector3Scale(dir, t));
        boxRaw(M_METAL, Vector3{ p.x, p.y + post * .5f, p.z }, Vector3{ 0.06f, post, 0.06f }, col);
    }
    Vector3 c = Vector3Scale(Vector3Add(a, b), 0.5f);
    float ang = atan2f(d.x, d.z);
    (void)ang;
    Vector3 q = { c.x, a.y + post, c.z };
    orientedBox(*this, 0, M_METAL, 0, q, dir, Vector3{ 0, 1, 0 }, Vector3Normalize(Vector3CrossProduct(dir, Vector3{ 0, 1, 0 })), len * .5f, 0.035f, 0.035f, col);
    orientedBox(*this, 0, M_METAL, 0, Vector3{ c.x, a.y + post * 0.55f, c.z }, dir, Vector3{ 0, 1, 0 }, Vector3Normalize(Vector3CrossProduct(dir, Vector3{ 0, 1, 0 })), len * .5f, 0.018f, 0.018f, Mul(col, 0.9f));
    // glass infill
    orientedBox(*this, 0, M_GLASS, 0, Vector3{ c.x, a.y + post * 0.55f, c.z }, dir, Vector3{ 0, 1, 0 }, Vector3Normalize(Vector3CrossProduct(dir, Vector3{ 0, 1, 0 })), len * .5f, post * 0.36f, 0.012f, Mul(col, 1.0f));
}

void World::stairs(Vector3 base, Vector3 dir, float width, float rise, float run, int steps, MatId mat, Col col) {
    Vector3 d = Vector3Normalize(Vector3{ dir.x, 0, dir.z });
    Vector3 side = Vector3Normalize(Vector3CrossProduct(d, Vector3{ 0, 1, 0 }));
    for (int i = 0; i < steps; i++) {
        Vector3 c = Vector3Add(base, Vector3Scale(d, run * (i + 0.5f)));
        float h = rise * (i + 1);
        c.y = base.y + h * 0.5f;
        // step block (width across)
        Vector3 sc = { fabsf(d.x) > 0.5f ? run : width, h, fabsf(d.x) > 0.5f ? width : run };
        box(mat, c, sc, Mul(col, 1.0f - 0.012f * (steps - i)), true, 0.025f);
        (void)side;
    }
}

void World::plant(Vector3 pos, float scale, Rng& rng) {
    Col pot = { 235, 240, 245, 255 };
    // saucer + tapered pot + rim + soil
    box(M_CERAMIC, Vector3{ pos.x, pos.y + 0.05f * scale, pos.z }, Vector3{ 1.0f * scale, 0.10f * scale, 1.0f * scale }, Col{ 208, 216, 224, 255 }, false, 0.03f);
    box(M_CERAMIC, Vector3{ pos.x, pos.y + 0.30f * scale, pos.z }, Vector3{ 0.86f * scale, 0.50f * scale, 0.86f * scale }, pot, false, 0.05f);
    box(M_CERAMIC, Vector3{ pos.x, pos.y + 0.56f * scale, pos.z }, Vector3{ 0.94f * scale, 0.08f * scale, 0.94f * scale }, pot, false, 0.02f);
    box(M_CARPET, Vector3{ pos.x, pos.y + 0.585f * scale, pos.z }, Vector3{ 0.78f * scale, 0.05f * scale, 0.78f * scale }, Col{ 74, 54, 38, 255 }, false, 0.0f);
    int blobs = 4 + rng.i(0, 2);
    for (int i = 0; i < blobs; i++) {
        Vector3 c = { pos.x + rng.r(-0.32f, 0.32f) * scale, pos.y + (0.80f + rng.r(0.0f, 0.55f)) * scale, pos.z + rng.r(-0.32f, 0.32f) * scale };
        float r = rng.r(0.26f, 0.46f) * scale;
        Col g = { (uint8_t)rng.i(70, 116), (uint8_t)rng.i(146, 192), (uint8_t)rng.i(54, 88), 255 };
        sphere(M_FOLIAGE, c, r, g, 7, 4, VF_WIND, 0.85f);
    }
    // dark under-tufts for depth
    for (int i = 0; i < 2; i++) {
        float a = rng.r(0, 6.283f);
        Vector3 c = { pos.x + cosf(a) * 0.24f * scale, pos.y + (0.78f + rng.r(0.0f, 0.2f)) * scale, pos.z + sinf(a) * 0.24f * scale };
        sphere(M_FOLIAGE, c, rng.r(0.14f, 0.20f) * scale, Col{ (uint8_t)rng.i(44, 64), (uint8_t)rng.i(100, 128), (uint8_t)rng.i(40, 60), 255 }, 6, 3, VF_WIND, 0.8f);
    }
    // tall leaf blades
    for (int i = 0; i < 4; i++) {
        float a = rng.r(0, 6.283f);
        Vector3 c = { pos.x + cosf(a) * 0.30f * scale, pos.y + 1.02f * scale, pos.z + sinf(a) * 0.30f * scale };
        sphere(M_FOLIAGE, c, 0.18f * scale, Col{ 96, 175, 70, 255 }, 5, 3, VF_WIND, 1.9f);
    }
    // blossoms
    if (rng.f() < 0.7f) {
        Col bl = rng.f() < 0.5f ? Col{ 246, 192, 206, 255 } : Col{ 250, 236, 172, 255 };
        for (int i = 0; i < 4; i++) {
            float a = rng.r(0, 6.283f);
            Vector3 c = { pos.x + cosf(a) * 0.26f * scale, pos.y + (1.0f + rng.r(0.0f, 0.4f)) * scale, pos.z + sinf(a) * 0.26f * scale };
            sphere(M_FOLIAGE, c, 0.07f * scale, bl, 5, 3, VF_WIND, 1.0f);
        }
    }
}

void World::tree(Vector3 pos, float height, Rng& rng) {
    // root flare + 3 tapered trunk segments with a slight lean
    float lx = rng.r(-0.05f, 0.05f) * height, lz = rng.r(-0.05f, 0.05f) * height;
    cyl(M_CARPET, pos, 0.075f * height, height * 0.12f, 1, Col{ 92, 66, 42, 255 }, 8, false, 0.058f * height);
    Vector3 p1 = { pos.x, pos.y + height * 0.11f, pos.z };
    cyl(M_CARPET, p1, 0.058f * height, height * 0.30f, 1, Col{ 108, 80, 52, 255 }, 8, false, 0.048f * height);
    Vector3 p2 = { pos.x + lx * 0.5f, pos.y + height * 0.40f, pos.z + lz * 0.5f };
    cyl(M_CARPET, p2, 0.048f * height, height * 0.30f, 1, Col{ 122, 92, 62, 255 }, 8, false, 0.036f * height);
    // layered canopy: light core + mid satellites + dark under-tufts
    Vector3 c0 = { pos.x + lx, pos.y + height * 0.74f, pos.z + lz };
    sphere(M_FOLIAGE, c0, height * rng.r(0.24f, 0.28f), Col{ (uint8_t)rng.i(84, 116), (uint8_t)rng.i(158, 196), (uint8_t)rng.i(62, 90), 255 }, 8, 5, VF_WIND, 0.80f);
    for (int i = 0; i < 7; i++) {
        float a = rng.r(0, 6.283f), rad = height * rng.r(0.15f, 0.27f);
        Vector3 c = { c0.x + cosf(a) * rad, c0.y + rng.r(-0.14f, 0.16f) * height, c0.z + sinf(a) * rad };
        sphere(M_FOLIAGE, c, height * rng.r(0.12f, 0.18f), Col{ (uint8_t)rng.i(60, 96), (uint8_t)rng.i(136, 178), (uint8_t)rng.i(48, 76), 255 }, 7, 4, VF_WIND, 0.78f);
    }
    for (int i = 0; i < 3; i++) {
        float a = rng.r(0, 6.283f);
        Vector3 c = { c0.x + cosf(a) * height * 0.18f, c0.y - height * rng.r(0.10f, 0.16f), c0.z + sinf(a) * height * 0.18f };
        sphere(M_FOLIAGE, c, height * rng.r(0.08f, 0.12f), Col{ (uint8_t)rng.i(42, 62), (uint8_t)rng.i(98, 126), (uint8_t)rng.i(38, 58), 255 }, 6, 3, VF_WIND, 0.75f);
    }
    // blossoms on most trees
    if (rng.f() < 0.65f) {
        Col bl = rng.f() < 0.5f ? Col{ 246, 192, 206, 255 } : Col{ 250, 236, 172, 255 };
        for (int i = 0; i < 4; i++) {
            float a = rng.r(0, 6.283f);
            Vector3 c = { c0.x + cosf(a) * height * rng.r(0.18f, 0.28f), c0.y + rng.r(-0.04f, 0.16f) * height, c0.z + sinf(a) * height * rng.r(0.18f, 0.28f) };
            sphere(M_FOLIAGE, c, height * 0.032f, bl, 5, 3, VF_WIND, 1.0f);
        }
    }
}

void World::lamp(Vector3 pos, float height, Col col) {
    boxRaw(M_GRAPHITE, Vector3{ pos.x, pos.y + 0.035f, pos.z }, Vector3{ 0.26f, 0.07f, 0.26f }, Col{ 30, 36, 44, 255 });
    cyl(M_GRAPHITE, pos, 0.055f, height, 1, Col{ 34, 40, 48, 255 }, 6);
    boxRaw(M_GRAPHITE, Vector3{ pos.x, pos.y + height + 0.04f, pos.z }, Vector3{ 0.5f, 0.08f, 0.22f }, Col{ 34, 40, 48, 255 });
    boxRaw(M_GLOW, Vector3{ pos.x, pos.y + height - 0.02f, pos.z }, Vector3{ 0.4f, 0.05f, 0.16f }, col);
    sphere(M_GLOW, Vector3{ pos.x, pos.y + height - 0.12f, pos.z }, 0.16f, Mul(col, 0.6f), 6, 3);
}

void World::skyline(Vector3 center, float radius, int count, float baseY, Rng& rng, Col colA, Col colB, float hMin, float hMax) {
    int prevBg = buildBg; buildBg = 1;
    for (int i = 0; i < count; i++) {
        float ang = (float)i / count * 2 * PI + rng.r(-0.06f, 0.06f);
        float rr = radius * rng.r(0.75f, 1.35f);
        Vector3 p = { center.x + cosf(ang) * rr, baseY, center.z + sinf(ang) * rr };
        float w = rng.r(9, 22), d = rng.r(9, 22), h = rng.r(hMin, hMax) * (0.7f + 0.6f * rng.f());
        float t = rng.f();
        Col c = { cbyte(lerpf(colA.r / 255.0f, colB.r / 255.0f, t)), cbyte(lerpf(colA.g / 255.0f, colB.g / 255.0f, t)), cbyte(lerpf(colA.b / 255.0f, colB.b / 255.0f, t)), 255 };
        c = Mul(c, rng.r(0.82f, 1.05f));
        WorldBuildChunk* save = nullptr; (void)save;
        // emit into backdrop
        Vector3 bmin = { p.x - w * .5f, baseY, p.z - d * .5f }, bmax = { p.x + w * .5f, baseY + h, p.z + d * .5f };
        // build via temp verts appended to bgChunk
        orientedBox(*this, 0, M_TOWER, 0, Vector3{ p.x, baseY + h * .5f, p.z }, Vector3{ 1, 0, 0 }, Vector3{ 0, 1, 0 }, Vector3{ 0, 0, 1 }, w * .5f, h * .5f, d * .5f, c);
        // roof detail
        orientedBox(*this, 0, M_GRAPHITE, 0, Vector3{ p.x, baseY + h + 0.6f, p.z }, Vector3{ 1, 0, 0 }, Vector3{ 0, 1, 0 }, Vector3{ 0, 0, 1 }, w * .42f, 0.6f, d * .42f, Col{ 150, 165, 180, 255 });
        if (rng.f() < 0.55f) {
            // antenna spire
            float sh = rng.r(8, 26);
            orientedBox(*this, 0, M_GRAPHITE, 0, Vector3{ p.x, baseY + h + sh * .5f, p.z }, Vector3{ 1, 0, 0 }, Vector3{ 0, 1, 0 }, Vector3{ 0, 0, 1 }, 0.35f, sh * .5f, 0.35f, Col{ 210, 220, 230, 255 });
            orientedBox(*this, 0, M_GLOW, VF_PULSE, Vector3{ p.x, baseY + h + sh + 0.6f, p.z }, Vector3{ 1, 0, 0 }, Vector3{ 0, 1, 0 }, Vector3{ 0, 0, 1 }, 0.5f, 0.5f, 0.5f, Col{ 255, 80, 80, 255 });
        }
        (void)bmin; (void)bmax;
    }
    buildBg = prevBg;
}

void World::frame(Vector3 pos, float yaw, float w, float h, float thick, Col col, MatId mat) {
    Vector3 f = { sinf(yaw), 0, cosf(yaw) };
    Vector3 r = { cosf(yaw), 0, -sinf(yaw) };
    Vector3 up = { 0, 1, 0 };
    // backing slab slightly behind
    Vector3 c = Vector3Subtract(pos, Vector3Scale(f, 0.06f));
    orientedBox(*this, 0, mat, 0, c, r, up, f, w * .5f + thick, h * .5f + thick, 0.05f, col);
}

void World::holoSign(Vector3 pos, float yaw, float w, float h, const char* text, const char* sub, uint32_t color, int kind) {
    SignEnt s; s.pos = pos; s.w = w; s.h = h; s.text = text; s.sub = sub ? sub : ""; s.color = color; s.kind = kind;
    s.right = { cosf(yaw), 0, -sinf(yaw) };
    s.up = { 0, 1, 0 };
    s.slot = (int)signs.size();
    signs.push_back(s);
    int slot = s.slot & 7;
    float v0 = (float)slot / 8.0f + 0.003f, v1 = (float)(slot + 1) / 8.0f - 0.003f;
    Vector3 fw = { sinf(yaw), 0, cosf(yaw) };
    Vector3 rw = Vector3Scale(s.right, w * .5f), uh = Vector3Scale(s.up, h * .5f);
    Vector3 a = Vector3Add(Vector3Subtract(pos, rw), Vector3Negate(uh));
    Vector3 b = Vector3Add(Vector3Add(pos, rw), Vector3Negate(uh));
    Vector3 c = Vector3Add(Vector3Add(pos, rw), uh);
    Vector3 d = Vector3Add(Vector3Subtract(pos, rw), uh);
    Vector3 q[4] = { a, b, c, d };
    Vector2 uv[4] = { { 0.003f, v0 }, { 0.997f, v0 }, { 0.997f, v1 }, { 0.003f, v1 } };
    Col cc = { (uint8_t)((color >> 16) & 255), (uint8_t)((color >> 8) & 255), (uint8_t)(color & 255), 255 };
    emitPoly(*this, 2, (int)M_HOLOGRAM, 0, q, 4, fw, cc, uv, 0.0f, (float)slot / 8.0f);
    float bar = 0.04f;
    orientedBox(*this, 0, M_GLOW, 0, Vector3Add(pos, Vector3{ 0,  h * .5f + bar, 0 }), s.right, s.up, fw, w * .5f + bar, bar, 0.012f, Mul(cc, 0.75f));
    orientedBox(*this, 0, M_GLOW, 0, Vector3Add(pos, Vector3{ 0, -h * .5f - bar, 0 }), s.right, s.up, fw, w * .5f + bar, bar, 0.012f, Mul(cc, 0.75f));
    // hanger back plate
    orientedBox(*this, 0, M_GRAPHITE, 0, Vector3Subtract(pos, Vector3Scale(fw, 0.07f)), s.right, s.up, fw, w * .5f + bar * 2.0f, h * .5f + bar * 2.6f, 0.03f, Col{ 26, 32, 42, 255 });
}

// ============================================================ gameplay entities
void World::addPad(Vector3 pos, Vector3 dir, float power, int type) {
    Pad p; p.pos = pos; p.dir = Vector3Normalize(dir); p.power = power; p.type = type; pads.push_back(p);
    // visual: glowing pad plate + chevrons
    Col c = type == 0 ? Col{ 40, 235, 255, 255 } : Col{ 255, 205, 60, 255 };
    box(M_GLOW, Vector3Add(pos, Vector3{ 0, 0.02f, 0 }), Vector3{ 1.5f, 0.06f, 1.5f }, c, false, 0.02f, VF_PULSE);
    Vector3 side = Vector3CrossProduct(p.dir, Vector3{ 0, 1, 0 });
    for (int i = 0; i < 3; i++) {
        float t = -0.55f + i * 0.5f;
        Vector3 bc = Vector3Add(pos, Vector3{ 0, 0.09f, 0 });
        bc = Vector3Add(bc, Vector3Scale(p.dir, t));
        orientedBox(*this, 0, M_GRAPHITE, 0, bc, p.dir, Vector3{ 0, 1, 0 }, side, 0.07f, 0.035f, 0.42f, Col{ 20, 26, 34, 255 });
    }
}

void World::addWallRun(Vector3 center, Vector3 size, Vector3 normal, bool visual) {
    WallRunStrip s; s.trigger = BoxOf(center, size.x, size.y, size.z);
    s.n = Vector3Normalize(Vector3{ normal.x, 0, normal.z });
    s.t = Vector3Normalize(Vector3CrossProduct(Vector3{ 0, 1, 0 }, s.n)); // tangent along wall
    wallruns.push_back(s);
    if (visual) {
        // three glowing chevron arrows along the wall + strip
        Vector3 c = Vector3Subtract(center, Vector3Scale(s.n, size.x * .5f + 0.02f));
        float len = (fabsf(s.n.x) > 0.5f) ? size.z : size.x;
        Col cy = { 60, 235, 255, 255 };
        Vector3 up = { 0, 1, 0 };
        float ty = center.y - 0.15f;
        orientedBox(*this, 0, M_GLOW, VF_PULSE, Vector3{ c.x, ty, c.z }, s.t, up, s.n, len * .42f, 0.05f, 0.02f, cy);
        for (int i = 0; i < 3; i++) {
            float off = (i - 1) * len * 0.36f;
            Vector3 base = Vector3Add(Vector3{ c.x, ty + 0.28f, c.z }, Vector3Scale(s.t, off + len * 0.4f));
            orientedBox(*this, 0, M_GLOW, VF_PULSE, base, Vector3Add(s.t, Vector3Scale(s.n, 0.0f)), up, s.n, 0.11f, 0.05f, 0.02f, cy);
            Vector3 base2 = Vector3Add(Vector3{ c.x, ty + 0.28f, c.z }, Vector3Scale(s.t, off + len * 0.4f));
            orientedBox(*this, 0, M_GLOW, VF_PULSE, Vector3Add(base2, Vector3Scale(s.t, -0.10f)), up, Vector3Add(s.t, Vector3Scale(s.n, 0.7f)), s.n, 0.06f, 0.05f, 0.02f, cy);
        }
    }
}

void World::addOrb(Vector3 p) {
    OrbEnt o; o.pos = p; o.phase = (float)(orbs.size() * 1.7f); o.taken = false; orbs.push_back(o);
    orbCount = (int)orbs.size();
}

void World::addCheck(Vector3 p, float yaw) {
    CheckEnt c; c.pos = p; c.yaw = yaw; c.hit = false; checks.push_back(c);
    // visual: slim gate posts + glow beam
    Vector3 f = { sinf(yaw), 0, cosf(yaw) };
    Vector3 r = { cosf(yaw), 0, -sinf(yaw) };
    Vector3 l = Vector3Add(p, Vector3Scale(r, -1.6f)), rr = Vector3Add(p, Vector3Scale(r, 1.6f));
    box(M_CERAMIC, Vector3{ l.x, p.y + 1.3f, l.z }, Vector3{ 0.18f, 2.6f, 0.18f }, Col{ 240, 245, 250, 255 }, false, 0.03f);
    box(M_CERAMIC, Vector3{ rr.x, p.y + 1.3f, rr.z }, Vector3{ 0.18f, 2.6f, 0.18f }, Col{ 240, 245, 250, 255 }, false, 0.03f);
    box(M_GLOW, Vector3{ p.x, p.y + 2.62f, p.z }, Vector3{ 3.38f, 0.10f, 0.12f }, Col{ 60, 235, 255, 255 }, false, 0.02f, VF_PULSE);
    (void)f;
}

void World::addLaser(Vector3 a, Vector3 b, float period, float phase, float duty) {
    LaserEnt l; l.a = a; l.b = b; l.period = period; l.phase = phase; l.duty = duty; lasers.push_back(l);
}

int World::addMover(Vector3 base, Vector3 size, Vector3 delta, float period, float phase, MatId mat, Col col) {
    MoverEnt m; m.base = base; m.size = size; m.delta = delta; m.period = period; m.phase = phase; m.mat = mat; m.col = col; m.pos = base;
    movers.push_back(m);
    Solid sd; sd.kind = 2; sd.b = BoxOf(base, size.x, size.y, size.z); sd.mover = (int)movers.size() - 1;
    solids.push_back(sd);
    movers.back().solidIdx = (int)solids.size() - 1;
    return (int)movers.size() - 1;
}

void World::setStart(Vector3 p, float yaw) { start = p; startYaw = yaw; }
void World::setFinish(Vector3 p, float yaw) { finishPos = p; finishYaw = yaw; }

// ============================================================ finalize
void World::finalize() {
    // ---- grid dims
    int minGx = 1 << 20, maxGx = -(1 << 20), minGz = 1 << 20, maxGz = -(1 << 20);
    for (auto& kv : bchunks) {
        int key = kv.first; int gx = key % 8192 - CHUNK_OFF, gz = key / 8192 - CHUNK_OFF;
        if (kv.second.empty) continue;
        minGx = std::min(minGx, gx); maxGx = std::max(maxGx, gx);
        minGz = std::min(minGz, gz); maxGz = std::max(maxGz, gz);
    }
    if (minGx > maxGx) { minGx = maxGx = 0; minGz = maxGz = 0; }
    gx0 = minGx; gz0 = minGz; gnx = maxGx - minGx + 1; gnz = maxGz - minGz + 1;
    cellAdj.assign((size_t)gnx * gnz * 4, 0);
    cellSeen.assign((size_t)gnx * gnz, 0);

    // ---- solid spatial grid
    sgx0 = 1 << 20; sgz0 = 1 << 20; int sgx1 = -(1 << 20), sgz1 = -(1 << 20);
    for (auto& s : solids) {
        sgx0 = std::min(sgx0, (int)floorf(s.b.mn.x / cellSize)); sgx1 = std::max(sgx1, (int)floorf(s.b.mx.x / cellSize));
        sgz0 = std::min(sgz0, (int)floorf(s.b.mn.z / cellSize)); sgz1 = std::max(sgz1, (int)floorf(s.b.mx.z / cellSize));
    }
    if (sgx0 > sgx1) { sgx0 = sgx1 = 0; sgz0 = sgz1 = 0; }
    sgx0 -= 1; sgz0 -= 1; sgx1 += 1; sgz1 += 1;
    sgnx = sgx1 - sgx0 + 1; sgnz = sgz1 - sgz0 + 1;
    solidGrid.assign((size_t)sgnx * sgnz, {});
    for (int i = 0; i < (int)solids.size(); i++) {
        auto& s = solids[i];
        int x0 = (int)floorf(s.b.mn.x / cellSize), x1 = (int)floorf(s.b.mx.x / cellSize);
        int z0 = (int)floorf(s.b.mn.z / cellSize), z1 = (int)floorf(s.b.mx.z / cellSize);
        for (int z = z0; z <= z1; z++) for (int x = x0; x <= x1; x++) {
            if (x < sgx0 || z < sgz0 || x > sgx1 || z > sgz1) continue;
            solidGrid[(size_t)(z - sgz0) * sgnx + (x - sgx0)].push_back(i);
        }
    }

    // ---- build index buffers (static)
    std::vector<uint32_t> allIdx; allIdx.reserve(60000);
    chunks.clear(); bgChunks.clear();
    auto exportChunk = [&](int key, WorldBuildChunk& b, bool bg) {
        Chunk c; c.bounds = b.bounds; c.bg = bg;
        if (bg) { c.gx = 0; c.gz = 0; } else { c.gx = key % 8192 - CHUNK_OFF; c.gz = key / 8192 - CHUNK_OFF; }
        int nr = 0;
        auto addRange = [&](int bucket, int mat, const std::vector<uint32_t>& arr) {
            if (arr.empty()) return;
            ChunkRange r; r.mat = (uint8_t)(mat | (bucket << 6));
            r.off = (uint32_t)allIdx.size(); r.count = (uint32_t)arr.size();
            allIdx.insert(allIdx.end(), arr.begin(), arr.end());
            if (nr < 8) c.ranges[nr++] = r;
        };
        for (int mat = 0; mat < M_COUNT; mat++) addRange(0, mat, b.idx[mat]);
        for (int mat = 0; mat < M_COUNT; mat++) addRange(1, mat, b.idxGlass[mat]);
        addRange(2, 0, b.idxHolo);
        c.nRanges = nr;
        if (nr > 0) { if (bg) bgChunks.push_back(c); else chunks.push_back(c); }
    };
    // deterministic order
    std::vector<int> keys; keys.reserve(bchunks.size());
    for (auto& kv : bchunks) if (!kv.second.empty) keys.push_back(kv.first);
    std::sort(keys.begin(), keys.end());
    for (int k : keys) exportChunk(k, bchunks[k], false);
    if (!bgChunk.empty) {
        // bgChunk ranges: idx arrays stored in dialog; only mat buckets
        exportChunk(0, bgChunk, true);
    }

    // ---- dynamic cube meshes for movers
    struct DynRange { uint32_t vBase, vCount, iOff, iCount; };
    std::vector<DynRange> dynRanges(movers.size());
    for (size_t mi = 0; mi < movers.size(); mi++) {
        MoverEnt& m = movers[mi];
        size_t v0 = dynVerts.size(), i0 = dynIdx.size();
        // build a plain beveled box centered at origin (size m.size)
        World tmp; tmp.cellSize = cellSize;
        // generate directly into dyn arrays using a temporary vertex/index list through orientedBox on a scratch World
        tmp.verts.clear();
        orientedBox(tmp, 0, m.mat, m.flags, Vector3{ 0, 0, 0 }, Vector3{ 1, 0, 0 }, Vector3{ 0, 1, 0 }, Vector3{ 0, 0, 1 }, m.size.x * .5f, m.size.y * .5f, m.size.z * .5f, m.col);
        // tmp.bchunks now holds indices into tmp.verts; flatten
        for (auto& kv : tmp.bchunks) {
            for (int mat = 0; mat < M_COUNT; mat++) for (uint32_t ix : kv.second.idx[mat]) dynIdx.push_back((uint32_t)v0 + ix);
            for (int mat = 0; mat < M_COUNT; mat++) for (uint32_t ix : kv.second.idxGlass[mat]) dynIdx.push_back((uint32_t)v0 + ix);
            for (uint32_t ix : kv.second.idxHolo) dynIdx.push_back((uint32_t)v0 + ix);
        }
        dynVerts.insert(dynVerts.end(), tmp.verts.begin(), tmp.verts.end());
        m.idxOff = (uint32_t)i0; m.idxCount = (uint32_t)(dynIdx.size() - i0);
        dynRanges[mi] = { (uint32_t)v0, (uint32_t)tmp.verts.size(), (uint32_t)i0, (uint32_t)(dynIdx.size() - i0) };
        if (m.solidIdx >= 0) solids[m.solidIdx].b = BoxOf(m.pos, m.size.x, m.size.y, m.size.z);
    }
    dynBase = (uint32_t)verts.size();       // dynamic verts appended after static
    dynIdxBase = (uint32_t)allIdx.size();   // dynamic indices appended after static
    for (uint32_t& ix : dynIdx) ix += dynBase;

    // ---- self check (debug)
    {
        int oor = 0, oob = 0, tot = 0;
        for (auto& c : chunks) for (int ri = 0; ri < c.nRanges; ri++) {
            const ChunkRange& r = c.ranges[ri];
            if (r.off + r.count > allIdx.size()) { TraceLog(LOG_ERROR, "range OOB chunk range off=%u cnt=%u total=%u", r.off, r.count, (unsigned)allIdx.size()); continue; }
            for (uint32_t k = 0; k < r.count; k++) {
                tot++; uint32_t ix = allIdx[r.off + k];
                if (ix >= verts.size()) { oor++; continue; }
                const Vert& vv = verts[ix];
                if (vv.x < c.bounds.mn.x - 0.01f || vv.x > c.bounds.mx.x + 0.01f || vv.y < c.bounds.mn.y - 0.01f || vv.y > c.bounds.mx.y + 0.01f || vv.z < c.bounds.mn.z - 0.01f || vv.z > c.bounds.mx.z + 0.01f) oob++;
            }
        }
        TraceLog(LOG_INFO, "IDXCHECK total=%d outOfRange=%d outOfBounds=%d verts=%d idx=%d", tot, oor, oob, (int)verts.size(), (int)allIdx.size());
        if (!verts.empty()) TraceLog(LOG_INFO, "V0 (%.2f,%.2f,%.2f) mat=%d ; Vlast (%.2f,%.2f,%.2f) mat=%d", verts[0].x, verts[0].y, verts[0].z, (int)verts[0].mat, verts.back().x, verts.back().y, verts.back().z, (int)verts.back().mat);
    }
    // ---- upload
    if (!allIdx.empty() || !verts.empty()) {
        glGenBuffers(1, &vbo); glBindBuffer(GL_ARRAY_BUFFER, vbo);
        glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)((verts.size() + dynVerts.size()) * sizeof(Vert)), nullptr, GL_STATIC_DRAW);
        glBufferSubData(GL_ARRAY_BUFFER, 0, (GLsizeiptr)(verts.size() * sizeof(Vert)), verts.data());
        if (!dynVerts.empty()) glBufferSubData(GL_ARRAY_BUFFER, (GLintptr)(verts.size() * sizeof(Vert)), (GLsizeiptr)(dynVerts.size() * sizeof(Vert)), dynVerts.data());
        glGenBuffers(1, &ebo); glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ebo);
        glBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)((allIdx.size() + dynIdx.size()) * sizeof(uint32_t)), nullptr, GL_STATIC_DRAW);
        glBufferSubData(GL_ELEMENT_ARRAY_BUFFER, 0, (GLsizeiptr)(allIdx.size() * sizeof(uint32_t)), allIdx.data());
        if (!dynIdx.empty()) glBufferSubData(GL_ELEMENT_ARRAY_BUFFER, (GLintptr)(allIdx.size() * sizeof(uint32_t)), (GLsizeiptr)(dynIdx.size() * sizeof(uint32_t)), dynIdx.data());
        // VAO with the shared vertex layout (must match render.cpp/uber.vs locations)
        glGenVertexArrays(1, &vao);
        glBindVertexArray(vao);
        glBindBuffer(GL_ARRAY_BUFFER, vbo);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, ebo);
        glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 32, (void*)0);
        glVertexAttribPointer(1, 4, GL_BYTE, GL_TRUE, 32, (void*)12);
        glVertexAttribPointer(2, 4, GL_UNSIGNED_BYTE, GL_TRUE, 32, (void*)16);
        glVertexAttribPointer(3, 2, GL_UNSIGNED_BYTE, GL_TRUE, 32, (void*)20);
        glVertexAttribPointer(4, 2, GL_UNSIGNED_SHORT, GL_TRUE, 32, (void*)22);
        glVertexAttribPointer(5, 4, GL_UNSIGNED_BYTE, GL_TRUE, 32, (void*)26);
        for (int ai = 0; ai < 6; ai++) glEnableVertexAttribArray(ai);
        glBindVertexArray(0);
        glBindBuffer(GL_ARRAY_BUFFER, 0); glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
    }

    // ---- cell adjacency by ray sampling
    const int CS = cellSize;
    float yMin = 1e9f, yMax = -1e9f;
    for (auto& c : chunks) { yMin = pzmin(yMin, c.bounds.mn.y); yMax = pzmax(yMax, c.bounds.mx.y); }
    if (yMin > yMax) { yMin = 0; yMax = 6; }
    auto adjTest = [&](int ax, int az, int bx, int bz) -> bool {
        // sample points across shared face
        float fx = (std::max(ax, bx) * CS), fz = (std::max(az, bz) * CS);
        bool verticalFace = (ax != bx);
        for (int l = 0; l < 3; l++) {
            float t = 0.22f + 0.28f * l;
            for (int h = 0; h < 7; h++) {
                float y = yMin + (yMax - yMin) * (0.06f + 0.14f * h);
                Vector3 a, b, off;
                if (verticalFace) {
                    float z = (az + t) * CS;
                    off = Vector3{ 0, 0, 0 };
                    a = { fx - CS * 0.35f, y, z }; b = { fx + CS * 0.35f, y, z };
                } else {
                    float x = (ax + t) * CS;
                    a = { x, y, fz - CS * 0.35f }; b = { x, y, fz + CS * 0.35f };
                }
                if (!rayBlocked(a, b)) return true;
            }
        }
        return false;
    };
    for (int gz = gz0; gz < gz0 + gnz; gz++) for (int gx = gx0; gx < gx0 + gnx; gx++) {
        int ci = (gz - gz0) * gnx + (gx - gx0);
        // NOTE: empty cells are valid open-space nodes so visibility can travel between far chunks
        if (gx + 1 < gx0 + gnx && adjTest(gx, gz, gx + 1, gz)) {
            cellAdj[ci * 4 + 0] = 1;
            int cj = (gz - gz0) * gnx + (gx + 1 - gx0);
            cellAdj[cj * 4 + 1] = 1;
        }
        if (gz + 1 < gz0 + gnz && adjTest(gx, gz, gx, gz + 1)) {
            cellAdj[ci * 4 + 2] = 1;
            int cj = (gz + 1 - gz0) * gnx + (gx - gx0);
            cellAdj[cj * 4 + 3] = 1;
        }
    }
    moveMovers(0.0f);
}

void World::clearRuntime() {
    // nothing yet (sign atlas handled by ui)
}

// ============================================================ collision helpers
static bool rayBoxHit(Vector3 o, Vector3 d, const Box& b, float maxT) {
    float tmin = 0.0f, tmax = maxT;
    for (int i = 0; i < 3; i++) {
        float oo = i == 0 ? o.x : (i == 1 ? o.y : o.z);
        float dd = i == 0 ? d.x : (i == 1 ? d.y : d.z);
        float mn = i == 0 ? b.mn.x : (i == 1 ? b.mn.y : b.mn.z);
        float mx = i == 0 ? b.mx.x : (i == 1 ? b.mx.y : b.mx.z);
        if (fabsf(dd) < 1e-8f) { if (oo < mn || oo > mx) return false; continue; }
        float t1 = (mn - oo) / dd, t2 = (mx - oo) / dd;
        if (t1 > t2) std::swap(t1, t2);
        tmin = pzmax(tmin, t1); tmax = pzmin(tmax, t2);
        if (tmin > tmax) return false;
    }
    return tmin <= maxT;
}

bool World::rayBlocked(Vector3 a, Vector3 b) const {
    Vector3 d = Vector3Subtract(b, a); float len = Vector3Length(d); if (len < 1e-4f) return false;
    d = Vector3Scale(d, 1.0f / len);
    for (auto& s : solids) { if (s.kind == 1) continue; if (rayBoxHit(a, d, s.b, len)) return true; }
    return false;
}

void World::querySolids(Box area, std::vector<int>& out) const {
    out.clear();
    if (solidGrid.empty()) return;
    int x0 = (int)floorf(area.mn.x / cellSize), x1 = (int)floorf(area.mx.x / cellSize);
    int z0 = (int)floorf(area.mn.z / cellSize), z1 = (int)floorf(area.mx.z / cellSize);
    int last = -1;
    for (int z = z0; z <= z1; z++) for (int x = x0; x <= x1; x++) {
        if (x < sgx0 || z < sgz0 || x > sgx0 + sgnx - 1 || z > sgz0 + sgnz - 1) continue;
        auto& vec = solidGrid[(size_t)(z - sgz0) * sgnx + (x - sgx0)];
        for (int i : vec) {
            if (i == last) continue;
            if (!BoxOverlap(area, solids[i].b)) continue;
            // dedupe (same solid can appear in multiple cells)
            bool dup = false; for (int j : out) if (j == i) { dup = true; break; }
            if (!dup) { out.push_back(i); last = i; }
        }
    }
}

float World::rampHeight(const Solid& s, float x, float z) const {
    Vector3 rel = { x - s.rampO.x, 0, z - s.rampO.z };
    float t = Vector3DotProduct(rel, s.rampDir) / pzmax(s.rampLen, 1e-4f);
    if (t < 0 || t > 1) return -1e9f;
    // lateral extent
    float lat = fabsf(rel.x * s.rampDir.z - rel.z * s.rampDir.x);
    if (lat > (fabsf(s.rampDir.x) > 0.5f ? (s.b.mx.z - s.b.mn.z) : (s.b.mx.x - s.b.mn.x)) * 0.5f) return -1e9f;
    return lerpf(s.h0, s.h1, t);
}

float World::floorAt(float x, float z, float footY, float radius, const Solid** hitSolid) const {
    float best = -1e9f;
    Box q = { Vector3{ x - radius, footY - 0.7f, z - radius }, Vector3{ x + radius, footY + 0.5f, z + radius } };
    querySolids(q, gQueryScratch);
    for (int si : gQueryScratch) {
        const Solid& s = solids[si];
        if (s.kind == 1) {
            float h = rampHeight(s, x, z);
            if (h > -1e8f && h <= footY + 0.47f && h > best) { best = h; if (hitSolid) *hitSolid = &s; }
            continue;
        }
        if (x + radius < s.b.mn.x || x - radius > s.b.mx.x || z + radius < s.b.mn.z || z - radius > s.b.mx.z) continue;
        float top = s.b.mx.y;
        if (top <= footY + 0.47f && top > best) {
            // avoid catching floors far below only if there's something nearer above
            best = top; if (hitSolid) *hitSolid = &s;
        }
    }
    return best;
}

float World::ceilAt(float x, float z, float headY, float radius) const {
    float best = 1e9f;
    Box q = { Vector3{ x - radius, headY - 0.05f, z - radius }, Vector3{ x + radius, headY + 2.0f, z + radius } };
    querySolids(q, gQueryScratch);
    for (int si : gQueryScratch) {
        const Solid& s = solids[si];
        if (s.kind == 1) continue;
        if (x + radius < s.b.mn.x || x - radius > s.b.mx.x || z + radius < s.b.mn.z || z - radius > s.b.mx.z) continue;
        if (s.b.mn.y >= headY - 0.08f && s.b.mn.y < best) best = s.b.mn.y;
    }
    return best;
}

void World::moveMovers(float t) {
    for (size_t i = 0; i < movers.size(); i++) {
        MoverEnt& m = movers[i];
        float ph = 2 * PI * (t / pzmax(m.period, 0.01f) + 0.5f * 0 + m.phase);
        float s = 0.5f - 0.5f * cosf(ph);            // 0..1 smooth
        m.pos = Vector3Add(m.base, Vector3Scale(m.delta, s));
        if (m.solidIdx >= 0) { solids[m.solidIdx].b = BoxOf(m.pos, m.size.x, m.size.y, m.size.z); }
    }
}

Vector3 World::moverVel(int i, float t) const {
    const MoverEnt& m = movers[i];
    float ph = 2 * PI * (t / pzmax(m.period, 0.01f) + m.phase);
    float v = 0.5f * sinf(ph) * 2 * PI / pzmax(m.period, 0.01f);
    return Vector3Scale(m.delta, v);
}

// ============================================================ visibility
void World::computeVisibility(Vector3 p) {
    if (cellSeen.empty()) return;
    memset(cellSeen.data(), 0, cellSeen.size());
    int pgx = (int)floorf(p.x / cellSize) - gx0, pgz = (int)floorf(p.z / cellSize) - gz0;
    // BFS over cells from player cell; depth limit 8
    struct Node { int x, z, d; };
    static std::vector<Node> q; q.clear();
    auto push = [&](int x, int z, int d) {
        if (x < 0 || z < 0 || x >= gnx || z >= gnz) return;
        int i = z * gnx + x;
        if (cellSeen[i]) return;
        cellSeen[i] = 1; q.push_back({ x, z, d });
    };
    if (pgx >= 0 && pgz >= 0 && pgx < gnx && pgz < gnz) {
        for (int dz = -1; dz <= 1; dz++) for (int dx = -1; dx <= 1; dx++) push(pgx + dx, pgz + dz, 0);
    } else {
        // player outside grid: mark all cells within 2 cells of the player
        for (int z = 0; z < gnz; z++) for (int x = 0; x < gnx; x++)
            if (abs(x - pgx) <= 2 && abs(z - pgz) <= 2) cellSeen[z * gnx + x] = 1;
    }
    for (size_t head = 0; head < q.size(); head++) {
        Node n = q[head];
        if (n.d >= 8) continue;
        int ci = n.z * gnx + n.x;
        static const int dxs[4] = { 1, -1, 0, 0 }, dzs[4] = { 0, 0, 1, -1 };
        for (int k = 0; k < 4; k++) {
            if (!cellAdj[ci * 4 + k]) continue;
            push(n.x + dxs[k], n.z + dzs[k], n.d + 1);
        }
    }
}

bool World::cellVisible(int gx, int gz) const {
    int x = gx - gx0, z = gz - gz0;
    if (x < 0 || z < 0 || x >= gnx || z >= gnz) return false;
    return cellSeen[(size_t)z * gnx + x] != 0;
}

// ============================================================ bob-authored meshes (.pzmesh)
struct PzMeshFile { std::vector<Vert> v; std::vector<uint32_t> idx; bool ok = false; };
static std::unordered_map<std::string, PzMeshFile> gMeshCache;

static const PzMeshFile& pzLoadMesh(const char* path) {
    auto it = gMeshCache.find(path);
    if (it != gMeshCache.end()) return it->second;
    PzMeshFile& m = gMeshCache[path];
    int sz = 0;
    unsigned char* d = LoadFileData(path, &sz);
    if (!d) { TraceLog(LOG_WARNING, "meshFile: missing %s", path); return m; }
    if (sz < 12 || memcmp(d, "PZM1", 4) != 0) { UnloadFileData(d); TraceLog(LOG_WARNING, "meshFile: not a pzmesh: %s", path); return m; }
    uint32_t nv = 0, ni = 0;
    memcpy(&nv, d + 4, 4); memcpy(&ni, d + 8, 4);
    if (nv == 0 || nv > 200000 || ni == 0 || ni > 600000 || (size_t)sz < 12 + (size_t)nv * 32 + (size_t)ni * 4) {
        UnloadFileData(d); TraceLog(LOG_WARNING, "meshFile: bad sizes in %s (nv=%u ni=%u)", path, nv, ni); return m;
    }
    m.v.resize(nv); memcpy(m.v.data(), d + 12, (size_t)nv * 32);
    m.idx.resize(ni); memcpy(m.idx.data(), d + 12 + (size_t)nv * 32, (size_t)ni * 4);
    UnloadFileData(d);
    m.ok = true;
    return m;
}

bool World::meshFile(const char* path, Vector3 pos, float yawDeg, float scale, Col tint) {
    const PzMeshFile& m = pzLoadMesh(path);
    if (!m.ok) return false;
    float a = yawDeg * DEG2RAD, c = cosf(a), s = sinf(a);
    float tr = tint.r / 255.0f, tg = tint.g / 255.0f, tb = tint.b / 255.0f;
    std::vector<Vert> tv(m.v.size());
    for (size_t i = 0; i < m.v.size(); i++) {
        const Vert& in = m.v[i];
        Vert& o = tv[i];
        o = in;
        float px = in.x * scale, py = in.y * scale, pz = in.z * scale;
        o.x = px * c + pz * s + pos.x;
        o.y = py + pos.y;
        o.z = -px * s + pz * c + pos.z;
        float nx = in.nx / 127.0f, ny = in.ny / 127.0f, nz = in.nz / 127.0f;
        float rx = nx * c + nz * s, rz = -nx * s + nz * c;
        o.nx = (int8_t)lroundf(clampf(rx, -1.0f, 1.0f) * 127.0f);
        o.ny = (int8_t)lroundf(clampf(ny, -1.0f, 1.0f) * 127.0f);
        o.nz = (int8_t)lroundf(clampf(rz, -1.0f, 1.0f) * 127.0f);
        o.r = (uint8_t)clampf(in.r * tr, 0.0f, 255.0f);
        o.g = (uint8_t)clampf(in.g * tg, 0.0f, 255.0f);
        o.b = (uint8_t)clampf(in.b * tb, 0.0f, 255.0f);
    }
    for (size_t t = 0; t + 2 < m.idx.size(); t += 3) {
        uint32_t ia = m.idx[t], ib = m.idx[t + 1], ic = m.idx[t + 2];
        if (ia >= tv.size() || ib >= tv.size() || ic >= tv.size()) continue;
        const Vert& A = tv[ia]; const Vert& B = tv[ib]; const Vert& Cc = tv[ic];
        int mat = A.mat;
        int bucket = (mat == (int)M_GLASS || mat == (int)M_WATER) ? 1 : 0;
        addTriV(*this, bucket, mat, A, B, Cc);
    }
    return true;
}
