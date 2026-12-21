// PARKOUR//ZERO v3 — themes + 8 trials + menu world (all geometry built procedurally)
#include "world.h"
#include <cmath>

// ============================================================ atmosphere presets
Look LookForTheme(int t) {
    Look L;
    switch (t) {
    case 0: // ATRIUM — crisp clear noon
        L.sunDir = { 0.42f, 0.74f, 0.34f };
        L.zenith = { 0.06f, 0.28f, 0.86f }; L.horizon = { 0.56f, 0.84f, 0.99f }; L.ground = { 0.62f, 0.82f, 0.95f };
        L.sunCol = { 1.00f, 0.95f, 0.84f }; L.fogCol = { 0.66f, 0.86f, 1.00f };
        L.ambSky = { 0.30f, 0.48f, 0.72f }; L.ambGround = { 0.22f, 0.27f, 0.34f };
        L.fogDensity = 0.0009f; L.cloudH = 340.0f; L.cloudCover = 0.54f; L.cloudScale = 0.0020f;
        L.exposure = 0.53f; L.saturation = 1.34f; L.contrast = 1.18f; L.bloomThr = 1.22f; L.bloomAmt = 0.30f; L.rayAmt = 0.5f;
        break;
    case 1: // VERTIGO — deep alpine sky
        L.sunDir = { -0.35f, 0.80f, 0.40f };
        L.zenith = { 0.02f, 0.16f, 0.66f }; L.horizon = { 0.44f, 0.74f, 0.98f }; L.ground = { 0.50f, 0.72f, 0.92f };
        L.sunCol = { 1.00f, 0.97f, 0.90f }; L.fogCol = { 0.55f, 0.78f, 0.98f };
        L.ambSky = { 0.26f, 0.42f, 0.70f }; L.ambGround = { 0.18f, 0.23f, 0.32f };
        L.fogDensity = 0.0007f; L.cloudH = 260.0f; L.cloudCover = 0.58f; L.cloudScale = 0.0018f;
        L.exposure = 0.62f; L.saturation = 1.27f; L.contrast = 1.16f; L.bloomThr = 1.15f; L.bloomAmt = 0.33f;
        break;
    case 2: // SKYBRIDGE — high-noon blue with turquoise glass
        L.sunDir = { 0.52f, 0.66f, -0.34f };
        L.zenith = { 0.07f, 0.32f, 0.88f }; L.horizon = { 0.62f, 0.88f, 1.00f }; L.ground = { 0.60f, 0.82f, 0.96f };
        L.sunCol = { 1.00f, 0.97f, 0.90f }; L.fogCol = { 0.66f, 0.88f, 1.00f };
        L.cloudLit = { 1.0f, 0.98f, 0.95f }; L.cloudShade = { 0.56f, 0.66f, 0.86f };
        L.ambSky = { 0.28f, 0.46f, 0.74f }; L.ambGround = { 0.22f, 0.27f, 0.34f };
        L.fogDensity = 0.0008f; L.cloudH = 310.0f; L.cloudCover = 0.50f; L.cloudScale = 0.0020f;
        L.exposure = 0.64f; L.saturation = 1.26f; L.contrast = 1.14f; L.bloomThr = 1.15f; L.bloomAmt = 0.36f; L.rayAmt = 0.50f;
        L.rayTint = { 0.92f, 0.95f, 1.00f }; L.tint = { 1.00f, 1.00f, 1.02f };
        break;
    case 3: // SOLAR DECK — garden noon, pinch of lime
        L.sunDir = { 0.28f, 0.84f, 0.46f };
        L.zenith = { 0.05f, 0.36f, 0.88f }; L.horizon = { 0.64f, 0.90f, 0.98f }; L.ground = { 0.62f, 0.84f, 0.86f };
        L.sunCol = { 1.00f, 0.96f, 0.82f }; L.fogCol = { 0.70f, 0.90f, 0.98f };
        L.ambSky = { 0.30f, 0.50f, 0.70f }; L.ambGround = { 0.22f, 0.30f, 0.26f };
        L.fogDensity = 0.0009f; L.cloudH = 320.0f; L.cloudCover = 0.55f; L.cloudScale = 0.0021f;
        L.exposure = 0.64f; L.saturation = 1.27f; L.contrast = 1.13f; L.bloomThr = 1.15f; L.bloomAmt = 0.36f;
        break;
    case 4: // GLASSHOUSE — cool teal interior
        L.sunDir = { 0.20f, 0.90f, 0.28f };
        L.zenith = { 0.20f, 0.52f, 0.74f }; L.horizon = { 0.72f, 0.92f, 0.94f }; L.ground = { 0.56f, 0.80f, 0.80f };
        L.sunCol = { 0.98f, 0.98f, 0.92f }; L.fogCol = { 0.72f, 0.92f, 0.94f };
        L.ambSky = { 0.32f, 0.54f, 0.62f }; L.ambGround = { 0.24f, 0.34f, 0.32f };
        L.fogDensity = 0.0014f; L.cloudH = 400.0f; L.cloudCover = 0.60f;
        L.exposure = 0.65f; L.saturation = 1.23f; L.contrast = 1.13f; L.bloomThr = 1.12f; L.bloomAmt = 0.33f;
        break;
    case 5: // OVERPASS — fresh mint noon
        L.sunDir = { -0.46f, 0.62f, 0.42f };
        L.zenith = { 0.06f, 0.36f, 0.84f }; L.horizon = { 0.60f, 0.92f, 0.94f }; L.ground = { 0.58f, 0.86f, 0.88f };
        L.sunCol = { 1.00f, 0.98f, 0.86f }; L.fogCol = { 0.62f, 0.90f, 0.94f };
        L.cloudLit = { 1.0f, 0.99f, 0.94f }; L.cloudShade = { 0.52f, 0.68f, 0.82f };
        L.ambSky = { 0.26f, 0.48f, 0.68f }; L.ambGround = { 0.19f, 0.28f, 0.27f };
        L.fogDensity = 0.0009f; L.cloudH = 290.0f; L.cloudCover = 0.48f;
        L.exposure = 0.64f; L.saturation = 1.24f; L.contrast = 1.13f; L.bloomThr = 1.15f; L.bloomAmt = 0.34f; L.rayAmt = 0.46f;
        L.rayTint = { 0.90f, 0.97f, 0.96f }; L.tint = { 0.99f, 1.01f, 1.00f };
        break;
    case 6: // HELIX — clean violet indigo
        L.sunDir = { 0.30f, 0.68f, 0.52f };
        L.zenith = { 0.14f, 0.16f, 0.72f }; L.horizon = { 0.74f, 0.74f, 0.99f }; L.ground = { 0.66f, 0.68f, 0.92f };
        L.sunCol = { 1.00f, 0.92f, 0.96f }; L.fogCol = { 0.74f, 0.76f, 0.99f };
        L.ambSky = { 0.34f, 0.36f, 0.72f }; L.ambGround = { 0.24f, 0.24f, 0.40f };
        L.fogDensity = 0.0009f; L.cloudH = 330.0f; L.cloudCover = 0.56f;
        L.exposure = 0.64f; L.saturation = 1.27f; L.contrast = 1.13f; L.bloomThr = 1.12f; L.bloomAmt = 0.40f;
        break;
    default: // ZERO — vivid azure finale with violet glass
        L.sunDir = { 0.44f, 0.58f, 0.52f };
        L.zenith = { 0.09f, 0.26f, 0.86f }; L.horizon = { 0.72f, 0.86f, 1.00f }; L.ground = { 0.66f, 0.80f, 0.96f };
        L.sunCol = { 1.00f, 0.96f, 0.92f }; L.fogCol = { 0.72f, 0.86f, 1.00f };
        L.cloudLit = { 1.0f, 0.98f, 1.0f }; L.cloudShade = { 0.58f, 0.62f, 0.88f };
        L.ambSky = { 0.30f, 0.44f, 0.74f }; L.ambGround = { 0.24f, 0.26f, 0.36f };
        L.fogDensity = 0.0009f; L.cloudH = 320.0f; L.cloudCover = 0.50f;
        L.exposure = 0.64f; L.saturation = 1.26f; L.contrast = 1.14f; L.bloomThr = 1.15f; L.bloomAmt = 0.38f; L.rayAmt = 0.50f;
        L.rayTint = { 0.92f, 0.93f, 1.00f }; L.tint = { 1.00f, 1.00f, 1.02f };
        break;
    }
    return L;
}

// ============================================================ shared colours & prefabs
static const Col C_CER   = Hex(0xF2F6FA);
static const Col C_CER2  = Hex(0xE4ECF3);
static const Col C_CONC  = Hex(0xC3CDD8);
static const Col C_CONC2 = Hex(0xA9B6C4);
static const Col C_GRAPH = Hex(0x1F2833);
static const Col C_METAL = Hex(0xB9C6D4);
static const Col C_DARK  = Hex(0x2B3644);
static const uint32_t U_CYAN = 0x2AD8F5, U_CORAL = 0xFF5A4E, U_LIME = 0xB8F04A, U_YEL = 0xFFC93C, U_PINK = 0xFF5FA8, U_VIOLET = 0xA78BFA, U_ORANGE = 0xFF8A3D;
static inline Col accentCol(uint32_t rgb, float mul = 1.0f) { return Hex(rgb, mul); }

// slab: top surface at topY; thickness extends down. solid.
static void slab(World& w, float cx, float topY, float cz, float sx, float sz, Col col = C_CER, float thick = 0.6f, MatId mat = M_CERAMIC) {
    w.box(mat, Vector3{ cx, topY - thick * 0.5f, cz }, Vector3{ sx, thick, sz }, col, true, 0.05f);
}
// slab with a contrasting skirt (trim) underneath
static void deck(World& w, float cx, float topY, float cz, float sx, float sz, Col top = C_CER, Col skirt = C_GRAPH, float thick = 0.7f) {
    slab(w, cx, topY, cz, sx, sz, top, thick);
    w.box(M_GRAPHITE, Vector3{ cx, topY - thick - 0.12f, cz }, Vector3{ sx * 0.94f, 0.24f, sz * 0.94f }, skirt, false, 0.04f);
}
// glowing lane strip on the floor (tactile) — the GOSGILA wayfinding line
static void lane(World& w, float x0, float z0, float x1, float z1, float y, Col c = Hex(0xFFC93C), float wd = 1.1f) {
    float dx = x1 - x0, dz = z1 - z0, len = sqrtf(dx * dx + dz * dz);
    if (len < 0.01f) return;
    w.boxRaw(M_TACTILE, Vector3{ (x0 + x1) * 0.5f, y + 0.02f, (z0 + z1) * 0.5f }, Vector3{ fabsf(dx) + wd, 0.04f, fabsf(dz) + wd }, c);
}
// wall parallel to Z (runs along Z), face at x facing normalX (+1/-1). Wall thickness extends away.
static void wallRunZ(World& w, float x, float y0, float z0, float z1, float h, float normalX, Col accent, bool solid = true) {
    float len = fabsf(z1 - z0), zc = (z0 + z1) * 0.5f;
    if (len < 0.2f) return;
    w.box(M_CERAMIC, Vector3{ x - normalX * 0.30f, y0 + h * 0.5f, zc }, Vector3{ 0.6f, h, len }, C_CER, solid, 0.05f);
    // accent face panels + glowing rails
    w.boxRaw(M_CERAMIC, Vector3{ x + normalX * 0.012f, y0 + h * 0.5f, zc }, Vector3{ 0.024f, h - 0.5f, len - 0.6f }, Mul(accentCol(accent.r == 0 ? U_CYAN : 0xFFFFFF), 1.0f));
    w.glowLine(Vector3{ x + normalX * 0.05f, y0 + h - 0.18f, z0 + 0.2f }, Vector3{ x + normalX * 0.05f, y0 + h - 0.18f, z1 - 0.2f }, 0.07f, accentCol(accent.r ? 0 : 0));
    w.addWallRun(Vector3{ x + normalX * 0.62f, y0 + 2.4f, zc }, Vector3{ 1.2f, 5.2f, len - 0.2f }, Vector3{ normalX, 0, 0 }, true);
}
// wall parallel to X (runs along X), face at z facing normalZ (+1/-1)
static void wallRunX(World& w, float z, float y0, float x0, float x1, float h, float normalZ, bool solid = true) {
    float len = fabsf(x1 - x0), xc = (x0 + x1) * 0.5f;
    if (len < 0.2f) return;
    w.box(M_CERAMIC, Vector3{ xc, y0 + h * 0.5f, z - normalZ * 0.30f }, Vector3{ len, h, 0.6f }, C_CER, solid, 0.05f);
    w.boxRaw(M_CERAMIC, Vector3{ xc, y0 + h * 0.5f, z + normalZ * 0.012f }, Vector3{ len - 0.6f, h - 0.5f, 0.024f }, C_CER2);
    w.addWallRun(Vector3{ xc, y0 + 2.4f, z + normalZ * 0.62f }, Vector3{ len - 0.2f, 5.2f, 1.2f }, Vector3{ 0, 0, normalZ }, true);
}
// wallrun wall with explicit accent colour (cyan panels look great on white)
static void runWallZ(World& w, float x, float y0, float z0, float z1, float h, float normalX, uint32_t accent) {
    float len = fabsf(z1 - z0), zc = (z0 + z1) * 0.5f;
    w.box(M_CERAMIC, Vector3{ x - normalX * 0.30f, y0 + h * 0.5f, zc }, Vector3{ 0.6f, h, len }, C_CER, true, 0.05f);
    // accent inset panel
    w.boxRaw(M_CERAMIC, Vector3{ x + normalX * 0.01f, y0 + 2.2f, zc }, Vector3{ 0.03f, 2.6f, len - 0.5f }, accentCol(accent, 0.95f));
    w.box(M_GLOW, Vector3{ x + normalX * 0.03f, y0 + 3.62f, zc }, Vector3{ 0.05f, 0.10f, len - 0.3f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ x + normalX * 0.03f, y0 + 0.78f, zc }, Vector3{ 0.05f, 0.10f, len - 0.3f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.addWallRun(Vector3{ x + normalX * 0.66f, y0 + 2.3f, zc }, Vector3{ 1.4f, 4.8f, len - 0.2f }, Vector3{ normalX, 0, 0 }, false);
}
static void runWallX(World& w, float z, float y0, float x0, float x1, float h, float normalZ, uint32_t accent) {
    float len = fabsf(x1 - x0), xc = (x0 + x1) * 0.5f;
    w.box(M_CERAMIC, Vector3{ xc, y0 + h * 0.5f, z - normalZ * 0.30f }, Vector3{ len, h, 0.6f }, C_CER, true, 0.05f);
    w.boxRaw(M_CERAMIC, Vector3{ xc, y0 + 2.2f, z + normalZ * 0.01f }, Vector3{ len - 0.5f, 2.6f, 0.03f }, accentCol(accent, 0.95f));
    w.box(M_GLOW, Vector3{ xc, y0 + 3.62f, z + normalZ * 0.03f }, Vector3{ len - 0.3f, 0.10f, 0.05f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ xc, y0 + 0.78f, z + normalZ * 0.03f }, Vector3{ len - 0.3f, 0.10f, 0.05f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.addWallRun(Vector3{ xc, y0 + 2.3f, z + normalZ * 0.66f }, Vector3{ len - 0.2f, 4.8f, 1.4f }, Vector3{ 0, 0, normalZ }, false);
}
static void finishGate(World& w, float x, float y, float z, float yaw, uint32_t accent) {
    Vector3 r = { cosf(yaw), 0, -sinf(yaw) };
    float yd = yaw * RAD2DEG;
    // bob-authored GOSGILA arch + beacons + camera drone (assets/models/*.pzmesh)
    bool ok = w.meshFile("assets/models/arch.pzmesh", Vector3{ x, y, z }, yd, 0.78f);
    if (ok) {
        w.meshFile("assets/models/beacon.pzmesh", Vector3{ x + r.x * 3.45f, y, z + r.z * 3.45f }, 30.0f, 1.0f);
        w.meshFile("assets/models/beacon.pzmesh", Vector3{ x - r.x * 3.45f, y, z - r.z * 3.45f }, -30.0f, 1.0f);
        w.meshFile("assets/models/drone.pzmesh", Vector3{ x, y + 6.15f, z }, yd + 24.0f, 1.0f);
        w.setFinish(Vector3{ x, y, z }, yaw);
        return;
    }
    Vector3 px = Vector3Add(Vector3{ x, y, z }, Vector3Scale(r, 2.0f)), nx = Vector3Subtract(Vector3{ x, y, z }, Vector3Scale(r, 2.0f));
    w.box(M_CERAMIC, Vector3{ px.x, y + 2.4f, px.z }, Vector3{ 0.34f, 4.8f, 0.34f }, C_CER, false, 0.05f);
    w.box(M_CERAMIC, Vector3{ nx.x, y + 2.4f, nx.z }, Vector3{ 0.34f, 4.8f, 0.34f }, C_CER, false, 0.05f);
    w.box(M_GRAPHITE, Vector3{ x, y + 4.9f, z }, Vector3{ 4.6f, 0.42f, 0.5f }, C_GRAPH, false, 0.06f);
    w.box(M_GLOW, Vector3{ x, y + 4.62f, z }, Vector3{ 3.7f, 0.10f, 0.14f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ px.x, y + 2.4f, px.z }, Vector3{ 0.10f, 4.2f, 0.10f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ nx.x, y + 2.4f, nx.z }, Vector3{ 0.10f, 4.2f, 0.10f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.setFinish(Vector3{ x, y, z }, yaw);
}
// skyline helper tuned per level
static void city(World& w, Vector3 c, float radius, int n, float baseY, uint32_t seed, Col a, Col b, float hMin, float hMax) {
    Rng rng(seed);
    w.skyline(c, radius, n, baseY, rng, a, b, hMin, hMax);
}
// generic big tower (solid) with ceramic + glass curtain wall + accents
static void towerBlock(World& w, float x, float y0, float z, float sx, float sz, float h, uint32_t accent) {
    w.box(M_CERAMIC, Vector3{ x, y0 + h * 0.5f, z }, Vector3{ sx, h, sz }, C_CER, true, 0.07f);
    // glass strip on +Z and +X faces
    w.box(M_GLASS, Vector3{ x, y0 + h * 0.5f + 1.0f, z + sz * 0.5f + 0.02f }, Vector3{ sx * 0.62f, h * 0.66f, 0.06f }, Col{ 170, 220, 245, 150 }, false, 0.0f);
    w.box(M_GLASS, Vector3{ x + sx * 0.5f + 0.02f, y0 + h * 0.5f + 1.0f, z }, Vector3{ 0.06f, h * 0.66f, sz * 0.62f }, Col{ 170, 220, 245, 150 }, false, 0.0f);
    w.box(M_GLOW, Vector3{ x, y0 + h - 0.6f, z + sz * 0.5f + 0.05f }, Vector3{ sx * 0.8f, 0.16f, 0.08f }, accentCol(accent), false, 0.02f, VF_PULSE);
    w.box(M_GRAPHITE, Vector3{ x, y0 + h + 0.4f, z }, Vector3{ sx * 0.7f, 0.8f, sz * 0.7f }, C_GRAPH, false, 0.06f);
}
static void billboard(World& w, float x, float y, float z, float yaw, float wd, float ht, const char* text, const char* sub, uint32_t col) {
    w.holoSign(Vector3{ x, y, z }, yaw, wd, ht, text, sub, col, 0);
}

// ============================================================ LEVELS
// ---- 1. ORIENTASI (atrium / tutorial)
static void level1(World& w) {
    w.begin("ORIENTASI", "GOSGILA CAMPUS // TRIAL 01", 0, 0, 34.0f);
    Rng rng(101);
    Col cyan = accentCol(U_CYAN), coral = accentCol(U_CORAL);
    // start deck
    deck(w, 0, 4.0f, 0, 14, 12, C_CER, C_GRAPH, 1.0f);
    lane(w, 0, -4.5f, 0, 4.5f, 4.0f);
    w.addOrb(Vector3{ 0, 5.0f, 2.5f });
    // step blocks (jump-up practice)
    deck(w, 0, 4.0f, 9.2f, 6, 3.4f, C_CER2);
    lane(w, 0, 7.6f, 0, 10.8f, 4.0f);
    w.box(M_CERAMIC, Vector3{ 0, 4.45f, 11.4f }, Vector3{ 5.2f, 0.9f, 2.2f }, C_CER, true, 0.05f);
    // gap 4.5m then bigger platform
    deck(w, 0, 5.35f, 19.5f, 9, 10, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, 15.2f, 0, 24.0f, 5.35f);
    w.addOrb(Vector3{ -3.0f, 6.1f, 17.0f });
    w.addCheck(Vector3{ 0, 5.35f, 21.5f }, 0.0f);
    // slide tunnel: low beam over the lane
    w.box(M_GRAPHITE, Vector3{ 0, 5.35f + 1.55f, 27.0f }, Vector3{ 6.5f, 0.5f, 3.2f }, C_GRAPH, false, 0.06f);
    w.box(M_CERAMIC, Vector3{ -3.25f, 5.35f + 1.1f, 27.0f }, Vector3{ 0.35f, 2.2f, 3.2f }, C_CER, true, 0.04f);
    w.box(M_CERAMIC, Vector3{ 3.25f, 5.35f + 1.1f, 27.0f }, Vector3{ 0.35f, 2.2f, 3.2f }, C_CER, true, 0.04f);
    w.box(M_GLOW, Vector3{ 0, 5.35f + 1.30f, 27.0f }, Vector3{ 6.2f, 0.06f, 0.12f }, coral, false, 0.0f, VF_PULSE);
    // wall-run corridor over a gap: two parallel walls, player runs along +Z
    deck(w, 0, 5.35f, 34.0f, 6.4f, 4.0f, C_CER, C_GRAPH, 0.8f);
    runWallZ(w, -2.6f, 5.35f, 35.0f, 47.0f, 5.6f, 1.0f, U_CYAN);
    runWallZ(w, 2.6f, 5.35f, 35.0f, 47.0f, 5.6f, -1.0f, U_CYAN);
    w.addCheck(Vector3{ 0, 5.35f, 36.5f }, 0.0f);
    w.addOrb(Vector3{ 0, 7.2f, 41.0f });
    // landing deck
    deck(w, 0, 5.35f, 51.0f, 10, 10, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, 47.2f, 0, 55.0f, 5.35f);
    // boost pad to final ramp
    w.addPad(Vector3{ 0, 5.35f, 53.2f }, Vector3{ 0, 0, 1 }, 9.0f, 0);
    // finish deck + gate
    deck(w, 0, 5.35f, 68.0f, 12, 14, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, 60.0f, 0, 66.0f, 5.35f);
    w.addOrb(Vector3{ 3.2f, 6.1f, 63.0f });
    finishGate(w, 0, 5.35f, 70.0f, 0.0f, U_CORAL);
    w.holoSign(Vector3{ 0, 9.6f, 69.4f }, 3.14159f, 5.2f, 1.3f, "FINISH", "GOSGILA TRIAL 01", U_CORAL);
    w.setStart(Vector3{ 0, 4.02f, -3.6f }, 0.0f);
    // dressing: monoliths, planters, lamps, signs
    billboard(w, -8.5f, 6.6f, 6.0f, 1.1f, 4.3f, 1.1f, "GOSGILA", "TRIALS // ORIENTASI", U_CYAN);
    billboard(w, 8.6f, 6.4f, 13.0f, -1.2f, 4.3f, 1.1f, "LOMPAT", "SPASI / A", U_YEL);
    billboard(w, -4.8f, 8.2f, 30.0f, 0.7f, 4.3f, 1.1f, "SLIDE", "C / ▼", U_CORAL);
    billboard(w, 0, 9.2f, 37.2f, 3.14159f, 4.6f, 1.15f, "WALL-RUN", "TEMPEL DINDING", U_CYAN);
    towerBlock(w, -13, 0, 14, 5, 5, 16, U_CYAN);
    towerBlock(w, 14, 0, 34, 6, 6, 22, U_CORAL);
    towerBlock(w, -15, 0, 50, 6, 7, 26, U_LIME);
    towerBlock(w, 13, 0, 66, 5, 5, 15, U_CYAN);
    w.plant(Vector3{ 5.2f, 4.0f, 0.5f }, 1.1f, rng);
    w.plant(Vector3{ -5.2f, 4.0f, 0.5f }, 1.1f, rng);
    w.plant(Vector3{ -3.8f, 5.35f, 22.5f }, 1.0f, rng);
    w.tree(Vector3{ 3.6f, 5.35f, 52.6f }, 4.2f, rng);
    w.lamp(Vector3{ -4.6f, 4.0f, -3.5f }, 3.4f, cyan);
    w.lamp(Vector3{ 4.6f, 4.0f, -3.5f }, 3.4f, cyan);
    w.lamp(Vector3{ 4.4f, 5.35f, 23.5f }, 3.2f, cyan);
    w.lamp(Vector3{ -4.4f, 5.35f, 62.5f }, 3.2f, cyan);
    w.lamp(Vector3{ 4.4f, 5.35f, 62.5f }, 3.2f, cyan);
    w.rail(Vector3{ -6.8f, 4.0f, 5.6f }, Vector3{ -4.4f, 4.0f, 5.6f }, C_METAL, 0.95f, 1.9f);
    w.rail(Vector3{ 4.4f, 4.0f, 5.6f }, Vector3{ 6.8f, 4.0f, 5.6f }, C_METAL, 0.95f, 1.9f);
    city(w, Vector3{ 0, 0, 35 }, 190.0f, 46, -60.0f, 501, Hex(0xBFD6EA), Hex(0x8FB2D4), 40, 120);
}

// ---- 2. VERTIGO (vertical tower climb)
static void level2(World& w) {
    w.begin("VERTIGO", "GOSGILA CAMPUS // TRIAL 02", 1, 1, 58.0f);
    Rng rng(202);
    Col cyan = accentCol(U_CYAN);
    // start pad on tower roof
    deck(w, 0, 0.0f, 0, 10, 10, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, -4.0f, 0, 4.5f, 0.0f, Hex(0xFFC93C));
    // central tower core (climb around it): 8x8 column, 58m tall
    w.box(M_CERAMIC, Vector3{ 14, 29.0f, 16 }, Vector3{ 9, 58.0f, 9 }, C_CER, true, 0.08f);
    w.box(M_GLASS, Vector3{ 14, 29.0f, 20.52f }, Vector3{ 5.4f, 50.0f, 0.06f }, Col{ 170, 220, 245, 150 }, false, 0.0f);
    w.box(M_GLASS, Vector3{ 18.52f, 29.0f, 16 }, Vector3{ 0.06f, 50.0f, 5.4f }, Col{ 170, 220, 245, 150 }, false, 0.0f);
    for (int i = 0; i < 6; i++) w.box(M_GLOW, Vector3{ 14, 8.0f + i * 9.0f, 20.6f }, Vector3{ 9.1f, 0.14f, 0.08f }, cyan, false, 0.02f, VF_PULSE);
    // climb path: decks spiralling around the core with wall-run faces on the core
    // A: walkway heading +Z to a jump gap
    deck(w, 0, 0.0f, 9.5f, 4.0f, 9.0f, C_CER, C_GRAPH, 0.6f);
    // B: deck left of core
    deck(w, 2.5f, 2.6f, 16.0f, 6.0f, 6.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 12.0f, 2.5f, 14.0f, 2.6f);
    w.addOrb(Vector3{ 2.5f, 3.6f, 16.0f });
    // wall-run along core west face (x=9.5, normal -X) ascending to deck C
    runWallZ(w, 9.5f, 2.6f, 14.0f, 22.0f, 7.0f, -1.0f, U_CYAN);
    deck(w, 6.0f, 7.2f, 24.0f, 7.0f, 7.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 3.0f, 22.4f, 6.0f, 24.6f, 7.2f);
    w.addCheck(Vector3{ 6.0f, 7.2f, 24.5f }, 0.0f);
    // jump pads to a floating deck higher up
    deck(w, 0.5f, 7.2f, 30.5f, 4.2f, 5.0f, C_CER2, C_GRAPH, 0.6f);
    w.addPad(Vector3{ 0.5f, 7.2f, 31.2f }, Vector3{ -0.5f, 0.4f, 1.0f }, 12.5f, 1);
    deck(w, -6.5f, 13.0f, 35.0f, 6.5f, 6.5f, C_CER, C_GRAPH, 0.6f);
    lane(w, -5.4f, 33.6f, -6.5f, 35.0f, 13.0f);
    // wall-run chain along a second tower (west tower)
    w.box(M_CERAMIC, Vector3{ -18, 24.0f, 44 }, Vector3{ 7, 46.0f, 10 }, C_CER, true, 0.08f);
    w.box(M_GLASS, Vector3{ -14.48f, 24.0f, 44 }, Vector3{ 0.06f, 40.0f, 6.2f }, Col{ 170, 220, 245, 150 }, false, 0.0f);
    runWallZ(w, -14.5f, 13.0f, 38.0f, 50.0f, 8.0f, 1.0f, U_CYAN);
    deck(w, -9.0f, 19.0f, 52.0f, 7.0f, 6.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, -11.0f, 50.6f, -9.2f, 51.4f, 19.0f);
    w.addOrb(Vector3{ -9.0f, 20.0f, 54.0f });
    // moving platform lift (elevator) up to 26
    int m1 = w.addMover(Vector3{ 0.0f, 19.4f, 58.0f }, Vector3{ 3.6f, 0.5f, 3.6f }, Vector3{ 0, 7.0f, 0 }, 6.0f, 0.0f, M_METAL, C_METAL);
    (void)m1;
    w.addCheck(Vector3{ -9.0f, 19.0f, 52.6f }, 0.0f);
    // upper route: decks east side, wallrun on north face
    deck(w, 0.0f, 26.4f, 66.0f, 8.0f, 8.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0.0f, 60.0f, 0.0f, 64.0f, 26.4f);
    deck(w, 5.5f, 26.4f, 74.0f, 4.0f, 6.0f, C_CER2, C_GRAPH, 0.6f);
    w.addPad(Vector3{ 5.5f, 26.4f, 74.4f }, Vector3{ 0.2f, 0.3f, 1.0f }, 13.0f, 1);
    deck(w, 9.0f, 33.0f, 82.0f, 6.5f, 6.5f, C_CER, C_GRAPH, 0.6f);
    // final tower wall-run to the roof
    w.box(M_CERAMIC, Vector3{ 21, 40.0f, 86 }, Vector3{ 8, 44.0f, 20 }, C_CER, true, 0.08f);
    w.box(M_GLASS, Vector3{ 16.97f, 40.0f, 86 }, Vector3{ 0.06f, 36.0f, 10.0f }, Col{ 170, 220, 245, 150 }, false, 0.0f);
    runWallZ(w, 17.0f, 33.0f, 79.0f, 93.0f, 8.0f, -1.0f, U_CYAN);
    deck(w, 11.0f, 39.4f, 96.0f, 9.0f, 8.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 13.0f, 93.4f, 11.0f, 96.0f, 39.4f);
    w.addOrb(Vector3{ 11.0f, 40.4f, 98.6f });
    w.addCheck(Vector3{ 11.0f, 39.4f, 96.4f }, 0.0f);
    // final stairs up to helipad
    w.stairs(Vector3{ 11.0f, 39.4f, 100.0f }, Vector3{ 0, 0, 1 }, 4.0f, 0.26f, 0.34f, 10, M_CERAMIC, C_CER);
    deck(w, 11.0f, 42.0f, 110.0f, 12.0f, 12.0f, C_CER, C_GRAPH, 0.6f);
    // helipad circle marking (torus flat)
    w.torus(M_GLOW, Vector3{ 11.0f, 42.06f, 110.0f }, 3.2f, 0.12f, 1, accentCol(U_CORAL), 24, 6);
    finishGate(w, 11.0f, 42.0f, 114.0f, 0.0f, U_CORAL);
    w.holoSign(Vector3{ 11.0f, 48.4f, 113.4f }, 3.14159f, 5.6f, 1.4f, "VERTIGO", "ROOF // 42M", U_CYAN);
    w.setStart(Vector3{ 0, 0.02f, -2.8f }, 0.0f);
    // dressing
    billboard(w, -6.5f, 2.6f, 14.5f, 0.9f, 4.4f, 1.1f, "GOSGILA", "TOWER A // VERTIGO", U_CYAN);
    billboard(w, 3.6f, 9.6f, 21.0f, 0.2f, 4.4f, 1.1f, "NAIK", "JANGAN LIHAT BAWAH", U_YEL);
    billboard(w, -9.0f, 21.6f, 50.2f, 0.0f, 4.4f, 1.1f, "LIFT", "TUNGGU PLATFORM", U_LIME);
    w.tree(Vector3{ -3.2f, 0.0f, -3.0f }, 3.6f, rng);
    w.plant(Vector3{ 3.4f, 0.0f, -3.0f }, 1.0f, rng);
    w.lamp(Vector3{ -3.8f, 0.0f, 3.4f }, 3.2f, cyan); w.lamp(Vector3{ 3.8f, 0.0f, 3.4f }, 3.2f, cyan);
    w.lamp(Vector3{ 2.6f, 7.2f, 26.6f }, 3.0f, cyan); w.lamp(Vector3{ 14.2f, 39.4f, 93.6f }, 3.0f, cyan);
    w.rail(Vector3{ -5.0f, 0.0f, 4.9f }, Vector3{ -2.1f, 0.0f, 4.9f }, C_METAL, 1.0f, 1.6f);
    w.rail(Vector3{ 2.1f, 0.0f, 4.9f }, Vector3{ 5.0f, 0.0f, 4.9f }, C_METAL, 1.0f, 1.6f);
    city(w, Vector3{ 6, 0, 60 }, 240.0f, 54, -90.0f, 502, Hex(0xB6D2EC), Hex(0x7FA6CE), 70, 190);
}

// ---- 3. SKYBRIDGE (long bridge over the cloud deck)
static void level3(World& w) {
    w.begin("SKYBRIDGE", "GOSGILA CAMPUS // TRIAL 03", 2, 2, 52.0f);
    Rng rng(303);
    Col yellow = accentCol(U_YEL), coral = accentCol(U_CORAL);
    // start deck
    deck(w, 0, 0.0f, 0, 9, 9, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, -3.5f, 0, 4.0f, 0.0f);
    // bridge segment A: 4m wide, 30m long with two gaps
    deck(w, 0, 0.0f, 8.5f, 4.4f, 9.0f, C_CER, C_GRAPH, 0.6f);
    // gap 4.6m
    deck(w, 0, 0.0f, 20.5f, 4.4f, 11.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 16.0f, 0, 25.5f, 0.0f);
    w.addOrb(Vector3{ 0, 1.0f, 15.8f });
    // gap 5.2m with slight rise
    deck(w, 0, 0.6f, 32.5f, 4.4f, 9.0f, C_CER, C_GRAPH, 0.6f);
    w.addCheck(Vector3{ 0, 0.62f, 33.0f }, 0.0f);
    // pylons flanking the bridge
    w.box(M_CERAMIC, Vector3{ -3.4f, 9.0f, 34.0f }, Vector3{ 1.6f, 18.0f, 1.6f }, C_CER, false, 0.06f);
    w.box(M_CERAMIC, Vector3{ 3.4f, 9.0f, 34.0f }, Vector3{ 1.6f, 18.0f, 1.6f }, C_CER, false, 0.06f);
    w.box(M_GLOW, Vector3{ -3.4f, 17.6f, 34.0f }, Vector3{ 1.7f, 0.2f, 1.7f }, yellow, false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ 3.4f, 17.6f, 34.0f }, Vector3{ 1.7f, 0.2f, 1.7f }, yellow, false, 0.02f, VF_PULSE);
    // boost pad launch across 16m gap into a wall-run section
    w.addPad(Vector3{ 0, 0.6f, 35.6f }, Vector3{ 0, 0.18f, 1 }, 15.0f, 0);
    // wall-run corridor (16m) — walls run from z=44 to 60 at x=±2.7
    runWallZ(w, -2.7f, 2.0f, 45.0f, 61.0f, 6.0f, 1.0f, U_CORAL);
    runWallZ(w, 2.7f, 2.0f, 45.0f, 61.0f, 6.0f, -1.0f, U_CORAL);
    w.addOrb(Vector3{ 0, 4.4f, 53.0f });
    deck(w, 0, 3.0f, 63.5f, 6.0f, 7.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 60.2f, 0, 66.2f, 3.0f);
    w.addCheck(Vector3{ 0, 3.02f, 64.0f }, 0.0f);
    // moving platform (horizontal ferry) across 20m gap
    w.addMover(Vector3{ 0.0f, 3.1f, 72.0f }, Vector3{ 4.2f, 0.5f, 4.2f }, Vector3{ 0, 0, 9.0f }, 7.0f, 0.0f, M_METAL, C_METAL);
    // twin moving platforms moving opposite (side options) — decorative alternative
    deck(w, 0, 3.0f, 91.0f, 5.0f, 8.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 88.0f, 0, 94.2f, 3.0f);
    w.addOrb(Vector3{ 0, 4.0f, 93.0f });
    // zig-zag platforms (jump precision)
    deck(w, -3.2f, 4.2f, 99.0f, 3.6f, 3.6f, C_CER2, C_GRAPH, 0.5f);
    deck(w, 3.0f, 5.4f, 104.5f, 3.6f, 3.6f, C_CER2, C_GRAPH, 0.5f);
    deck(w, -1.0f, 6.6f, 110.0f, 3.6f, 3.6f, C_CER2, C_GRAPH, 0.5f);
    w.addCheck(Vector3{ -1.0f, 6.62f, 110.2f }, 0.0f);
    // final sprint bridge + boost + finish
    deck(w, 0, 6.6f, 121.0f, 4.6f, 15.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 113.0f, 0, 128.0f, 6.6f);
    w.addPad(Vector3{ 0, 6.6f, 120.0f }, Vector3{ 0, 0.05f, 1 }, 10.0f, 0);
    deck(w, 0, 6.6f, 135.0f, 11.0f, 12.0f, C_CER, C_GRAPH, 0.6f);
    finishGate(w, 0, 6.6f, 138.0f, 0.0f, U_CORAL);
    w.holoSign(Vector3{ 0, 13.0f, 137.4f }, 3.14159f, 5.6f, 1.4f, "SKYBRIDGE", "FINISH // 138M", U_YEL);
    w.setStart(Vector3{ 0, 0.02f, -3.0f }, 0.0f);
    // trusses under bridge decks (visual)
    for (int i = 0; i < 6; i++) {
        w.box(M_METAL, Vector3{ -2.0f, -3.0f, 8.0f + i * 4.0f }, Vector3{ 0.18f, 5.4f, 0.18f }, C_METAL, false, 0.02f);
        w.box(M_METAL, Vector3{ 2.0f, -3.0f, 8.0f + i * 4.0f }, Vector3{ 0.18f, 5.4f, 0.18f }, C_METAL, false, 0.02f);
    }
    billboard(w, -6.5f, 3.0f, 2.0f, 0.9f, 4.4f, 1.1f, "SKYBRIDGE", "GOSGILA // 138M", U_YEL);
    billboard(w, 5.6f, 3.4f, 20.0f, -0.9f, 4.4f, 1.1f, "BOOST", "JALAN TERUS", U_CYAN);
    billboard(w, -6.4f, 6.4f, 86.0f, 0.8f, 4.4f, 1.1f, "FERRY", "NAIK PLATFORM", U_LIME);
    w.lamp(Vector3{ -3.8f, 0.0f, 3.8f }, 3.2f, yellow); w.lamp(Vector3{ 3.8f, 0.0f, 3.8f }, 3.2f, yellow);
    w.lamp(Vector3{ -2.0f, 3.0f, 60.8f }, 3.0f, yellow); w.lamp(Vector3{ 2.0f, 6.6f, 114.6f }, 3.0f, yellow);
    city(w, Vector3{ 0, -30, 70 }, 260.0f, 58, -110.0f, 503, Hex(0xD8DEEA), Hex(0x9FB4CC), 90, 230);
}

// ---- 4. SOLAR DECK (rooftop garden)
static void level4(World& w) {
    w.begin("SOLAR DECK", "GOSGILA CAMPUS // TRIAL 04", 3, 3, 48.0f);
    Rng rng(404);
    Col lime = accentCol(U_LIME), cyan = accentCol(U_CYAN);
    deck(w, 0, 2.0f, 0, 12, 10, C_CER, C_GRAPH, 0.9f);
    lane(w, 0, -4.0f, 0, 5.0f, 2.0f);
    // planter boxes + trees
    w.box(M_CONCRETE, Vector3{ -4.2f, 2.35f, 1.0f }, Vector3{ 2.2f, 0.7f, 4.0f }, C_CONC, true, 0.05f);
    w.tree(Vector3{ -4.2f, 2.7f, 0.2f }, 4.4f, rng);
    w.tree(Vector3{ -4.2f, 2.7f, 2.0f }, 3.6f, rng);
    w.box(M_CONCRETE, Vector3{ 4.4f, 2.35f, 0.6f }, Vector3{ 2.2f, 0.7f, 3.2f }, C_CONC, true, 0.05f);
    w.plant(Vector3{ 4.4f, 2.7f, 0.6f }, 1.2f, rng);
    w.addOrb(Vector3{ 0, 3.2f, 3.0f });
    // water pool 1: cross it via stepping stones
    w.box(M_CONCRETE, Vector3{ 0, 1.7f, 11.5f }, Vector3{ 12.0f, 0.6f, 9.0f }, C_CONC2, true, 0.06f);
    w.boxRaw(M_WATER, Vector3{ 0, 2.02f, 11.5f }, Vector3{ 11.2f, 0.10f, 8.2f }, Col{ 70, 170, 205, 235 });
    w.box(M_CONCRETE, Vector3{ 0, 1.92f, 11.5f }, Vector3{ 10.8f, 0.12f, 7.8f }, Hex(0x3E9BB8), false, 0.02f); // pool floor
    deck(w, -2.4f, 2.25f, 9.4f, 2.2f, 2.2f, C_CER2, C_GRAPH, 0.4f);
    deck(w, 0.6f, 2.45f, 11.6f, 2.2f, 2.2f, C_CER2, C_GRAPH, 0.4f);
    deck(w, 3.4f, 2.25f, 13.4f, 2.2f, 2.2f, C_CER2, C_GRAPH, 0.4f);
    w.addOrb(Vector3{ 0.6f, 3.4f, 11.6f });
    // continue
    deck(w, 5.2f, 2.0f, 14.0f, 4.0f, 6.0f, C_CER, C_GRAPH, 0.6f);
    w.addCheck(Vector3{ 5.2f, 2.02f, 14.5f }, 0.0f);
    // pavilion wall-run (glass pavilion, white columns)
    runWallZ(w, 2.0f, 2.0f, 18.0f, 30.0f, 6.0f, 1.0f, U_LIME);
    runWallZ(w, 8.4f, 2.0f, 18.0f, 30.0f, 6.0f, -1.0f, U_LIME);
    w.box(M_GLASS, Vector3{ 5.2f, 5.6f, 24.0f }, Vector3{ 6.8f, 0.1f, 12.4f }, Col{ 190, 235, 245, 150 }, false, 0.0f);
    w.box(M_CERAMIC, Vector3{ 2.0f, 5.3f, 24.0f }, Vector3{ 0.5f, 0.6f, 12.4f }, C_CER, false, 0.04f);
    w.box(M_CERAMIC, Vector3{ 8.4f, 5.3f, 24.0f }, Vector3{ 0.5f, 0.6f, 12.4f }, C_CER, false, 0.04f);
    w.addOrb(Vector3{ 5.2f, 4.6f, 24.0f });
    deck(w, 5.2f, 2.0f, 32.0f, 6.0f, 6.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 5.2f, 30.2f, 5.2f, 34.2f, 2.0f);
    w.addCheck(Vector3{ 5.2f, 2.02f, 32.6f }, 0.0f);
    // water pool 2 with moving platform ferry
    w.box(M_CONCRETE, Vector3{ 5.2f, 1.7f, 40.5f }, Vector3{ 12.0f, 0.6f, 11.0f }, C_CONC2, true, 0.06f);
    w.boxRaw(M_WATER, Vector3{ 5.2f, 2.02f, 40.5f }, Vector3{ 11.2f, 0.10f, 10.2f }, Col{ 70, 170, 205, 235 });
    w.box(M_CONCRETE, Vector3{ 5.2f, 1.92f, 40.5f }, Vector3{ 10.8f, 0.12f, 9.8f }, Hex(0x3E9BB8), false, 0.02f);
    w.addMover(Vector3{ 1.6f, 2.15f, 38.0f }, Vector3{ 3.0f, 0.4f, 3.0f }, Vector3{ 7.2f, 0, 0 }, 6.5f, 0.0f, M_CERAMIC, C_CER);
    deck(w, 5.2f, 2.0f, 47.0f, 6.0f, 4.0f, C_CER, C_GRAPH, 0.6f);
    w.addOrb(Vector3{ 5.2f, 3.0f, 46.6f });
    // jump pad to high garden terrace
    w.addPad(Vector3{ 5.2f, 2.0f, 48.2f }, Vector3{ 0.0f, 0.55f, 1.0f }, 13.5f, 1);
    deck(w, 5.2f, 6.4f, 57.0f, 8.0f, 8.0f, C_CER, C_GRAPH, 0.6f);
    w.box(M_CONCRETE, Vector3{ 5.2f, 6.75f, 54.4f }, Vector3{ 6.4f, 0.7f, 1.4f }, C_CONC, true, 0.05f);
    w.tree(Vector3{ 3.0f, 7.1f, 54.4f }, 4.0f, rng); w.plant(Vector3{ 7.4f, 7.1f, 54.4f }, 1.1f, rng);
    lane(w, 5.2f, 53.0f, 5.2f, 60.6f, 6.4f);
    w.addCheck(Vector3{ 5.2f, 6.42f, 57.2f }, 0.0f);
    // leap chain of planters to the finish roof
    deck(w, 1.6f, 7.2f, 64.6f, 2.6f, 2.6f, C_CER2, C_GRAPH, 0.4f);
    deck(w, 5.2f, 8.0f, 68.6f, 2.6f, 2.6f, C_CER2, C_GRAPH, 0.4f);
    deck(w, 8.8f, 8.8f, 72.6f, 2.6f, 2.6f, C_CER2, C_GRAPH, 0.4f);
    w.addOrb(Vector3{ 5.2f, 9.0f, 68.6f });
    deck(w, 8.8f, 9.6f, 81.0f, 11.0f, 11.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 8.8f, 75.6f, 8.8f, 83.0f, 9.6f);
    finishGate(w, 8.8f, 9.6f, 84.0f, 0.0f, U_LIME);
    w.holoSign(Vector3{ 8.8f, 16.0f, 83.4f }, 3.14159f, 5.6f, 1.4f, "SOLAR DECK", "FINISH // TAMAN ATAP", U_LIME);
    w.setStart(Vector3{ 0, 2.02f, -3.4f }, 0.0f);
    billboard(w, -7.2f, 4.6f, 3.0f, 1.0f, 4.4f, 1.1f, "SOLAR DECK", "GOSGILA // TAMAN", U_LIME);
    billboard(w, 9.1f, 5.2f, 10.0f, -1.1f, 4.4f, 1.1f, "LOMPATI KOLAM", "BATU PANCANG", U_CYAN);
    billboard(w, 11.6f, 5.6f, 28.0f, -1.0f, 4.4f, 1.1f, "PAVILIUN", "WALL-RUN", U_CYAN);
    w.lamp(Vector3{ -5.2f, 2.0f, 4.0f }, 3.2f, cyan); w.lamp(Vector3{ 5.2f, 2.0f, 5.0f }, 3.2f, cyan);
    w.lamp(Vector3{ 5.2f, 6.4f, 59.6f }, 3.0f, cyan); w.lamp(Vector3{ 4.4f, 9.6f, 80.0f }, 3.0f, cyan);
    city(w, Vector3{ 4, 0, 40 }, 210.0f, 50, -70.0f, 504, Hex(0xC6E0D8), Hex(0x8FB6C8), 40, 130);
}

// ---- 5. GLASSHOUSE (interior botanical atrium, floors)
static void level5(World& w) {
    w.begin("GLASSHOUSE", "GOSGILA CAMPUS // TRIAL 05", 4, 4, 56.0f);
    Rng rng(505);
    Col teal = accentCol(U_CYAN), lime = accentCol(U_LIME);
    // ground floor (huge slab) 30x46
    deck(w, 0, 0.0f, 20.0f, 26, 48, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, -2.0f, 0, 8.0f, 0.0f);
    // atrium shell: ceiling + glass walls + columns
    w.box(M_GLASS, Vector3{ 0, 13.0f, 20.0f }, Vector3{ 26.0f, 0.12f, 48.0f }, Col{ 190, 235, 245, 140 }, false, 0.0f);
    for (int i = 0; i < 12; i++) {
        float z = -2.0f + i * 4.0f;
        w.box(M_CERAMIC, Vector3{ -12.6f, 6.5f, z }, Vector3{ 0.5f, 13.0f, 0.5f }, C_CER, true, 0.05f);
        w.box(M_CERAMIC, Vector3{ 12.6f, 6.5f, z }, Vector3{ 0.5f, 13.0f, 0.5f }, C_CER, true, 0.05f);
    }
    w.box(M_GLASS, Vector3{ -13.2f, 6.5f, 20.0f }, Vector3{ 0.08f, 12.8f, 47.0f }, Col{ 180, 228, 242, 110 }, false, 0.0f);
    w.box(M_GLASS, Vector3{ 13.2f, 6.5f, 20.0f }, Vector3{ 0.08f, 12.8f, 47.0f }, Col{ 180, 228, 242, 110 }, false, 0.0f);
    // ground hazards: planters to hop, water rill to cross
    w.box(M_CONCRETE, Vector3{ -6.0f, 0.45f, 5.0f }, Vector3{ 5.0f, 0.9f, 3.0f }, C_CONC, true, 0.05f);
    w.tree(Vector3{ -6.8f, 0.9f, 5.0f }, 5.0f, rng); w.tree(Vector3{ -4.6f, 0.9f, 5.0f }, 4.0f, rng);
    w.box(M_CONCRETE, Vector3{ 6.2f, 0.45f, 7.5f }, Vector3{ 5.0f, 0.9f, 4.0f }, C_CONC, true, 0.05f);
    w.plant(Vector3{ 5.2f, 0.9f, 7.5f }, 1.3f, rng); w.plant(Vector3{ 7.2f, 0.9f, 7.5f }, 1.1f, rng);
    // water rill across the floor at z=12..15
    w.boxRaw(M_WATER, Vector3{ 0, 0.08f, 13.5f }, Vector3{ 25.0f, 0.08f, 3.0f }, Col{ 70, 170, 205, 235 });
    w.box(M_CONCRETE, Vector3{ 0, 0.02f, 13.5f }, Vector3{ 24.4f, 0.08f, 2.4f }, Hex(0x3E9BB8), false, 0.0f);
    deck(w, 0, 0.16f, 12.4f, 3.2f, 1.2f, C_CER2, C_GRAPH, 0.16f);
    deck(w, 0, 0.16f, 14.6f, 3.2f, 1.2f, C_CER2, C_GRAPH, 0.16f);
    // stair up to floor 2 (west side) — 12 steps 0.3 rise
    w.stairs(Vector3{ -9.0f, 0.0f, 15.2f }, Vector3{ 0, 0, 1 }, 4.2f, 0.30f, 0.36f, 12, M_CERAMIC, C_CER);
    // floor 2 deck at y=3.6, from z=20 to 44, x -12..-2 (west half) with gap in middle
    deck(w, -7.0f, 3.6f, 24.2f, 10.0f, 8.4f, C_CER, C_GRAPH, 0.5f);
    lane(w, -7.0f, 20.2f, -7.0f, 28.0f, 3.6f);
    w.addOrb(Vector3{ -7.0f, 4.6f, 24.0f });
    w.addCheck(Vector3{ -7.0f, 3.62f, 26.6f }, 0.0f);
    // wall-run along the west glass wall from z=28.4 to 44 (x=-12)
    runWallZ(w, -12.0f, 3.6f, 28.5f, 44.5f, 6.5f, 1.0f, U_CYAN);
    // hanging planter islands under the run (visual)
    w.box(M_CONCRETE, Vector3{ -8.0f, 7.0f, 33.0f }, Vector3{ 2.6f, 0.5f, 2.6f }, C_CONC, false, 0.05f);
    w.box(M_GRAPHITE, Vector3{ -8.0f, 11.0f, 33.0f }, Vector3{ 0.12f, 7.4f, 0.12f }, C_GRAPH, false, 0.02f);
    w.tree(Vector3{ -8.0f, 7.25f, 33.0f }, 3.0f, rng);
    w.box(M_CONCRETE, Vector3{ -8.4f, 7.0f, 40.0f }, Vector3{ 2.6f, 0.5f, 2.6f }, C_CONC, false, 0.05f);
    w.box(M_GRAPHITE, Vector3{ -8.4f, 11.0f, 40.0f }, Vector3{ 0.12f, 7.4f, 0.12f }, C_GRAPH, false, 0.02f);
    w.plant(Vector3{ -8.4f, 7.25f, 40.0f }, 1.2f, rng);
    w.addOrb(Vector3{ -10.2f, 5.6f, 36.0f });
    // landing platform at z=46.5 (floor 2)
    deck(w, -7.0f, 3.6f, 46.4f, 10.0f, 5.0f, C_CER, C_GRAPH, 0.5f);
    w.addCheck(Vector3{ -7.0f, 3.62f, 46.8f }, 0.0f);
    // cross the atrium on floating leaf platforms (east)
    deck(w, -2.0f, 4.4f, 49.6f, 2.4f, 2.4f, C_CER2, C_GRAPH, 0.4f);
    deck(w, 2.4f, 5.2f, 50.2f, 2.4f, 2.4f, C_CER2, C_GRAPH, 0.4f);
    deck(w, 6.8f, 6.0f, 49.6f, 2.4f, 2.4f, C_CER2, C_GRAPH, 0.4f);
    w.addOrb(Vector3{ 2.4f, 6.2f, 50.2f });
    // floor 3 east deck at y=6.8
    deck(w, 7.4f, 6.8f, 42.0f, 10.0f, 20.0f, C_CER, C_GRAPH, 0.5f);
    lane(w, 7.4f, 49.0f, 7.4f, 42.6f, 6.8f);
    w.addCheck(Vector3{ 7.4f, 6.82f, 46.0f }, 0.0f);
    // slide tunnel on floor 3
    w.box(M_GRAPHITE, Vector3{ 7.4f, 6.8f + 1.5f, 38.0f }, Vector3{ 6.0f, 0.4f, 3.0f }, C_GRAPH, false, 0.05f);
    w.box(M_CERAMIC, Vector3{ 7.4f, 6.8f + 2.6f, 38.0f }, Vector3{ 6.4f, 2.0f, 3.2f }, C_CER2, false, 0.05f);
    w.box(M_GLOW, Vector3{ 7.4f, 6.8f + 1.28f, 38.0f }, Vector3{ 5.8f, 0.06f, 0.12f }, teal, false, 0.0f, VF_PULSE);
    // jump pads + glass bridge to finish (east to centre)
    w.addPad(Vector3{ 7.4f, 6.8f, 33.0f }, Vector3{ -0.35f, 0.5f, 1.0f }, 13.0f, 1);
    deck(w, 3.0f, 11.0f, 27.0f, 8.0f, 7.0f, C_CER, C_GRAPH, 0.5f);
    lane(w, 5.6f, 30.0f, 4.2f, 29.4f, 11.0f);
    w.addOrb(Vector3{ 3.0f, 12.0f, 25.0f });
    w.addCheck(Vector3{ 3.0f, 11.02f, 27.0f }, 0.0f);
    // glass skybridge (final) to a suspended finish deck
    deck(w, 3.0f, 11.0f, 18.0f, 3.2f, 11.0f, C_CER2, C_GRAPH, 0.4f);
    w.box(M_GLASS, Vector3{ 1.6f, 11.9f, 18.0f }, Vector3{ 0.08f, 1.6f, 11.0f }, Col{ 190, 235, 245, 110 }, false, 0.0f);
    w.box(M_GLASS, Vector3{ 4.4f, 11.9f, 18.0f }, Vector3{ 0.08f, 1.6f, 11.0f }, Col{ 190, 235, 245, 110 }, false, 0.0f);
    w.addPad(Vector3{ 3.0f, 11.0f, 13.4f }, Vector3{ 0, 0.2f, -1 }, 11.0f, 0);
    deck(w, 3.0f, 11.0f, 3.0f, 11.0f, 11.0f, C_CER, C_GRAPH, 0.5f);
    finishGate(w, 3.0f, 11.0f, 0.4f, 3.14159f, U_CORAL);
    w.holoSign(Vector3{ 3.0f, 17.4f, 1.0f }, 0.0f, 5.6f, 1.4f, "GLASSHOUSE", "FINISH // ATRIUM", U_CYAN);
    w.setStart(Vector3{ 0, 0.02f, -3.6f }, 0.0f);
    // dressing
    billboard(w, 0, 7.0f, 2.0f, 0.0f, 5.0f, 1.25f, "GLASSHOUSE", "GOSGILA // ATRIUM BOTANI", U_CYAN);
    billboard(w, -9.0f, 5.2f, 14.6f, 1.2f, 4.4f, 1.1f, "TANGGA", "KE LANTAI 2", U_LIME);
    billboard(w, -7.4f, 5.4f, 21.4f, 0.2f, 4.4f, 1.1f, "DINDING KACA", "WALL-RUN", U_CYAN);
    billboard(w, 10.2f, 9.0f, 44.0f, -1.1f, 4.4f, 1.1f, "SLIDE", "C / ▼", U_YEL);
    for (int i = 0; i < 5; i++) { w.lamp(Vector3{ -8.6f + i * 4.3f, 0.0f, 10.0f }, 3.0f, teal); }
    w.lamp(Vector3{ -3.0f, 3.6f, 28.0f }, 3.0f, teal); w.lamp(Vector3{ 11.2f, 6.8f, 44.0f }, 3.0f, teal);
    w.tree(Vector3{ 9.6f, 0.0f, 22.0f }, 5.4f, rng); w.tree(Vector3{ -9.6f, 0.0f, 30.0f }, 5.0f, rng);
    w.plant(Vector3{ 9.2f, 0.0f, 5.0f }, 1.3f, rng);
}

// ---- 6. OVERPASS (transit deck, movers + lasers)
static void level6(World& w) {
    w.begin("OVERPASS", "GOSGILA CAMPUS // TRIAL 06", 5, 5, 56.0f);
    Rng rng(606);
    Col orange = accentCol(U_ORANGE), coral = accentCol(U_CORAL);
    deck(w, 0, 0.0f, 0, 11, 10, C_CER, C_GRAPH, 0.9f);
    lane(w, 0, -4.0f, 0, 5.0f, 0.0f);
    // first deck with laser sweeper (timed)
    deck(w, 0, 0.0f, 11.5f, 6.0f, 12.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 5.5f, 0, 17.0f, 0.0f);
    w.addLaser(Vector3{ 2.8f, 0.25f, 9.0f }, Vector3{ -2.8f, 0.25f, 9.0f }, 2.6f, 0.0f, 0.55f);
    w.addLaser(Vector3{ 2.8f, 0.25f, 13.0f }, Vector3{ -2.8f, 0.25f, 13.0f }, 2.6f, 0.5f, 0.55f);
    w.box(M_GLOW, Vector3{ -3.0f, 0.9f, 9.0f }, Vector3{ 0.14f, 1.8f, 0.14f }, coral, false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ 3.0f, 0.9f, 9.0f }, Vector3{ 0.14f, 1.8f, 0.14f }, coral, false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ -3.0f, 0.9f, 13.0f }, Vector3{ 0.14f, 1.8f, 0.14f }, coral, false, 0.02f, VF_PULSE);
    w.box(M_GLOW, Vector3{ 3.0f, 0.9f, 13.0f }, Vector3{ 0.14f, 1.8f, 0.14f }, coral, false, 0.02f, VF_PULSE);
    w.addOrb(Vector3{ 0, 1.1f, 11.0f });
    w.addCheck(Vector3{ 0, 0.02f, 15.6f }, 0.0f);
    // moving cargo containers crossing the gap forward (two movers, z from 20..34)
    w.addMover(Vector3{ -1.8f, 0.3f, 21.0f }, Vector3{ 3.8f, 0.5f, 3.8f }, Vector3{ 0, 0, 9.0f }, 6.4f, 0.0f, M_CERAMIC, C_CER);
    w.addMover(Vector3{ 1.8f, 0.3f, 24.0f }, Vector3{ 3.8f, 0.5f, 3.8f }, Vector3{ 0, 0, 9.0f }, 6.4f, 0.5f, M_METAL, C_METAL);
    // wall-run on a freight hull spanning the gap (x from 4.4..7.0 ← run face at x=4.4 facing -X? player runs along +Z)
    runWallZ(w, 5.4f, 0.3f, 19.0f, 37.0f, 7.0f, -1.0f, U_ORANGE);
    deck(w, 2.2f, 0.8f, 39.5f, 8.0f, 7.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 2.2f, 36.5f, 2.2f, 42.4f, 0.8f);
    w.addOrb(Vector3{ 2.2f, 1.9f, 40.0f });
    w.addCheck(Vector3{ 2.2f, 0.82f, 40.6f }, 0.0f);
    // freight containers stacked (visual) + ramp up
    w.box(M_CONCRETE, Vector3{ -6.5f, 2.0f, 43.0f }, Vector3{ 6.0f, 4.0f, 9.0f }, Hex(0xE2703A), true, 0.08f);
    w.box(M_GRAPHITE, Vector3{ -6.5f, 3.2f, 43.0f }, Vector3{ 6.05f, 0.30f, 9.05f }, C_GRAPH, false, 0.04f);
    w.box(M_CONCRETE, Vector3{ -6.5f, 6.0f, 43.0f }, Vector3{ 5.2f, 3.8f, 7.6f }, Hex(0x2E86AB), true, 0.08f);
    // stairs up to container top (y=7.9) then wall-run on train side to the upper deck
    w.stairs(Vector3{ -6.5f, 0.8f, 47.6f }, Vector3{ 0, 0, -1 }, 3.4f, 0.30f, 0.34f, 12, M_METAL, C_METAL);
    (void)rng;
    deck(w, -6.5f, 7.9f, 38.8f, 5.2f, 6.0f, C_CER, C_GRAPH, 0.5f);
    // moving "train" long platform (visual mover, safe) along the deck at y=8 to the east deck
    w.addMover(Vector3{ -2.0f, 8.0f, 36.0f }, Vector3{ 4.0f, 0.4f, 9.0f }, Vector3{ 7.0f, 0, 0 }, 7.0f, 0.0f, M_METAL, C_METAL);
    deck(w, 5.8f, 8.0f, 36.0f, 9.0f, 10.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 2.6f, 34.0f, 5.6f, 34.0f, 8.0f);
    w.addCheck(Vector3{ 5.8f, 8.02f, 35.0f }, 0.0f);
    // wall-run chain along north face of the big terminal wall (z=28.6 face) toward finish
    w.box(M_CERAMIC, Vector3{ 5.8f, 12.0f, 26.8f }, Vector3{ 14.0f, 8.0f, 1.2f }, C_CER, true, 0.06f);
    runWallX(w, 28.0f, 8.0f, -0.6f, 12.6f, 6.0f, 1.0f, U_ORANGE);
    w.addOrb(Vector3{ 6.0f, 10.2f, 30.0f });
    deck(w, 11.0f, 8.0f, 21.5f, 8.0f, 9.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 8.2f, 27.0f, 11.0f, 25.0f, 8.0f);
    w.addCheck(Vector3{ 11.0f, 8.02f, 24.0f }, 0.0f);
    // boost pad + long gap → finish deck
    w.addPad(Vector3{ 11.0f, 8.0f, 18.6f }, Vector3{ 0, 0.15f, -1 }, 14.0f, 0);
    deck(w, 11.0f, 8.0f, 7.0f, 11.0f, 10.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 11.0f, 11.0f, 11.0f, 5.0f, 8.0f);
    finishGate(w, 11.0f, 8.0f, 3.6f, 3.14159f, U_CORAL);
    w.holoSign(Vector3{ 11.0f, 14.4f, 4.2f }, 0.0f, 5.6f, 1.4f, "OVERPASS", "FINISH // TERMINAL", U_ORANGE);
    w.setStart(Vector3{ 0, 0.02f, -3.2f }, 0.0f);
    // dressing: gantry, signs, lamps, skyline
    billboard(w, -7.0f, 4.6f, 6.0f, 1.0f, 4.4f, 1.1f, "OVERPASS", "GOSGILA // TRANSIT", U_ORANGE);
    billboard(w, 4.4f, 3.4f, 15.0f, 3.14159f, 4.4f, 1.1f, "LASER", "LEWATI SAAT REDUP", U_CORAL);
    billboard(w, 10.2f, 11.6f, 31.0f, 0.0f, 4.4f, 1.1f, "KARGO", "PLATFORM BERGERAK", U_YEL);
    for (int i = 0; i < 4; i++) {
        w.box(M_GRAPHITE, Vector3{ -4.6f, 4.0f, 6.0f + i * 3.2f }, Vector3{ 0.3f, 8.0f, 0.3f }, C_GRAPH, false, 0.03f);
        w.box(M_GLOW, Vector3{ -4.6f, 8.1f, 6.0f + i * 3.2f }, Vector3{ 0.5f, 0.2f, 0.5f }, orange, false, 0.02f, VF_PULSE);
    }
    w.lamp(Vector3{ -4.4f, 0.0f, 4.2f }, 3.2f, orange); w.lamp(Vector3{ 4.4f, 0.0f, 4.2f }, 3.2f, orange);
    w.lamp(Vector3{ -0.6f, 0.8f, 41.6f }, 3.0f, orange); w.lamp(Vector3{ 1.4f, 8.0f, 32.0f }, 3.0f, orange);
    city(w, Vector3{ 0, 0, 24 }, 230.0f, 54, -80.0f, 506, Hex(0xE6D2C2), Hex(0xA9918A), 60, 170);
}

// ---- 7. HELIX (spiral climb around a central spire)
static void level7(World& w) {
    w.begin("HELIX", "GOSGILA CAMPUS // TRIAL 07", 6, 6, 54.0f);
    Rng rng(707);
    Col violet = accentCol(U_VIOLET), cyan = accentCol(U_CYAN);
    // central spire 6x6 from y=-5..~52 at origin
    w.box(M_CERAMIC, Vector3{ 0, 22.0f, 0 }, Vector3{ 6, 54.0f, 6 }, C_CER, true, 0.08f);
    for (int i = 0; i < 7; i++) w.box(M_GLOW, Vector3{ 0, 3.2f + i * 6.4f, 0 }, Vector3{ 6.12f, 0.16f, 6.12f }, violet, false, 0.0f, VF_PULSE);
    // start deck south
    deck(w, 0, 0.0f, 9.0f, 10, 8, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, 5.6f, 0, 10.0f, 0.0f);
    // spiral: 12 platforms around the spire radius 8, rising 3.2m each, 90° apart (4 per turn, 3 turns)
    struct Step { float ang; float y; float wd; };
    Step steps[13] = {
        { 90, 0.0f, 4.6f }, { 45, 1.2f, 4.4f }, { 0, 2.6f, 4.4f }, { -45, 4.2f, 4.2f },
        { -90, 5.8f, 4.4f }, { -135, 7.4f, 4.2f }, { 180, 9.2f, 4.6f }, { 135, 11.0f, 4.2f },
        { 90, 12.8f, 4.2f }, { 45, 14.6f, 4.2f }, { 0, 16.4f, 4.4f }, { -45, 18.2f, 4.4f }, { -90, 19.8f, 5.0f }
    };
    for (int i = 0; i < 13; i++) {
        float a = steps[i].ang * DEG2RAD;
        float rr = 8.0f + (i % 2) * 0.8f;
        float cx = cosf(a) * rr, cz = sinf(a) * rr;
        float wd = steps[i].wd;
        deck(w, cx, steps[i].y, cz, wd, wd, i % 3 == 0 ? C_CER2 : C_CER, C_GRAPH, 0.5f);
        if (i > 0 && i % 2 == 0) lane(w, cx, cz, cx, cz, steps[i].y, Hex(0xFFC93C), 0.8f);
    }
    // wall-run faces on the spire between steps (4 sides) – visuals + triggers facing outward
    runWallZ(w, 3.0f, 1.0f, -6.0f, 6.0f, 6.0f, 1.0f, U_VIOLET);
    runWallZ(w, -3.0f, 6.0f, -6.0f, 6.0f, 6.0f, -1.0f, U_VIOLET);
    runWallX(w, 3.0f, 12.0f, -6.0f, 6.0f, 6.0f, 1.0f, U_VIOLET);
    runWallX(w, -3.0f, 17.0f, -6.0f, 6.0f, 5.0f, -1.0f, U_VIOLET);
    w.addPad(Vector3{ 0, 0.0f, 6.2f }, Vector3{ 0, 0.4f, 0.4f }, 12.0f, 1);
    w.addOrb(Vector3{ cosf(45 * DEG2RAD) * 8.6f, 2.4f, sinf(45 * DEG2RAD) * 8.6f });
    w.addOrb(Vector3{ cosf(-135 * DEG2RAD) * 8.6f, 8.6f, sinf(-135 * DEG2RAD) * 8.6f });
    w.addOrb(Vector3{ cosf(0 * DEG2RAD) * 8.8f, 17.6f, 0.0f });
    w.addCheck(Vector3{ 0, 9.22f, -8.4f }, -1.5708f);
    w.addCheck(Vector3{ 8.2f, 16.42f, 0.0f }, 0.0f);
    // top: floating ring deck at y=22 around the spire top, reachable from last step (19.8)
    for (int i = 0; i < 8; i++) {
        float a0 = i * 45.0f * DEG2RAD, a1 = (i + 1) * 45.0f * DEG2RAD;
        float am = (a0 + a1) * 0.5f;
        float rr = 7.6f;
        deck(w, cosf(am) * rr, 22.0f, sinf(am) * rr, 4.4f, 4.4f, C_CER2, C_GRAPH, 0.5f);
    }
    // finish pad on top of spire
    deck(w, 0, 25.6f, 0, 6.4f, 6.4f, C_CER, C_GRAPH, 0.5f);
    w.addPad(Vector3{ 0, 22.0f, 5.0f }, Vector3{ 0, 0, -1 }, 0.0f, 0);
    w.stairs(Vector3{ 0, 22.0f, 4.6f }, Vector3{ 0, 0, -1 }, 3.0f, 0.30f, 0.32f, 12, M_CERAMIC, C_CER);
    // wait: stairs from ring at z=+4.6 going -Z reach y=25.6 at z=0.76 — cut a hole by placing finish deck on top at z=-? keep simple: finish gate on top deck
    w.box(M_GLOW, Vector3{ 0, 25.66f, 0 }, Vector3{ 6.2f, 0.06f, 0.6f }, violet, false, 0.0f, VF_PULSE);
    finishGate(w, 0, 25.6f, -1.6f, 3.14159f, U_CORAL);
    w.holoSign(Vector3{ 0, 32.2f, -1.0f }, 0.0f, 5.6f, 1.4f, "HELIX", "FINISH // SPIRE 26M", U_VIOLET);
    w.setStart(Vector3{ 0, 0.02f, 11.4f }, 3.14159f);
    // floating decorative rings around spire
    w.torus(M_GLOW, Vector3{ 0, 8.0f, 0 }, 12.5f, 0.16f, 1, violet, 28, 6, VF_PULSE);
    w.torus(M_GLOW, Vector3{ 0, 18.0f, 0 }, 13.5f, 0.16f, 1, violet, 28, 6, VF_PULSE);
    billboard(w, 0, 5.4f, 12.2f, 3.14159f, 4.6f, 1.1f, "HELIX", "GOSGILA // SPIRE", U_VIOLET);
    billboard(w, 9.5f, 6.8f, -9.2f, 2.2f, 4.4f, 1.1f, "WALL-RUN", "PUTAR TERUS", U_CYAN);
    for (int i = 0; i < 6; i++) { float a = i * 60.0f * DEG2RAD; w.lamp(Vector3{ cosf(a) * 11.0f, 0.0f, sinf(a) * 11.0f }, 3.0f, violet); }
    city(w, Vector3{ 0, 0, 0 }, 240.0f, 56, -80.0f, 507, Hex(0xC9C6EE), Hex(0x8E8CC8), 70, 190);
}

// ---- 8. ZERO (final gauntlet)
static void level8(World& w) {
    w.begin("ZERO", "GOSGILA CAMPUS // TRIAL 08", 7, 7, 74.0f);
    Rng rng(808);
    Col pink = accentCol(U_PINK), cyan = accentCol(U_CYAN);
    deck(w, 0, 0.0f, 0, 10, 9, C_CER, C_GRAPH, 0.8f);
    lane(w, 0, -3.8f, 0, 4.6f, 0.0f);
    w.addOrb(Vector3{ 0, 1.0f, 2.6f });
    // sprint lane with slide tunnel + laser
    deck(w, 0, 0.0f, 10.0f, 5.0f, 12.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 4.2f, 0, 15.6f, 0.0f);
    w.box(M_GRAPHITE, Vector3{ 0, 1.5f, 7.4f }, Vector3{ 5.0f, 0.4f, 2.6f }, C_GRAPH, false, 0.05f);
    w.box(M_CERAMIC, Vector3{ -2.6f, 1.4f, 7.4f }, Vector3{ 0.4f, 2.8f, 2.8f }, C_CER, true, 0.04f);
    w.box(M_CERAMIC, Vector3{ 2.6f, 1.4f, 7.4f }, Vector3{ 0.4f, 2.8f, 2.8f }, C_CER, true, 0.04f);
    w.addLaser(Vector3{ 2.3f, 0.22f, 12.4f }, Vector3{ -2.3f, 0.22f, 12.4f }, 2.4f, 0.2f, 0.52f);
    w.addCheck(Vector3{ 0, 0.02f, 14.4f }, 0.0f);
    // boost gap jump to a wallrun channel (three walls: left, right, then cross)
    w.addPad(Vector3{ 0, 0.0f, 15.0f }, Vector3{ 0, 0.22f, 1 }, 15.0f, 0);
    runWallZ(w, -2.8f, 2.2f, 26.0f, 44.0f, 6.5f, 1.0f, U_PINK);
    runWallZ(w, 2.8f, 2.2f, 26.0f, 44.0f, 6.5f, -1.0f, U_PINK);
    w.addOrb(Vector3{ 0, 4.6f, 35.0f });
    deck(w, 0, 3.0f, 46.6f, 6.4f, 6.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 0, 43.6f, 0, 49.2f, 3.0f);
    w.addCheck(Vector3{ 0, 3.02f, 47.0f }, 0.0f);
    // mover ferries across a wide gap (two staggered)
    w.addMover(Vector3{ -1.4f, 3.1f, 54.0f }, Vector3{ 3.6f, 0.5f, 3.6f }, Vector3{ 0, 0, 8.0f }, 6.0f, 0.0f, M_CERAMIC, C_CER);
    w.addMover(Vector3{ 1.6f, 3.5f, 56.0f }, Vector3{ 3.6f, 0.5f, 3.6f }, Vector3{ 0, 0, 8.0f }, 6.0f, 0.5f, M_METAL, C_METAL);
    deck(w, 1.2f, 4.0f, 71.0f, 8.0f, 8.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 1.2f, 67.2f, 1.2f, 74.2f, 4.0f);
    w.addOrb(Vector3{ 1.2f, 5.0f, 72.0f });
    w.addCheck(Vector3{ 1.2f, 4.02f, 71.6f }, 0.0f);
    // vertical wall: wall-run ascent on big wall + jump pads
    w.box(M_CERAMIC, Vector3{ 8.4f, 11.0f, 78.0f }, Vector3{ 1.0f, 14.0f, 14.0f }, C_CER, true, 0.06f);
    runWallZ(w, 7.9f, 4.0f, 74.4f, 86.4f, 11.0f, -1.0f, U_PINK);
    w.addMover(Vector3{ 2.0f, 4.4f, 77.5f }, Vector3{ 3.2f, 0.5f, 3.2f }, Vector3{ 0, 6.0f, 0 }, 5.0f, 0.0f, M_METAL, C_METAL);
    w.addMover(Vector3{ 4.4f, 10.4f, 80.5f }, Vector3{ 3.2f, 0.5f, 3.2f }, Vector3{ 0, 0, 5.0f }, 5.5f, 0.25f, M_METAL, C_METAL);
    deck(w, 4.6f, 9.6f, 90.0f, 8.0f, 8.0f, C_CER, C_GRAPH, 0.6f);
    lane(w, 2.2f, 89.4f, 4.6f, 89.8f, 9.6f);
    w.addOrb(Vector3{ 4.6f, 10.6f, 92.0f });
    w.addCheck(Vector3{ 4.6f, 9.62f, 90.2f }, 0.0f);
    // jump pad over the sky to the finish tower roof
    w.addPad(Vector3{ 4.6f, 9.6f, 92.6f }, Vector3{ 0, 0.42f, 1 }, 15.0f, 1);
    deck(w, 4.6f, 16.0f, 104.0f, 12.0f, 14.0f, C_CER, C_GRAPH, 0.7f);
    lane(w, 4.6f, 97.6f, 4.6f, 107.5f, 16.0f);
    w.addOrb(Vector3{ 9.0f, 17.0f, 103.0f });
    finishGate(w, 4.6f, 16.0f, 109.2f, 0.0f, U_CORAL);
    w.holoSign(Vector3{ 4.6f, 22.6f, 108.6f }, 3.14159f, 6.0f, 1.5f, "ZERO", "FINISH // TRIAL TERAKHIR", U_PINK);
    w.setStart(Vector3{ 0, 0.02f, -3.0f }, 0.0f);
    // dressing
    billboard(w, -6.6f, 4.4f, 3.0f, 1.0f, 4.6f, 1.1f, "ZERO", "GOSGILA // FINAL", U_PINK);
    billboard(w, 3.6f, 3.4f, 12.0f, 3.14159f, 4.4f, 1.1f, "BOOST", "JANGAN BERHENTI", U_CYAN);
    billboard(w, -5.4f, 7.0f, 48.0f, 0.4f, 4.4f, 1.1f, "FERRY", "DUA PLATFORM", U_YEL);
    billboard(w, 10.4f, 15.2f, 80.0f, -1.2f, 4.4f, 1.1f, "LIFT", "NAIK KE ATAS", U_LIME);
    for (int i = 0; i < 5; i++) { w.box(M_GRAPHITE, Vector3{ 11.5f, 4.0f + i * 2.0f, 96.0f + i * 2.0f }, Vector3{ 0.4f, 14.0f, 0.4f }, C_GRAPH, false, 0.03f); }
    w.lamp(Vector3{ -4.4f, 0.0f, 4.0f }, 3.2f, pink); w.lamp(Vector3{ 4.4f, 0.0f, 4.0f }, 3.2f, pink);
    w.lamp(Vector3{ -2.4f, 3.0f, 48.6f }, 3.0f, pink); w.lamp(Vector3{ 7.6f, 16.0f, 104.6f }, 3.4f, pink);
    w.tree(Vector3{ -3.4f, 0.0f, -2.8f }, 3.8f, rng);
    w.plant(Vector3{ 3.6f, 0.0f, -2.8f }, 1.05f, rng);
    city(w, Vector3{ 4, 0, 60 }, 260.0f, 60, -90.0f, 508, Hex(0xE8C8DC), Hex(0x9A9AD0), 80, 210);
}

// ============================================================ registry
int levelCount() { return 8; }

void buildLevel(int idx, World& w) {
    switch (idx) {
    case 0: level1(w); break;
    case 1: level2(w); break;
    case 2: level3(w); break;
    case 3: level4(w); break;
    case 4: level5(w); break;
    case 5: level6(w); break;
    case 6: level7(w); break;
    default: level8(w); break;
    }
    // bob-authored dressing shared by every trial: a hovering "Z-EYE" camera drone greets the runner at the start
    Vector3 sp = w.start;
    float yaw = w.startYaw;
    Vector3 fwd = { sinf(yaw), 0, cosf(yaw) };
    w.meshFile("assets/models/drone.pzmesh", Vector3{ sp.x - fwd.z * 1.9f + fwd.x * 3.0f, sp.y + 3.05f, sp.z + fwd.x * 1.9f + fwd.z * 3.0f }, yaw * RAD2DEG + 155.0f, 1.0f);
}

// ============================================================ MENU BACKDROP WORLD
void buildMenuWorld(World& w) {
    w.begin("CAMPUS", "SEASON 03 // SOLAR CAMPUS", 0, -1, 0.0f);
    Rng rng(4242);
    Col cyan = accentCol(U_CYAN), coral = accentCol(U_CORAL), lime = accentCol(U_LIME);
    // hero rooftop
    deck(w, 0, 0.0f, 0, 26, 24, C_CER, C_GRAPH, 1.0f);
    // inlaid circle (landing pad style)
    w.torus(M_METAL, Vector3{ 0, 0.04f, 2.0f }, 5.2f, 0.14f, 1, coral, 36, 6);
    w.torus(M_GLOW, Vector3{ 0, 0.04f, 2.0f }, 3.4f, 0.10f, 1, cyan, 36, 6, VF_PULSE);
    // raised runway stage with glowing edge
    deck(w, 0, 0.9f, 7.0f, 12, 7.0f, C_CER2, C_GRAPH, 0.9f);
    w.box(M_GLOW, Vector3{ 0, 0.86f, 10.56f }, Vector3{ 11.4f, 0.08f, 0.08f }, cyan, false, 0.02f, VF_PULSE);
    // stairs down/up on the sides of the stage
    w.stairs(Vector3{ -6.6f, 0.0f, 6.0f }, Vector3{ 1, 0, 0 }, 4.5f, 0.22f, 0.30f, 4, M_CERAMIC, C_CER2);
    // hero statue "THE RUNNER" (bob-authored, assets/models/runner.pzmesh) on the stage
    bool heroOk = w.meshFile("assets/models/runner.pzmesh", Vector3{ 3.9f, 0.92f, 6.6f }, 34.0f, 1.22f);
    if (!heroOk) {
        w.box(M_CERAMIC, Vector3{ 3.6f, 1.2f, 6.4f }, Vector3{ 1.6f, 0.6f, 1.6f }, C_CER, false, 0.06f);
        w.box(M_CERAMIC, Vector3{ 3.6f, 1.9f, 6.4f }, Vector3{ 0.7f, 1.0f, 0.7f }, C_CER, false, 0.10f);
        w.box(M_CERAMIC, Vector3{ 3.6f, 2.62f, 6.4f }, Vector3{ 0.46f, 0.46f, 0.46f }, C_CER, false, 0.12f);
        w.box(M_GLOW, Vector3{ 3.6f, 2.62f, 6.64f }, Vector3{ 0.36f, 0.10f, 0.06f }, cyan, false, 0.02f, VF_PULSE);
    }
    // bob beacons flanking the stage + hovering camera drones ("Z-EYE")
    w.meshFile("assets/models/beacon.pzmesh", Vector3{ -4.9f, 0.92f, 9.7f }, 22.0f, 1.0f);
    w.meshFile("assets/models/beacon.pzmesh", Vector3{ 5.2f, 0.92f, 4.35f }, -24.0f, 1.0f);
    w.meshFile("assets/models/beacon.pzmesh", Vector3{ -8.6f, 0.0f, 10.6f }, 12.0f, 1.05f);
    w.meshFile("assets/models/drone.pzmesh", Vector3{ 1.2f, 4.7f, 8.2f }, 24.0f, 1.0f);
    w.meshFile("assets/models/drone.pzmesh", Vector3{ -3.4f, 5.6f, 3.2f }, 6.0f, 0.95f);
    w.meshFile("assets/models/drone.pzmesh", Vector3{ 7.4f, 6.4f, -1.6f }, -32.0f, 0.9f);
    w.meshFile("assets/models/drone.pzmesh", Vector3{ -7.8f, 4.2f, -2.4f }, 150.0f, 0.85f);
    // monoliths / blades behind
    towerBlock(w, -8.5f, 0, -4.0f, 5.0f, 5.0f, 30.0f, U_CYAN);
    towerBlock(w, 9.0f, 0, -6.0f, 6.0f, 6.0f, 40.0f, U_CORAL);
    towerBlock(w, -2.0f, 0, -9.5f, 7.0f, 5.0f, 22.0f, U_LIME);
    // giant holo ring + floating slabs in the sky
    w.torus(M_GLOW, Vector3{ 14.0f, 30.0f, -24.0f }, 10.0f, 0.35f, 0, cyan, 32, 8, VF_PULSE);
    w.torus(M_GLOW, Vector3{ -18.0f, 44.0f, -40.0f }, 8.0f, 0.30f, 2, coral, 32, 8, VF_PULSE);
    // rooftop garden
    w.box(M_CONCRETE, Vector3{ -8.8f, 0.4f, 6.0f }, Vector3{ 3.0f, 0.8f, 6.0f }, C_CONC, true, 0.06f);
    w.tree(Vector3{ -8.8f, 0.8f, 4.0f }, 5.2f, rng);
    w.tree(Vector3{ -8.8f, 0.8f, 7.4f }, 4.0f, rng);
    w.box(M_CONCRETE, Vector3{ 8.6f, 0.4f, 3.0f }, Vector3{ 3.2f, 0.8f, 3.2f }, C_CONC, true, 0.06f);
    w.plant(Vector3{ 8.6f, 0.8f, 3.0f }, 1.4f, rng);
    // glass railing around the roof edge (front)
    w.rail(Vector3{ -12.4f, 0.0f, 11.4f }, Vector3{ -4.6f, 0.0f, 11.4f }, C_METAL, 1.02f, 2.2f);
    w.rail(Vector3{ 4.6f, 0.0f, 11.4f }, Vector3{ 12.4f, 0.0f, 11.4f }, C_METAL, 1.02f, 2.2f);
    // lamps
    w.lamp(Vector3{ -5.4f, 0.0f, 10.4f }, 4.2f, cyan);
    w.lamp(Vector3{ 5.4f, 0.0f, 10.4f }, 4.2f, cyan);
    w.lamp(Vector3{ -11.6f, 0.0f, 0.0f }, 4.6f, cyan);
    w.lamp(Vector3{ 11.6f, 0.0f, 0.0f }, 4.6f, cyan);
    // billboards
    w.holoSign(Vector3{ 0, 4.4f, 10.2f }, 3.14159f, 8.4f, 2.1f, "GOSGILA", "SOLAR CAMPUS // TRIALS", U_CYAN, 0);
    w.holoSign(Vector3{ -8.8f, 6.2f, -6.4f }, 0.7f, 6.0f, 1.5f, "RUNNER", "ID // 0007", U_YEL, 0);
    w.holoSign(Vector3{ 9.2f, 8.4f, -8.6f }, -0.8f, 6.0f, 1.5f, "SEASON 03", "SOLAR CAMPUS", U_CORAL, 0);
    // floating light blades in bg (adds depth & motion with pulse)
    for (int i = 0; i < 14; i++) {
        float a = i * 0.449f + rng.r(-0.1f, 0.1f);
        float rr = rng.r(26.0f, 60.0f);
        Vector3 c = { cosf(a) * rr, rng.r(4.0f, 36.0f), sinf(a) * rr - 8.0f };
        w.box(M_GLOW, c, Vector3{ rng.r(2.0f, 6.0f), 0.10f, 0.22f }, i % 3 == 0 ? coral : (i % 3 == 1 ? cyan : lime), false, 0.0f, VF_PULSE);
    }
    // far skyline ring
    city(w, Vector3{ 0, 0, -10 }, 170.0f, 64, -70.0f, 91, Hex(0xC9DDF0), Hex(0x86A9CE), 50, 190);
    w.setStart(Vector3{ 0, 0.0f, 2.2f }, 0.0f);
}
