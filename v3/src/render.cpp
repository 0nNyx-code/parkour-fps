#include "render.h"
#include "gfx.h"
#include "shaders_gen.h"
#include "rlgl.h"
#include <unordered_map>

static std::unordered_map<uint64_t, GLint> gLocCache;
static GLint locOf(GLuint p, const char* n) {
    uint64_t h = 1469598103934665603ULL;
    for (const char* c = n; *c; c++) { h ^= (uint8_t)*c; h *= 1099511628211ULL; }
    uint64_t key = ((uint64_t)p << 32) ^ (h & 0xffffffffULL);
    auto it = gLocCache.find(key);
    if (it != gLocCache.end()) return it->second;
    GLint l = glGetUniformLocation(p, n);
    gLocCache[key] = l;
    return l;
}
static inline void u1f(GLuint p, const char* n, float v) { glUniform1f(locOf(p, n), v); }
static inline void u2f(GLuint p, const char* n, float a, float b) { glUniform2f(locOf(p, n), a, b); }
static inline void u3f(GLuint p, const char* n, Vector3 v) { glUniform3f(locOf(p, n), v.x, v.y, v.z); }
// raymath stores matrices row-vector/transposed vs GL column-major: transpose on upload
static inline void uMat4(GLuint p, const char* n, const Matrix& m) { glUniformMatrix4fv(locOf(p, n), 1, GL_TRUE, &m.m0); }
static inline void u1i(GLuint p, const char* n, int v) { glUniform1i(locOf(p, n), v); }

static void chk(const char* tag) { GLenum e = glGetError(); if (e != GL_NO_ERROR) TraceLog(LOG_ERROR, "GLERR 0x%04x at %s", e, tag); }

static Vector3 dirToView(const Matrix& v, Vector3 d) {
    return Vector3{ v.m0 * d.x + v.m4 * d.y + v.m8 * d.z, v.m1 * d.x + v.m5 * d.y + v.m9 * d.z, v.m2 * d.x + v.m6 * d.y + v.m10 * d.z };
}

static void setupWorldAttribs() {
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 32, (void*)0);
    glVertexAttribPointer(1, 4, GL_BYTE, GL_TRUE, 32, (void*)12);
    glVertexAttribPointer(2, 4, GL_UNSIGNED_BYTE, GL_TRUE, 32, (void*)16);
    glVertexAttribPointer(3, 2, GL_UNSIGNED_BYTE, GL_TRUE, 32, (void*)20);
    glVertexAttribPointer(4, 2, GL_UNSIGNED_SHORT, GL_TRUE, 32, (void*)22);
    glVertexAttribPointer(5, 4, GL_UNSIGNED_BYTE, GL_TRUE, 32, (void*)26);
    for (int i = 0; i < 6; i++) glEnableVertexAttribArray(i);
}

bool Renderer::init(int screenW, int screenH) {
    sw = screenW; sh = screenH;
    glDepthFunc(GL_LEQUAL);
    glDisable(GL_CULL_FACE);
    noiseTex = gfx::makeNoiseTex();
    pSky = gfx::compileShader("sky", SH_FS_TRI_VS_GLSL, SH_SKY_FS_GLSL);
    pUber = gfx::compileShader("uber", SH_UBER_VS_GLSL, SH_UBER_FS_GLSL);
    pDepth = gfx::compileShader("depth", SH_UBER_DEPTH_VS_GLSL, SH_UBER_DEPTH_FS_GLSL);
    pGlass = gfx::compileShader("glass", SH_UBER_VS_GLSL, SH_GLASS_FS_GLSL);
    pHolo = gfx::compileShader("holo", SH_UBER_VS_GLSL, SH_HOLO_FS_GLSL);
    pPart = gfx::compileShader("part", SH_PART_VS_GLSL, SH_PART_FS_GLSL);
    pMb = gfx::compileShader("mb", SH_FS_TRI_VS_GLSL, SH_MB_FS_GLSL);
    pBloomPre = gfx::compileShader("bloompre", SH_FS_TRI_VS_GLSL, SH_BLOOM_PRE_FS_GLSL);
    pBloomDown = gfx::compileShader("bloomdown", SH_FS_TRI_VS_GLSL, SH_BLOOM_DOWN_FS_GLSL);
    pBloomUp = gfx::compileShader("bloomup", SH_FS_TRI_VS_GLSL, SH_BLOOM_UP_FS_GLSL);
    pRays = gfx::compileShader("rays", SH_FS_TRI_VS_GLSL, SH_GODRAY_FS_GLSL);
    pComp = gfx::compileShader("comp", SH_FS_TRI_VS_GLSL, SH_COMPOSITE_FS_GLSL);
    pFxaa = gfx::compileShader("fxaa", SH_FS_TRI_VS_GLSL, SH_FXAA_FS_GLSL);
    pCopy = gfx::compileShader("copy", SH_FS_TRI_VS_GLSL, SH_COPY_FS_GLSL);
    pDbgPos = gfx::compileShader("dbgpos", SH_DBGPOS_VS_GLSL, SH_DBGPOS_FS_GLSL);
    createPartBuffers();
    createVmBuffers();
    effScale = quality.scale;
    resize(sw, sh);
    bool ok = pSky && pUber && pDepth && pGlass && pHolo && pPart && pMb && pBloomPre && pBloomDown && pBloomUp && pRays && pComp && pFxaa;
    if (!ok) TraceLog(LOG_ERROR, "Renderer init: shader compilation failed");
    return ok;
}

void Renderer::shutdown() {
    destroyTargets();
    gfx::delFbo(scene); gfx::delFbo(mbFbo); gfx::delFbo(ldr); gfx::delFbo(rays); gfx::delFbo(shadow);
    if (noiseTex) glDeleteTextures(1, &noiseTex);
    if (partVbo) glDeleteBuffers(1, &partVbo);
    if (partIbo) glDeleteBuffers(1, &partIbo);
    if (partVao) glDeleteVertexArrays(1, &partVao);
}

void Renderer::createPartBuffers() {
    glGenVertexArrays(1, &partVao);
    glBindVertexArray(partVao);
    glGenBuffers(1, &partVbo);
    glBindBuffer(GL_ARRAY_BUFFER, partVbo);
    glBufferData(GL_ARRAY_BUFFER, 0, nullptr, GL_DYNAMIC_DRAW);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 40, (void*)0);
    glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, 40, (void*)12);
    glVertexAttribPointer(2, 3, GL_FLOAT, GL_FALSE, 40, (void*)28);
    glEnableVertexAttribArray(0); glEnableVertexAttribArray(1); glEnableVertexAttribArray(2);
    // static quad index buffer, grown on demand
    glGenBuffers(1, &partIbo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, partIbo);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, 0, nullptr, GL_DYNAMIC_DRAW);
    partIboCap = 0;
    glBindVertexArray(0);
}

void Renderer::createVmBuffers() {
    glGenVertexArrays(1, &vmVao);
    glBindVertexArray(vmVao);
    glGenBuffers(1, &vmVbo);
    glBindBuffer(GL_ARRAY_BUFFER, vmVbo);
    glBufferData(GL_ARRAY_BUFFER, 0, nullptr, GL_DYNAMIC_DRAW);
    setupWorldAttribs();
    glGenBuffers(1, &vmIbo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, vmIbo);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, 0, nullptr, GL_DYNAMIC_DRAW);
    glBindVertexArray(0);
    vmVertCap = 0; vmIdxCap = 0;
}

void Renderer::destroyTargets() {
    gfx::delFbo(scene); gfx::delFbo(mbFbo); gfx::delFbo(ldr); gfx::delFbo(rays); gfx::delFbo(shadow);
    for (int i = 0; i < BLOOM_LV; i++) { gfx::delFbo(bloomA[i]); gfx::delFbo(bloomB[i]); }
    scene = mbFbo = ldr = rays = shadow = gfx::Fbo();
}

void Renderer::buildTargets() {
    destroyTargets();
    scene = gfx::makeFbo(rw, rh, true, true);
    hdrOk = scene.hdr;
    mbFbo = gfx::makeFbo(rw, rh, hdrOk, false);
    ldr = gfx::makeFbo(rw, rh, false, false);
    rays = gfx::makeFbo(pzmax(1, rw / 4), pzmax(1, rh / 4), false, false);
    shadow = gfx::makeDepthFbo(quality.shadowSize, quality.shadowSize);
    bloomLevels = 5;
    for (int i = 0; i < BLOOM_LV; i++) {
        int w = pzmax(1, rw >> (i + 1)), h = pzmax(1, rh >> (i + 1));
        if (w < 8 || h < 8) { bloomLevels = i; break; }
        bloomA[i] = gfx::makeFbo(w, h, hdrOk, false);
        bloomB[i] = gfx::makeFbo(w, h, hdrOk, false);
    }
    if (bloomLevels < 1) bloomLevels = 1;
    TraceLog(LOG_INFO, "Renderer targets: screen %dx%d internal %dx%d (scale %.2f) shadow %d", sw, sh, rw, rh, effScale, quality.shadowSize);
}

void Renderer::resize(int screenW, int screenH) {
    sw = screenW; sh = screenH;
    int nw = std::max(320, (int)(sw * effScale)), nh = std::max(180, (int)(sh * effScale));
    if (nw == rw && nh == rh && scene.fbo) return;
    rw = nw; rh = nh;
    buildTargets();
}

void Renderer::setQuality(const Quality& q) {
    quality = q;
    if (!sw) return;
    int nw = std::max(320, (int)(sw * effScale)), nh = std::max(180, (int)(sh * effScale));
    bool needRebuild = (nw != rw || nh != rh) || shadow.w != quality.shadowSize || !scene.fbo;
    if (needRebuild) {
        rw = nw; rh = nh;
        buildTargets();
    }
}

void Renderer::render(World& w, const Look& look, const ViewInfo& view, const ViewModelDraw* vm, const float* partData, int partVerts, int partCount, Stats& stats) {
    stats = Stats();
    // ---- dynamic resolution
    frameMsEma = lerpf(frameMsEma, clampf(view.dt * 1000.0f, 4.0f, 100.0f), 0.06f);
    static double lastAdj = 0; double now = GetTime();
    if (quality.dynamicRes && now - lastAdj > 0.5) {
        lastAdj = now;
        float ns = effScale;
        if (frameMsEma > 25.0f) ns = pzmax(0.55f, effScale - 0.07f);
        else if (frameMsEma < 16.0f) ns = pzmin(quality.scale, effScale + 0.04f);
        if (fabsf(ns - effScale) > 0.01f) {
            effScale = ns;
            int nw = (int)(sw * effScale), nh = (int)(sh * effScale);
            if (nw != rw || nh != rh) { rw = nw; rh = nh; buildTargets(); }
        }
    }
    stats.scale = effScale;
    stats.frameMs = frameMsEma;

    // ---- matrices
    float aspect = (float)rw / (float)rh;
    Vector3 dir = { sinf(view.yaw) * cosf(view.pitch), sinf(view.pitch), cosf(view.yaw) * cosf(view.pitch) };
    Vector3 fwd = Vector3Normalize(dir);
    Vector3 target = Vector3Add(view.pos, fwd);
    Matrix viewBase = MatrixLookAt(view.pos, target, Vector3{ 0, 1, 0 });
    vMat = MatrixMultiply(MatrixRotateZ(view.roll), viewBase);
    pMat = MatrixPerspective(view.fov * DEG2RAD, aspect, 0.08f, 900.0f);
    vpMat = MatrixMultiply(vMat, pMat);
    invVPMat = MatrixInvert(vpMat);
    if (!hasPrev) prevVP = vpMat, hasPrev = true;
    camPos = view.pos;
    Frustum fr; fr.fromVP(vpMat);

    // ---- light matrix (snap to texel grid)
    Vector3 sunDir = Vector3Normalize(look.sunDir);
    int ssz = quality.shadowSize;
    float halfExt = 30.0f;
    float texelWorld = halfExt * 2.0f / (float)ssz;
    Vector3 fwdXZ = { sinf(view.yaw), 0, cosf(view.yaw) };
    Vector3 sc = Vector3Add(Vector3Add(view.pos, Vector3Scale(fwdXZ, 15.0f)), Vector3{ 0, 1.5f, 0 });
    sc.x = roundf(sc.x / texelWorld) * texelWorld;
    sc.z = roundf(sc.z / texelWorld) * texelWorld;
    sc.y = roundf(sc.y / texelWorld) * texelWorld;
    Vector3 lightEye = Vector3Add(sc, Vector3Scale(sunDir, 70.0f));
    Vector3 upRef = fabsf(sunDir.y) > 0.98f ? Vector3{ 0, 0, 1 } : Vector3{ 0, 1, 0 };
    Matrix lightView = MatrixLookAt(lightEye, sc, upRef);
    Matrix lightProj = MatrixOrtho(-halfExt, halfExt, -halfExt, halfExt, 2.0f, 140.0f);
    lVPMat = MatrixMultiply(lightView, lightProj);
    Frustum lfr; lfr.fromVP(lVPMat);

    // ---- isolated single-range debug (debugView == 20 / 21: range 0 / range 1 of first chunk)
    if (view.debugView >= 20 && view.debugView <= 30) {
        gfx::bindTarget(&scene, 0, 0);
        glClearColor(0.05f, 0.05f, 0.08f, 1); glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
        glDisable(GL_DEPTH_TEST); glDepthMask(GL_FALSE); glDisable(GL_BLEND); gfx::setCull(0);
        glUseProgram(pUber);
        uMat4(pUber, "uVP", vpMat); uMat4(pUber, "uModel", MatrixIdentity());
        u3f(pUber, "uCamPos", view.pos);
        u1f(pUber, "uDebugFlat", 2.0f); u1f(pUber, "uDebugMode", 0.0f);
        u3f(pUber, "uSunDir", sunDir); u3f(pUber, "uSunCol", look.sunCol); u3f(pUber, "uAmbSky", look.ambSky); u3f(pUber, "uAmbGround", look.ambGround);
        u3f(pUber, "uFogColor", look.fogCol); u3f(pUber, "uWindowCol", look.windowCol);
        u1f(pUber, "uTime", view.time); u1f(pUber, "uFogDensity", 0.0f); u1f(pUber, "uFogHeight", 20.0f);
        u1f(pUber, "uEmissiveScale", 1.0f); u1f(pUber, "uShadowOn", 0.0f); u1f(pUber, "uShadowSoft", 0.0f);
        uMat4(pUber, "uLightVP", lVPMat);
        gfx::bindTex(noiseTex, 0); u1i(pUber, "uNoise", 0);
        gfx::bindTexShadow(shadow.depth, 1); u1i(pUber, "uShadow", 1);
        glBindVertexArray(w.vao);
        const Chunk& c0 = w.chunks[0];
        int ri = view.debugView == 20 ? 0 : 1;
        if (view.debugView == 22) {
            glDrawArrays(GL_TRIANGLES, 0, 90);
            TraceLog(LOG_INFO, "ISO drawArrays 90 err=0x%x", glGetError());
        }
        if (view.debugView == 29) {
            GLint lv = glGetUniformLocation(pDbgPos, "uVP"), lm = glGetUniformLocation(pDbgPos, "uMode");
            glUseProgram(pDbgPos);
            glUniform1f(lm, 1.0f);
            glUniformMatrix4fv(lv, 1, GL_FALSE, &vpMat.m0);
            TraceLog(LOG_INFO, "ISO dbgpos29 vp=[%.2f %.2f %.2f %.2f | %.2f %.2f %.2f %.2f | %.2f %.2f %.2f %.2f | %.2f %.2f %.2f %.2f]", vpMat.m0, vpMat.m1, vpMat.m2, vpMat.m3, vpMat.m4, vpMat.m5, vpMat.m6, vpMat.m7, vpMat.m8, vpMat.m9, vpMat.m10, vpMat.m11, vpMat.m12, vpMat.m13, vpMat.m14, vpMat.m15);
            glDrawArrays(GL_TRIANGLES, 0, 90);
        }
        if (view.debugView == 27 || view.debugView == 28) {
            GLint lv = glGetUniformLocation(pDbgPos, "uVP"), lm = glGetUniformLocation(pDbgPos, "uMode");
            GLint lc0 = glGetUniformLocation(pDbgPos, "c0"), lc1 = glGetUniformLocation(pDbgPos, "c1"), lc2 = glGetUniformLocation(pDbgPos, "c2"), lc3 = glGetUniformLocation(pDbgPos, "c3");
            float raw[16] = { 0.06f, 0, 0, 0,  0, 0.03f, 0, 0,  0, 0, 0.01f, 0,  -0.5f, -0.5f, 0.0f, 1 };
            glUseProgram(pDbgPos);
            glUniform1f(lm, view.debugView == 27 ? 1.0f : 2.0f);
            glUniformMatrix4fv(lv, 1, GL_FALSE, raw);
            glUniform4f(lc0, 0.06f, 0, 0, 0); glUniform4f(lc1, 0, 0.03f, 0, 0);
            glUniform4f(lc2, 0, 0, 0.01f, 0); glUniform4f(lc3, -0.4f, -0.4f, 0, 1);
            glDrawArrays(GL_TRIANGLES, 0, 90);
            TraceLog(LOG_INFO, "ISO dbgpos27/28 mode=%d locVP=%d locMode=%d locs=%d,%d,%d,%d err=0x%x", view.debugView, lv, lm, lc0, lc1, lc2, lc3, glGetError());
        }
        if (view.debugView == 26) {
            GLint lv = glGetUniformLocation(pDbgPos, "uVP"), lu = glGetUniformLocation(pDbgPos, "uUseVP"), lv2 = glGetUniformLocation(pDbgPos, "uUseVec");
            float raw[16] = { 0.06f, 0, 0, 0,  0, 0.03f, 0, 0,  0, 0, 1, 0,  0, -0.1f, 0, 1 };
            std::vector<float> hv(raw, raw + 16);
            glUseProgram(pDbgPos);
            glUniform1f(lu, 0.0f);
            glUniform1f(lv2, 1.0f);
            glUniform4f(glGetUniformLocation(pDbgPos, "c0"), 0.06f, 0, 0, 0);
            glUniform4f(glGetUniformLocation(pDbgPos, "c1"), 0, 0.03f, 0, 0);
            glUniform4f(glGetUniformLocation(pDbgPos, "c2"), 0, 0, 1, 0);
            glUniform4f(glGetUniformLocation(pDbgPos, "c3"), 0, -0.1f, 0, 1);
            glDrawArrays(GL_TRIANGLES, 0, 90);
            glUniform1f(lv2, 0.0f); glUniform1f(lu, 1.0f);
            glUniformMatrix4fv(lv, 1, GL_FALSE, hv.data());
            glDrawArrays(GL_TRIANGLES, 0, 45);
            TraceLog(LOG_INFO, "ISO dbgpos26 locVP=%d locUse=%d locVec=%d err=0x%x", lv, lu, lv2, glGetError());
        }
        if (view.debugView == 25) {
            GLint lv = glGetUniformLocation(pDbgPos, "uVP"); GLint lu = glGetUniformLocation(pDbgPos, "uUseVP");
            float raw[16] = { 0.06f, 0, 0, 0,  0, 0.03f, 0, 0,  0, 0, 1, 0,  0, -0.1f, 0, 1 };
            glUseProgram(pDbgPos);
            glUniform1f(lu, 1.0f);
            glUniformMatrix4fv(lv, 1, GL_FALSE, raw);
            glDrawArrays(GL_TRIANGLES, 0, 90);
            TraceLog(LOG_INFO, "ISO dbgpos25 locVP=%d locUse=%d err=0x%x", lv, lu, glGetError());
        }
        if (view.debugView == 23 || view.debugView == 24) {
            glUseProgram(pDbgPos);
            u1f(pDbgPos, "uUseVP", view.debugView == 24 ? 1.0f : 0.0f);
            uMat4(pDbgPos, "uVP", vpMat);
            glDrawArrays(GL_TRIANGLES, 0, 90);
            TraceLog(LOG_INFO, "ISO dbgpos prog=%u mode=%d err=0x%x", pDbgPos, view.debugView, glGetError());
        }
        if (ri < c0.nRanges) {
            const ChunkRange& r0 = c0.ranges[ri];
            TraceLog(LOG_INFO, "ISO draw range %d mat=%d off=%u count=%u | prog=%u locVP=%d locFlat=%d locModel=%d glErrBefore=0x%x", ri, (int)r0.mat, r0.off, r0.count,
                     pUber, locOf(pUber, "uVP"), locOf(pUber, "uDebugFlat"), locOf(pUber, "uModel"), glGetError());
            glDrawElements(GL_TRIANGLES, r0.count, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)r0.off * 4));
            TraceLog(LOG_INFO, "ISO after draw glErr=0x%x", glGetError());
        }
        gfx::bindTarget(nullptr, sw, sh);
        glDisable(GL_DEPTH_TEST); glDisable(GL_BLEND); glDisable(GL_CULL_FACE);
        glUseProgram(pCopy); u1f(pCopy, "uMode", 0.0f); gfx::bindTex(scene.tex, 0); u1i(pCopy, "uTex", 0);
        gfx::drawFullscreen();
        glBindVertexArray(0); glUseProgram(0);
        prevVP = vpMat;
        return;
    }

    // ============================================================ SHADOW PASS
    gfx::bindTarget(&shadow, 0, 0);
    glClearColor(0, 0, 0, 1); glClearDepthf(1.0f); glClear(GL_DEPTH_BUFFER_BIT | GL_COLOR_BUFFER_BIT);
    glEnable(GL_DEPTH_TEST); glDepthMask(GL_TRUE); glDisable(GL_BLEND); glDisable(GL_CULL_FACE);
    glColorMask(GL_FALSE, GL_FALSE, GL_FALSE, GL_FALSE);
    glUseProgram(pDepth);
    uMat4(pDepth, "uVP", lVPMat);
    // note: lightVP includes view*proj; model identity
    uMat4(pDepth, "uModel", MatrixIdentity());
    glBindVertexArray(w.vao);
    for (const Chunk& c : w.chunks) {
        if (!lfr.test(c.bounds)) continue;
        for (int i = 0; i < c.nRanges; i++) {
            const ChunkRange& r = c.ranges[i];
            if ((r.mat >> 6) != 0) continue;
            glDrawElements(GL_TRIANGLES, r.count, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)r.off * 4));
        }
    }
    // movers
    for (auto& m : w.movers) {
        if (!m.idxCount) continue;
        uMat4(pDepth, "uModel", MatrixTranslate(m.pos.x, m.pos.y, m.pos.z));
        glDrawElements(GL_TRIANGLES, m.idxCount, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)(w.dynIdxBase + m.idxOff) * 4));
    }
    glColorMask(GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE);
    chk("shadow");

    // ============================================================ SCENE PASS
    gfx::bindTarget(&scene, 0, 0);
    glClearColor(0, 0, 0, 1); glClearDepthf(1.0f); glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    // ---- sky
    glDisable(GL_DEPTH_TEST); glDepthMask(GL_FALSE); glDisable(GL_BLEND);
    glUseProgram(pSky);
    uMat4(pSky, "uInvVP", invVPMat);
    u3f(pSky, "uCamPos", view.pos);
    u3f(pSky, "uSunDir", sunDir);
    u3f(pSky, "uZenith", look.zenith);
    u3f(pSky, "uHorizon", look.horizon);
    u3f(pSky, "uGround", look.ground);
    u3f(pSky, "uSunCol", look.sunCol);
    u3f(pSky, "uCloudLit", look.cloudLit);
    u3f(pSky, "uCloudShade", look.cloudShade);
    u1f(pSky, "uTime", view.time);
    u1f(pSky, "uCloudH", look.cloudH);
    u1f(pSky, "uCover", look.cloudCover);
    u1f(pSky, "uCloudScale", look.cloudScale);
    u1f(pSky, "uSunScale", look.sunScale);
    gfx::bindTex(noiseTex, 0); u1i(pSky, "uNoise", 0);
    gfx::drawFullscreen();
    chk("sky");

    // ---- opaque world
    glEnable(GL_DEPTH_TEST); glDepthMask(GL_TRUE); glDisable(GL_BLEND); gfx::setCull(1);
    glUseProgram(pUber);
    uMat4(pUber, "uVP", vpMat);
    uMat4(pUber, "uModel", MatrixIdentity());
    u3f(pUber, "uCamPos", view.pos);
    u3f(pUber, "uSunDir", sunDir);
    u3f(pUber, "uSunCol", look.sunCol);
    u3f(pUber, "uAmbSky", look.ambSky);
    u3f(pUber, "uAmbGround", look.ambGround);
    u3f(pUber, "uFogColor", look.fogCol);
    u3f(pUber, "uWindowCol", look.windowCol);
    u1f(pUber, "uTime", view.time);
    u1f(pUber, "uFogDensity", look.fogDensity);
    u1f(pUber, "uFogHeight", look.fogHeight);
    u1f(pUber, "uEmissiveScale", look.emissive);
    u1f(pUber, "uShadowOn", 1.0f);
    u1f(pUber, "uShadowSoft", quality.softShadow ? 1.0f : 0.0f);
    u1f(pUber, "uDebugFlat", (view.debugView == 7 || view.debugView == 8) ? 1.0f : 0.0f);
    u1f(pUber, "uDebugMode", view.debugView == 8 ? 1.0f : 0.0f);
    u1f(pUber, "uDebugMode", view.debugView == 8 ? 1.0f : 0.0f);
    uMat4(pUber, "uLightVP", lVPMat);
    gfx::bindTex(noiseTex, 0); u1i(pUber, "uNoise", 0);
    gfx::bindTexShadow(shadow.tex ? shadow.tex : shadow.depth, 1); u1i(pUber, "uShadow", 1);

    glBindVertexArray(w.vao);
    glBindBuffer(GL_ARRAY_BUFFER, w.vbo);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, w.ebo);
    setupWorldAttribs();
    stats.chunksTotal = (int)w.chunks.size();
    // backdrop first (far)
    for (const Chunk& c : w.bgChunks) {
        if (!fr.test(c.bounds)) { stats.chunksCulledFrustum++; continue; }
        for (int i = 0; i < c.nRanges; i++) {
            const ChunkRange& r = c.ranges[i];
            if ((r.mat >> 6) != 0) continue;
            glDrawElements(GL_TRIANGLES, r.count, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)r.off * 4));
            stats.drawCalls++; stats.tris += r.count / 3;
        }
    }
    // cell chunks
    w.computeVisibility(view.pos);
    for (const Chunk& c : w.chunks) {
        if (!fr.test(c.bounds)) { stats.chunksCulledFrustum++; continue; }
        if (!w.cellVisible(c.gx, c.gz)) { stats.chunksCulledOccl++; continue; }
        stats.chunksDrawn++;
        for (int i = 0; i < c.nRanges; i++) {
            const ChunkRange& r = c.ranges[i];
            if ((r.mat >> 6) != 0) continue;
            glDrawElements(GL_TRIANGLES, r.count, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)r.off * 4));
            stats.drawCalls++; stats.tris += r.count / 3;
        }
    }
    // movers (opaque)
    for (auto& m : w.movers) {
        if (!m.idxCount) continue;
        uMat4(pUber, "uModel", MatrixTranslate(m.pos.x, m.pos.y, m.pos.z));
        glDrawElements(GL_TRIANGLES, m.idxCount, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)(w.dynIdxBase + m.idxOff) * 4));
        stats.drawCalls++; stats.tris += m.idxCount / 3;
    }
    uMat4(pUber, "uModel", MatrixIdentity());
    chk("opaque");

    // ---- glass / water (transparent)
    gfx::setBlend(1); glDepthMask(GL_FALSE); gfx::setCull(0);
    glUseProgram(pGlass);
    uMat4(pGlass, "uVP", vpMat); uMat4(pGlass, "uModel", MatrixIdentity());
    u3f(pGlass, "uCamPos", view.pos); u3f(pGlass, "uSunDir", sunDir); u3f(pGlass, "uSunCol", look.sunCol);
    u3f(pGlass, "uAmbSky", look.ambSky); u3f(pGlass, "uZenith", look.zenith); u3f(pGlass, "uHorizon", look.horizon);
    u3f(pGlass, "uFogColor", look.fogCol);
    u1f(pGlass, "uTime", view.time); u1f(pGlass, "uFogDensity", look.fogDensity);
    gfx::bindTex(noiseTex, 0); u1i(pGlass, "uNoise", 0);
    for (const Chunk& c : w.chunks) {
        if (!fr.test(c.bounds) || !w.cellVisible(c.gx, c.gz)) continue;
        for (int i = 0; i < c.nRanges; i++) {
            const ChunkRange& r = c.ranges[i];
            if ((r.mat >> 6) != 1) continue;
            glDrawElements(GL_TRIANGLES, r.count, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)r.off * 4));
            stats.drawCalls++; stats.tris += r.count / 3;
        }
    }

    chk("glass");
    // ---- holograms (additive)
    if (w.signTex) {
        gfx::setBlend(2); glDepthMask(GL_FALSE); gfx::setCull(0);
        glUseProgram(pHolo);
        uMat4(pHolo, "uVP", vpMat); uMat4(pHolo, "uModel", MatrixIdentity());
        u3f(pHolo, "uCamPos", view.pos); u1f(pHolo, "uTime", view.time);
        gfx::bindTex(w.signTex, 0); u1i(pHolo, "uSignTex", 0);
        for (const Chunk& c : w.chunks) {
            if (!fr.test(c.bounds) || !w.cellVisible(c.gx, c.gz)) continue;
            for (int i = 0; i < c.nRanges; i++) {
                const ChunkRange& r = c.ranges[i];
                if ((r.mat >> 6) != 2) continue;
                glDrawElements(GL_TRIANGLES, r.count, GL_UNSIGNED_INT, (const void*)(uintptr_t)((size_t)r.off * 4));
                stats.drawCalls++; stats.tris += r.count / 3;
            }
        }
    }

    chk("holo");
    // ---- particles (additive)
    if (partCount > 0 && partData && partVerts > 0) {
        gfx::setBlend(2); glDepthMask(GL_FALSE); gfx::setCull(0);
        glBindVertexArray(partVao);
        glBindBuffer(GL_ARRAY_BUFFER, partVbo);
        glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)partVerts * 40, partData, GL_DYNAMIC_DRAW);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, partIbo);
        if (partCount > partIboCap) {
            partIboCap = partCount + 256;
            std::vector<uint32_t> ii((size_t)partIboCap * 6);
            for (int i = 0; i < partIboCap; i++) { uint32_t b = i * 4; ii[i * 6 + 0] = b; ii[i * 6 + 1] = b + 1; ii[i * 6 + 2] = b + 2; ii[i * 6 + 3] = b; ii[i * 6 + 4] = b + 2; ii[i * 6 + 5] = b + 3; }
            glBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)ii.size() * 4, ii.data(), GL_STATIC_DRAW);
        }
        glUseProgram(pPart);
        uMat4(pPart, "uVP", vpMat);
        glDrawElements(GL_TRIANGLES, partCount * 6, GL_UNSIGNED_INT, nullptr);
        stats.drawCalls++; stats.particles = partCount;
    }

    chk("part");
    // ---- viewmodel (own pass, depth cleared)
    if (vm && vm->vertCount > 0 && vm->idxCount > 0) {
        glClear(GL_DEPTH_BUFFER_BIT);
        glEnable(GL_DEPTH_TEST); glDepthMask(GL_TRUE); glDisable(GL_BLEND); gfx::setCull(0);
        glBindVertexArray(vmVao);
        glBindBuffer(GL_ARRAY_BUFFER, vmVbo);
        if ((int)vm->vertCount > vmVertCap) {
            vmVertCap = (int)vm->vertCount + 512;
            glBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)vmVertCap * 32, nullptr, GL_DYNAMIC_DRAW);
        }
        glBufferSubData(GL_ARRAY_BUFFER, 0, (GLsizeiptr)vm->vertCount * 32, vm->verts);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, vmIbo);
        if ((int)vm->idxCount > vmIdxCap) {
            vmIdxCap = (int)vm->idxCount + 1024;
            glBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)vmIdxCap * 4, nullptr, GL_DYNAMIC_DRAW);
        }
        glBufferSubData(GL_ELEMENT_ARRAY_BUFFER, 0, (GLsizeiptr)vm->idxCount * 4, vm->idx);
        glUseProgram(pUber);
        Matrix projVm = MatrixPerspective(62.0f * DEG2RAD, aspect, 0.02f, 10.0f);
        uMat4(pUber, "uVP", projVm);
        uMat4(pUber, "uModel", MatrixIdentity());
        u3f(pUber, "uCamPos", Vector3{ 0, 0.0f, 0.0f });
        u3f(pUber, "uSunDir", dirToView(vMat, sunDir));
        u3f(pUber, "uSunCol", look.sunCol);
        u3f(pUber, "uAmbSky", look.ambSky);
        u3f(pUber, "uAmbGround", look.ambGround);
        u3f(pUber, "uFogColor", look.fogCol);
        u1f(pUber, "uFogDensity", 0.0f);
        u1f(pUber, "uShadowOn", 0.0f);
        u1f(pUber, "uEmissiveScale", look.emissive);
        u1f(pUber, "uTime", view.time);
        uMat4(pUber, "uLightVP", lVPMat);
        glDrawElements(GL_TRIANGLES, vm->idxCount, GL_UNSIGNED_INT, nullptr);
        stats.drawCalls++; stats.tris += vm->idxCount / 3;
    }

    chk("viewmodel");
    // ============================================================ POST
    glDisable(GL_DEPTH_TEST); glDepthMask(GL_FALSE); glDisable(GL_BLEND); glDisable(GL_CULL_FACE);
    const Look& L = look;
    // ---- motion blur
    bool doMB = quality.motionBlur && view.speed01 > -1.0f;
    GLuint compSceneTex = scene.tex;
    if (doMB) {
        gfx::bindTarget(&mbFbo, 0, 0);
        glUseProgram(pMb);
        uMat4(pMb, "uPrevVP", prevVP);
        uMat4(pMb, "uInvVP", invVPMat);
        u2f(pMb, "uRes", (float)rw, (float)rh);
        u1f(pMb, "uStrength", 0.55f);
        u1f(pMb, "uRadial", 0.012f + view.speed01 * 0.022f + view.caBoost * 0.03f);
        u1f(pMb, "uMaxPx", 12.0f + view.speed01 * 22.0f);
        u3f(pMb, "uCamPos", view.pos);
        gfx::bindTex(scene.tex, 0); u1i(pMb, "uColor", 0);
        gfx::bindTex(scene.depth, 1); u1i(pMb, "uDepth", 1);
        gfx::drawFullscreen();
        compSceneTex = mbFbo.tex;
    }

    chk("mb");
    // ---- bloom
    bool doBloom = quality.bloom;
    if (doBloom) {
        // prefilter -> bloomA[0]
        gfx::bindTarget(&bloomA[0], 0, 0);
        glUseProgram(pBloomPre);
        u1f(pBloomPre, "uThreshold", L.bloomThr);
        u1f(pBloomPre, "uKnee", L.bloomKnee);
        u2f(pBloomPre, "uTexel", 1.0f / (float)rw, 1.0f / (float)rh);
        gfx::bindTex(compSceneTex, 0); u1i(pBloomPre, "uTex", 0);
        gfx::drawFullscreen();
        for (int i = 1; i < bloomLevels; i++) {
            gfx::bindTarget(&bloomA[i], 0, 0);
            glUseProgram(pBloomDown);
            u2f(pBloomDown, "uTexel", 1.0f / (float)bloomA[i - 1].w, 1.0f / (float)bloomA[i - 1].h);
            gfx::bindTex(bloomA[i - 1].tex, 0); u1i(pBloomDown, "uTex", 0);
            gfx::drawFullscreen();
        }
        // upsample accumulate
        gfx::Fbo* low = &bloomA[bloomLevels - 1];
        for (int i = bloomLevels - 2; i >= 0; i--) {
            gfx::Fbo& dst = bloomB[i];
            gfx::bindTarget(&dst, 0, 0);
            glUseProgram(pBloomUp);
            u2f(pBloomUp, "uTexel", 1.0f / (float)low->w, 1.0f / (float)low->h);
            gfx::bindTex(low->tex, 0); u1i(pBloomUp, "uLow", 0);
            gfx::bindTex(bloomA[i].tex, 1); u1i(pBloomUp, "uHigh", 1);
            gfx::drawFullscreen();
            low = &bloomB[i];
        }
    }

    chk("bloom");
    // ---- god rays
    bool doRays = quality.godrays && doBloom;
    Vector2 sunUV = { 0.5f, 0.5f };
    float sunVis = 0.0f;
    {
        Vector3 sunPoint = Vector3Add(view.pos, Vector3Scale(sunDir, 400.0f));
        Vector4 cp = { vpMat.m0 * sunPoint.x + vpMat.m4 * sunPoint.y + vpMat.m8 * sunPoint.z + vpMat.m12,
                       vpMat.m1 * sunPoint.x + vpMat.m5 * sunPoint.y + vpMat.m9 * sunPoint.z + vpMat.m13,
                       vpMat.m2 * sunPoint.x + vpMat.m6 * sunPoint.y + vpMat.m10 * sunPoint.z + vpMat.m14,
                       vpMat.m3 * sunPoint.x + vpMat.m7 * sunPoint.y + vpMat.m11 * sunPoint.z + vpMat.m15 };
        if (cp.w > 0.01f) {
            float sx = cp.x / cp.w, sy = cp.y / cp.w;
            sunUV = { sx * 0.5f + 0.5f, sy * 0.5f + 0.5f };
            if (sx > -1.4f && sx < 1.4f && sy > -1.4f && sy < 1.4f) sunVis = 1.0f;
        }
        if (doRays) {
            gfx::bindTarget(&rays, 0, 0);
            glUseProgram(pRays);
            u2f(pRays, "uSunUV", sunUV.x, sunUV.y);
            u1f(pRays, "uAspect", aspect);
            u1f(pRays, "uDensity", 0.85f);
            u1f(pRays, "uDecay", 0.955f);
            u1f(pRays, "uOn", sunVis);
            gfx::bindTex(bloomA[0].tex, 0); u1i(pRays, "uMask", 0);
            gfx::drawFullscreen();
        }
    }

    // ---- debug view override
    if (view.debugView > 0) {
        gfx::bindTarget(nullptr, sw, sh);
        glDisable(GL_DEPTH_TEST); glDisable(GL_BLEND); glDisable(GL_CULL_FACE);
        glUseProgram(pCopy);
        GLuint t = scene.tex; float mode = 0.0f;
        if (view.debugView == 2 && doBloom) t = bloomB[0].tex;
        else if (view.debugView == 3) { t = scene.depth; mode = 1.0f; }
        else if (view.debugView == 4) t = rays.tex;
        else if (view.debugView == 5) t = ldr.tex;
        else if (view.debugView == 6) t = compSceneTex;
        u1f(pCopy, "uMode", mode);
        gfx::bindTex(t, 0); u1i(pCopy, "uTex", 0);
        gfx::drawFullscreen();
        prevVP = vpMat;
        glBindVertexArray(0); glUseProgram(0);
        return;
    }

    chk("rays");
    // ---- composite
    bool toScreenDirect = !quality.fxaa;
    if (toScreenDirect) gfx::bindTarget(nullptr, sw, sh);
    else gfx::bindTarget(&ldr, 0, 0);
    glUseProgram(pComp);
    u2f(pComp, "uRes", (float)rw, (float)rh);
    u1f(pComp, "uTime", view.time);
    u1f(pComp, "uExposure", L.exposure);
    u1f(pComp, "uSat", L.saturation);
    u1f(pComp, "uContrast", L.contrast);
    u1f(pComp, "uVignette", L.vignette);
    u1f(pComp, "uCA", L.ca + view.caBoost * 2.0f);
    u1f(pComp, "uSpeed", view.speed01);
    u1f(pComp, "uFlash", view.flash);
    u1f(pComp, "uFade", view.fade);
    u1f(pComp, "uGrain", L.grain);
    u1f(pComp, "uBloomAmt", doBloom ? L.bloomAmt : 0.0f);
    u1f(pComp, "uRayAmt", (doRays && sunVis > 0.5f) ? L.rayAmt : 0.0f);
    u3f(pComp, "uTint", L.tint);
    u3f(pComp, "uRayTint", L.rayTint);
    u3f(pComp, "uFlashCol", view.flashCol);
    gfx::bindTex(compSceneTex, 0); u1i(pComp, "uScene", 0);
    gfx::bindTex(doBloom ? bloomB[0].tex : 0, 1); u1i(pComp, "uBloom", 1);
    gfx::bindTex(rays.tex ? rays.tex : 0, 2); u1i(pComp, "uRays", 2);
    gfx::drawFullscreen();

    chk("composite");
    if (!toScreenDirect) {
        gfx::bindTarget(nullptr, sw, sh);
        glUseProgram(pFxaa);
        u2f(pFxaa, "uTexel", 1.0f / (float)rw, 1.0f / (float)rh);
        gfx::bindTex(ldr.tex, 0); u1i(pFxaa, "uTex", 0);
        gfx::drawFullscreen();
    }
    chk("fxaa");
    prevVP = vpMat;
    // ---- resync GL state for raylib's 2D batch (its cache must not trust our raw binds)
    glBindVertexArray(0);
    glUseProgram(0);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, 0);
    rlSetTexture(0);
    // raylib caches the active blend mode; nudge its cache so UI draws re-enable alpha blending
    rlSetBlendMode(RL_BLEND_ADDITIVE);
    rlSetBlendMode(RL_BLEND_ALPHA);
    rlEnableColorBlend();       // raylib 2D calls rlSetBlendMode but never enables GL_BLEND itself
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, 0);
    glDisable(GL_DEPTH_TEST); glDisable(GL_CULL_FACE);
    glDepthMask(GL_TRUE); glColorMask(GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE);
    glViewport(0, 0, sw, sh);
    gfx::checkGl("render end");
}
