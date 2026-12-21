// PARKOUR//ZERO v3 — world: chunked geometry, collision, triggers, culling cells
#pragma once
#include "core.h"
#include <unordered_map>

// ---------------------------------------------------------------- atmosphere look (per theme)
struct Look {
    Vector3 sunDir = { 0.45f, 0.72f, 0.35f };     // toward sun
    Vector3 zenith = { 0.05f, 0.30f, 0.95f };
    Vector3 horizon = { 0.55f, 0.85f, 1.00f };
    Vector3 ground = { 0.60f, 0.80f, 0.95f };
    Vector3 sunCol = { 1.00f, 0.93f, 0.80f };
    Vector3 cloudLit = { 1.00f, 0.99f, 0.98f };
    Vector3 cloudShade = { 0.55f, 0.68f, 0.86f };
    Vector3 fogCol = { 0.62f, 0.85f, 1.00f };
    Vector3 ambSky = { 0.34f, 0.52f, 0.78f };
    Vector3 ambGround = { 0.24f, 0.30f, 0.38f };
    Vector3 windowCol = { 1.0f, 0.85f, 0.55f };
    Vector3 tint = { 1.02f, 1.00f, 0.98f };
    Vector3 rayTint = { 1.0f, 0.93f, 0.80f };
    float fogDensity = 0.0016f, fogHeight = 22.0f;
    float cloudH = 320.0f, cloudCover = 0.50f, cloudScale = 0.0022f;
    float exposure = 1.05f, saturation = 1.14f, contrast = 1.06f;
    float vignette = 0.22f, ca = 0.5f, bloomThr = 1.02f, bloomKnee = 0.55f, bloomAmt = 0.62f, rayAmt = 0.55f;
    float emissive = 1.0f, sunScale = 1.0f, grain = 0.016f;
};
Look LookForTheme(int theme);   // defined in levels.cpp

// ---------------------------------------------------------------- runtime structures
struct Solid {
    Box b;
    int kind;            // 0 box, 1 ramp floor, 2 mover (uses mover index)
    Vector3 rampO;       // ramp low edge origin (x,z used)
    Vector3 rampDir;     // horizontal unit
    float rampLen = 0, h0 = 0, h1 = 0;
    int mover = -1;
};

struct Pad { Vector3 pos, dir; float power; int type; };   // type 0 boost, 1 jump
struct WallRunStrip { Box trigger; Vector3 n, t; };
struct OrbEnt { Vector3 pos; float phase; bool taken; };
struct CheckEnt { Vector3 pos; float yaw; bool hit; };
struct LaserEnt { Vector3 a, b; float period, phase, duty; };
struct MoverEnt {
    Vector3 base, size, delta; float period, phase; MatId mat; Col col; uint8_t flags;
    Vector3 pos; // current
    uint32_t idxOff = 0, idxCount = 0; // dynamic mesh range (relative to dynIdx)
    int solidIdx = -1;
};
struct SignEnt { Vector3 pos, right, up; float w, h; std::string text, sub; uint32_t color; int slot; int kind; };

struct ChunkRange { uint8_t mat; uint32_t off, count; };
struct Chunk {
    Box bounds; int gx = 0, gz = 0; bool bg = false;
    ChunkRange ranges[8]; int nRanges = 0;
};

struct WorldBuildChunk {
    Box bounds; bool empty = true;
    std::vector<uint32_t> idx[M_COUNT];
    std::vector<uint32_t> idxGlass[M_COUNT]; // transparent geometry (glass/water)
    std::vector<uint32_t> idxHolo;           // additive signs
    std::vector<uint32_t> idxGlow;           // additive glow (rare) - unused
};

struct World {
    // ---------------- level meta (set by builder)
    std::string name = "TRIAL", sub;
    int theme = 0, id = 0;
    float par = 45.0f;
    Vector3 start = { 0, 1, 0 };
    float startYaw = 0.0f;
    Vector3 finishPos = { 0, 0, 10 };
    float finishYaw = 0.0f;
    int orbCount = 0;

    // ---------------- geometry build
    std::vector<Vert> verts;
    std::unordered_map<int, WorldBuildChunk> bchunks;   // cell chunks
    WorldBuildChunk bgChunk;                            // backdrop (always drawn)
    std::vector<Vert> dynVerts; std::vector<uint32_t> dynIdx; // reserved (movers drawn from mesh)
    int cellSize = 16;

    // ---------------- gameplay entities
    std::vector<Solid> solids;
    std::vector<Pad> pads;
    std::vector<WallRunStrip> wallruns;
    std::vector<OrbEnt> orbs;
    std::vector<CheckEnt> checks;
    std::vector<LaserEnt> lasers;
    std::vector<MoverEnt> movers;
    std::vector<SignEnt> signs;
    float timeNow = 0.0f; // world clock (set by game loop, for movers)

    // ---------------- culling grid
    int gx0 = 0, gz0 = 0, gnx = 0, gnz = 0;
    std::vector<uint8_t> cellAdj;     // gnx*gnz*4  (bit per dir: +x,-x,+z,-z)
    std::vector<uint8_t> cellSeen;    // per frame
    int seenStamp = 0;

    // ---------------- gpu
    int gpuCell = -1; // not used
    GLuint vbo = 0, ebo = 0, vao = 0;
    std::vector<Chunk> chunks;
    std::vector<Chunk> bgChunks;
    int chunkVertBase = 0;
    GLuint signTex = 0;
    int signTexH = 0;
    uint32_t dynBase = 0, dynIdxBase = 0;
    int buildBg = 0;
    // spatial hash for solids
    int sgx0 = 0, sgz0 = 0, sgnx = 0, sgnz = 0;
    std::vector<std::vector<int>> solidGrid;
    mutable std::vector<int> gQueryScratch;

    // ---------------- build api
    void begin(const char* nm, const char* subtitle, int themeId, int levelId, float parTime);

    // shapes (visual only unless noted)
    // c = center, s = size. big boxes auto-split into <=12m tiles so culling cells stay tight.
    void box(MatId mat, Vector3 c, Vector3 s, Col col, bool solid = true, float bevel = 0.045f, uint8_t flags = 0, float uvSeed = 0.0f);
    void boxRaw(MatId mat, Vector3 c, Vector3 s, Col col, uint8_t flags = 0);   // no bevel, no solid
    // wedge ramp: c=(x,z) center, y = bottom. dir: 0:+x 1:-x 2:+z 3:-z = ascent direction; hLow/hHigh above bottom.
    void ramp(MatId mat, Vector3 c, Vector3 s, int dir, float hLow, float hHigh, Col col, bool solid = true);
    void quad(MatId mat, Vector3 a, Vector3 b, Vector3 c, Vector3 d, Col col, uint8_t flags = 0, float u0 = 0, float v0 = 0, float u1 = 1, float v1 = 1, bool glass = false, bool holo = false);
    void cyl(MatId mat, Vector3 base, float r, float h, int axis, Col col, int segs = 8, bool solid = false, float rTop = -1);
    void sphere(MatId mat, Vector3 c, float r, Col col, int segs = 8, int rings = 5, uint8_t flags = 0, float squashY = 1.0f);
    void glowLine(Vector3 a, Vector3 b, float thick, Col col, MatId mat = M_GLOW, uint8_t flags = 0);
    void rail(Vector3 a, Vector3 b, Col col, float post = 1.05f, float every = 2.4f);
    void stairs(Vector3 base, Vector3 dir, float width, float rise, float run, int steps, MatId mat, Col col);
    void plant(Vector3 pos, float scale, Rng& rng);
    void tree(Vector3 pos, float height, Rng& rng);
    void lamp(Vector3 pos, float height, Col col);
    // backdrop city (added to bg chunk, never blocks visibility)
    void skyline(Vector3 center, float radius, int count, float baseY, Rng& rng, Col colA, Col colB, float hMin, float hMax);
    // textured hologram sign (text rendered to shared atlas by ui::renderSignAtlas)
    void holoSign(Vector3 pos, float yaw, float w, float h, const char* text, const char* sub, uint32_t color, int kind = 0);
    void frame(Vector3 pos, float yaw, float w, float h, float thick, Col col, MatId mat = M_GRAPHITE); // sign backing frame
    void torus(MatId mat, Vector3 c, float R, float r, int axis, Col col, int segs = 14, int rings = 7, uint8_t flags = 0);
    // imported bob mesh (.pzmesh in assets/models): pos = base point, yawDeg around Y, uniform scale
    bool meshFile(const char* path, Vector3 pos, float yawDeg, float scale, Col tint = Col{ 255, 255, 255, 255 });

    // gameplay
    void addPad(Vector3 pos, Vector3 dir, float power, int type);
    void addWallRun(Vector3 center, Vector3 size, Vector3 normal, bool visual = true);
    void addOrb(Vector3 p);
    void addCheck(Vector3 p, float yaw);
    void addLaser(Vector3 a, Vector3 b, float period, float phase, float duty);
    int addMover(Vector3 base, Vector3 size, Vector3 delta, float period, float phase, MatId mat, Col col);
    void setStart(Vector3 p, float yaw);
    void setFinish(Vector3 p, float yaw);

    // ---------------- finalize (build GPU buffers, cells)
    void finalize();
    void clearRuntime();

    // ---------------- runtime collision
    int cellOf(Vector3 p) const { int gx = (int)floorf((p.x) / cellSize) - gx0; int gz = (int)floorf((p.z) / cellSize) - gz0; return gz * gnx + gx; }
    void computeVisibility(Vector3 p);
    bool cellVisible(int gx, int gz) const;
    float floorAt(float x, float z, float footY, float radius, const Solid** hitSolid = nullptr) const;
    float ceilAt(float x, float z, float headY, float radius) const;
    float rampHeight(const Solid& s, float x, float z) const;
    bool rayBlocked(Vector3 a, Vector3 b) const;
    void querySolids(Box area, std::vector<int>& out) const;
    void moveMovers(float t);
    Vector3 moverVel(int i, float t) const;
};

extern std::vector<World*> gLevels; // unused

// ---------------------------------------------------------------- levels registry
int levelCount();
void buildLevel(int idx, World& w);
void buildMenuWorld(World& w);
Look LookForTheme(int theme);
