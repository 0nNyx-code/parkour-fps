// PARKOUR//ZERO v3 — core types & math helpers
#pragma once
#include "raylib.h"
#include "raymath.h"
#include <GLES3/gl3.h>
#include <cstdint>
#include <cstring>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <string>
#include <algorithm>
#include <functional>

#ifndef GL_TEXTURE_SWIZZLE_RGBA
#define GL_TEXTURE_SWIZZLE_RGBA 0x8E46
#endif
#ifndef GL_RG8
#define GL_RG8 0x822B
#endif
#ifndef GL_R8
#define GL_R8 0x8229
#endif

#define PZ_VERSION "3.0.0"
#define PZ_TITLE   "PARKOUR//ZERO"

#if defined(__ANDROID__)
  #define PZ_ANDROID 1
#endif
#if defined(__EMSCRIPTEN__)
  #define PZ_WEB 1
#endif
#if !defined(PZ_ANDROID) && !defined(PZ_WEB)
  #define PZ_DESKTOP 1
#endif

// ---------------------------------------------------------------- scalar math
inline float clampf(float v, float a, float b) { return v < a ? a : (v > b ? b : v); }
inline float lerpf(float a, float b, float t) { return a + (b - a) * t; }
inline float smooth01(float t) { t = clampf(t, 0, 1); return t * t * (3.0f - 2.0f * t); }
inline float dampf(float cur, float target, float lambda, float dt) { return lerpf(cur, target, 1.0f - expf(-lambda * dt)); }
inline float wrapPi(float a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
inline float angDiff(float a, float b) { return wrapPi(a - b); }
inline float approach(float cur, float target, float maxDelta) {
    float d = target - cur;
    if (d > maxDelta) d = maxDelta; else if (d < -maxDelta) d = -maxDelta;
    return cur + d;
}
inline float pzmin(float a, float b) { return a < b ? a : b; }
inline float pzmax(float a, float b) { return a > b ? a : b; }

// ---------------------------------------------------------------- colours
struct Col { uint8_t r, g, b, a; };
inline uint8_t cbyte(float v) { float f = v * 255.0f + 0.5f; return (uint8_t)(f < 0 ? 0 : (f > 255 ? 255 : f)); }
// hex in sRGB; mul optional brightness multiplier; ao 0..1
inline Col Hex(uint32_t h, float mul = 1.0f, float ao = 1.0f) {
    Col c;
    c.r = cbyte(((h >> 16) & 255) / 255.0f * mul);
    c.g = cbyte(((h >> 8) & 255) / 255.0f * mul);
    c.b = cbyte((h & 255) / 255.0f * mul);
    c.a = cbyte(ao);
    return c;
}
inline Col Mul(Col c, float mul) { c.r = cbyte(c.r / 255.0f * mul); c.g = cbyte(c.g / 255.0f * mul); c.b = cbyte(c.b / 255.0f * mul); return c; }

// ---------------------------------------------------------------- rng
struct Rng {
    uint32_t s;
    explicit Rng(uint32_t seed = 1) : s(seed ? seed : 1) {}
    uint32_t u() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
    float f() { return (u() & 0xFFFFFF) / 16777216.0f; }
    float r(float a, float b) { return a + (b - a) * f(); }
    int i(int a, int b) { return a + (int)(u() % (uint32_t)(b - a + 1)); }
};
inline float hashf(uint32_t x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return (x & 0xFFFFFF) / 16777216.0f; }

// ---------------------------------------------------------------- boxes
struct Box { Vector3 mn, mx; };
inline Box BoxOf(Vector3 c, float sx, float sy, float sz) {
    return Box{ Vector3{ c.x - sx * .5f, c.y - sy * .5f, c.z - sz * .5f }, Vector3{ c.x + sx * .5f, c.y + sy * .5f, c.z + sz * .5f } };
}
inline Box BoxExpand(const Box& b, const Box& o) {
    return Box{ Vector3{ pzmin(b.mn.x, o.mn.x), pzmin(b.mn.y, o.mn.y), pzmin(b.mn.z, o.mn.z) },
                Vector3{ pzmax(b.mx.x, o.mx.x), pzmax(b.mx.y, o.mx.y), pzmax(b.mx.z, o.mx.z) } };
}
inline Box BoxGrow(const Box& b, float e) { return Box{ Vector3{ b.mn.x - e, b.mn.y - e, b.mn.z - e }, Vector3{ b.mx.x + e, b.mx.y + e, b.mx.z + e } }; }
inline Vector3 BoxCenter(const Box& b) { return Vector3{ (b.mn.x + b.mx.x) * .5f, (b.mn.y + b.mx.y) * .5f, (b.mn.z + b.mx.z) * .5f }; }
inline bool BoxOverlap(const Box& a, const Box& b) {
    return a.mn.x <= b.mx.x && a.mx.x >= b.mn.x && a.mn.y <= b.mx.y && a.mx.y >= b.mn.y && a.mn.z <= b.mx.z && a.mx.z >= b.mn.z;
}
inline bool BoxContains(const Box& b, Vector3 p) {
    return p.x >= b.mn.x && p.x <= b.mx.x && p.y >= b.mn.y && p.y <= b.mx.y && p.z >= b.mn.z && p.z <= b.mx.z;
}

// ---------------------------------------------------------------- frustum
struct Frustum {
    float p[6][4];
    void fromVP(const Matrix& m) {
        // raymath Matrix rows: row0=(m0,m4,m8,m12) row1=(m1,m5,m9,m13) row2=(m2,m6,m10,m14) row3=(m3,m7,m11,m15)
        const Matrix& v = m;
        auto set = [&](int i, float a, float b, float c, float d) {
            float inv = 1.0f / sqrtf(a * a + b * b + c * c + 1e-20f);
            p[i][0] = a * inv; p[i][1] = b * inv; p[i][2] = c * inv; p[i][3] = d * inv;
        };
        set(0, v.m3 + v.m0, v.m7 + v.m4, v.m11 + v.m8, v.m15 + v.m12);   // left
        set(1, v.m3 - v.m0, v.m7 - v.m4, v.m11 - v.m8, v.m15 - v.m12);   // right
        set(2, v.m3 + v.m1, v.m7 + v.m5, v.m11 + v.m9, v.m15 + v.m13);   // bottom
        set(3, v.m3 - v.m1, v.m7 - v.m5, v.m11 - v.m9, v.m15 - v.m13);   // top
        set(4, v.m3 + v.m2, v.m7 + v.m6, v.m11 + v.m10, v.m15 + v.m14);  // near
        set(5, v.m3 - v.m2, v.m7 - v.m6, v.m11 - v.m10, v.m15 - v.m14);  // far
    }
    bool test(const Box& b) const {
        for (int i = 0; i < 6; i++) {
            const float* q = p[i];
            float x = q[0] >= 0 ? b.mx.x : b.mn.x;
            float y = q[1] >= 0 ? b.mx.y : b.mn.y;
            float z = q[2] >= 0 ? b.mx.z : b.mn.z;
            if (q[0] * x + q[1] * y + q[2] * z + q[3] < 0) return false;
        }
        return true;
    }
};

// ---------------------------------------------------------------- vertex
struct Vert {
    float x, y, z;            // 0
    int8_t nx, ny, nz, nw;    // 12 normal packed [-127,127]
    uint8_t r, g, b, a;       // 16 albedo(sRGB)+ao
    uint8_t mat, flags;       // 20 material id, flags
    uint16_t u, v;            // 22 uv 0..1 (signs) or seed
    uint8_t e0, e1, e2, e3;   // 26 extra: e0 = wind/emissive boost, e1.. phase
    uint16_t pad_;            // 30
};
static_assert(sizeof(Vert) == 32, "Vert must be 32 bytes");

// material ids (must match uber.fs)
enum MatId : uint8_t {
    M_CERAMIC = 0, M_CONCRETE, M_GRAPHITE, M_METAL, M_CARPET, M_GLASS, M_WATER,
    M_FOLIAGE, M_HOLOGRAM, M_TOWER, M_GLOW, M_TACTILE, M_RUBBER, M_SUIT, M_CLOTH, M_NEON,
    M_COUNT
};
// vertex flags
enum VertFlags : uint8_t {
    VF_NONE = 0, VF_WIND = 1, VF_UNLIT = 2, VF_PULSE = 4, VF_TWOSIDED = 8, VF_ADDITIVE = 16
};

inline Vert MakeVert(Vector3 p, Vector3 n, Col c, MatId mat, uint8_t flags = 0, float u = 0, float v = 0, float e0 = 0, float e1 = 0) {
    Vert t{};
    t.x = p.x; t.y = p.y; t.z = p.z;
    Vector3 nn = Vector3Normalize(n);
    t.nx = (int8_t)lroundf(clampf(nn.x, -1, 1) * 127.0f);
    t.ny = (int8_t)lroundf(clampf(nn.y, -1, 1) * 127.0f);
    t.nz = (int8_t)lroundf(clampf(nn.z, -1, 1) * 127.0f);
    t.r = c.r; t.g = c.g; t.b = c.b; t.a = c.a; t.mat = (uint8_t)mat; t.flags = flags;
    t.u = (uint16_t)(clampf(u, 0, 1) * 65535.0f); t.v = (uint16_t)(clampf(v, 0, 1) * 65535.0f);
    t.e0 = cbyte(e0); t.e1 = cbyte(e1);
    return t;
}

struct AABB3 { Vector3 mn, mx; };
