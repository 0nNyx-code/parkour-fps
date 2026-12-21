// PARKOUR//ZERO v3 — renderer: shadow map, HDR forward pass, bloom, motion blur, god rays, FXAA
#pragma once
#include "core.h"
#include "world.h"
#include "gfx.h"

struct Quality {
    float scale = 0.9f;        // base internal render scale
    int shadowSize = 1024;
    bool softShadow = true;
    bool bloom = true;
    bool motionBlur = true;
    bool godrays = true;
    bool fxaa = true;
    bool ssao = false;
    bool dynamicRes = true;
};

struct Stats {
    int drawCalls = 0, tris = 0;
    int chunksDrawn = 0, chunksCulledFrustum = 0, chunksCulledOccl = 0, chunksTotal = 0;
    float frameMs = 16.0f, scale = 1.0f;
    int particles = 0;
};

struct ViewInfo {
    Vector3 pos = { 0, 1.6f, 0 };
    float yaw = 0, pitch = 0, roll = 0;
    float fov = 88.0f;
    float time = 0.0f, dt = 0.016f;
    float speed01 = 0.0f;       // 0..1 speed streaks / radial blur
    float flash = 0.0f;         // white/colored flash 0..1
    Vector3 flashCol = { 1, 1, 1 };
    float fade = 0.0f;          // black fade 0..1
    float caBoost = 0.0f;
    int debugView = 0;          // 0 normal, 1 raw scene, 2 bloom, 3 depth, 4 rays, 5 ldr pre-fxaa
};

// viewmodel geometry is built in camera space by player code: pos(x right, y up, z back), forward = -z
struct ViewModelDraw {
    const Vert* verts = nullptr; uint32_t vertCount = 0;
    const uint32_t* idx = nullptr; uint32_t idxCount = 0;
};

class Renderer {
public:
    bool init(int screenW, int screenH);
    void shutdown();
    void resize(int screenW, int screenH);
    void setQuality(const Quality& q);
    Quality quality;

    // full frame: renders 3D world + post to the default framebuffer (UI drawn afterwards by raylib)
    void render(World& w, const Look& look, const ViewInfo& view, const ViewModelDraw* vm, const float* partData, int partVerts, int partCount, Stats& stats);

    int screenW() const { return sw; }
    int screenH() const { return sh; }
    int renderW() const { return rw; }
    int renderH() const { return rh; }
    float currentScale() const { return effScale; }

    Matrix prevVP;  bool hasPrev = false;

private:
    int sw = 0, sh = 0;
    int rw = 0, rh = 0;
    float effScale = 1.0f;
    float frameMsEma = 16.0f;
    bool hdrOk = true;
    double lastResizeCheck = 0;

    gfx::Fbo scene, mbFbo, ldr, rays, shadow;
    static const int BLOOM_LV = 6;
    gfx::Fbo bloomA[BLOOM_LV], bloomB[BLOOM_LV];
    int bloomLevels = 5;

    GLuint pSky = 0, pUber = 0, pDbgPos = 0, pDepth = 0, pGlass = 0, pHolo = 0, pPart = 0, pMb = 0, pBloomPre = 0, pBloomDown = 0, pBloomUp = 0, pRays = 0, pComp = 0, pFxaa = 0, pCopy = 0;
    GLuint noiseTex = 0;
    GLuint partVbo = 0, partVao = 0, partIbo = 0;
    GLuint vmVbo = 0, vmVao = 0, vmIbo = 0;
    int partIboCap = 0;
    int vmVertCap = 0, vmIdxCap = 0;
    Matrix vMat, pMat, vpMat, invVPMat, lVPMat;
    Vector3 camPos;

    void buildTargets();
    void destroyTargets();
    void createPartBuffers();
    void createVmBuffers();
    void drawWorldGeometry(World& w, const Frustum& fr, const Look& look, bool depthOnly, Stats* st, const Frustum* lightFr);
};
