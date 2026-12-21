// temporary renderer smoke test — URL params: dbg,x,y,z,yaw,pitch,fov,wire,bloom,mb,fxaa,rays,scale
#include "render.h"
#include "gfx.h"
#include "world.h"
#include <vector>
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#endif

Look LookForTheme(int) { Look l; return l; }

static float qparam(const char* key, float def) {
#ifdef __EMSCRIPTEN__
    return (float)EM_ASM_DOUBLE({ var v = new URLSearchParams(location.search).get(UTF8ToString($0)); return v === null ? $1 : parseFloat(v); }, key, (double)def);
#else
    (void)key; return def;
#endif
}

int main() {
    SetTraceLogLevel(LOG_INFO);
    InitWindow(1280, 720, "PZ smoke");
    SetExitKey(KEY_NULL);
    gfx::init();
    Renderer R;
    R.quality.scale = qparam("scale", 0.75f);
    R.quality.bloom = qparam("bloom", 1) > 0.5f;
    R.quality.motionBlur = qparam("mb", 1) > 0.5f;
    R.quality.godrays = qparam("rays", 1) > 0.5f;
    R.quality.fxaa = qparam("fxaa", 1) > 0.5f;
    R.quality.dynamicRes = qparam("dyn", 0) > 0.5f;
    if (!R.init(GetScreenWidth(), GetScreenHeight())) TraceLog(LOG_ERROR, "renderer init failed");
    World w;
    w.begin("SMOKE", "test", 0, 0, 30.0f);
    w.box(M_CERAMIC, Vector3{ 0, -0.5f, 0 }, Vector3{ 24, 1, 24 }, Hex(0xF2F6FA));
    w.box(M_CONCRETE, Vector3{ 0, 0.6f, 6 }, Vector3{ 3, 1.2f, 3 }, Hex(0xC9D2DA));
    w.box(M_TACTILE, Vector3{ 0, 0.02f, 2 }, Vector3{ 2.2f, 0.04f, 8 }, Hex(0xFFD23F));
    w.ramp(M_CERAMIC, Vector3{ 6, 0, 3 }, Vector3{ 5, 2.2f, 3 }, 0, 0.05f, 2.2f, Hex(0xE8EEF4));
    w.box(M_GRAPHITE, Vector3{ -6, 1.5f, 8 }, Vector3{ 0.4f, 3, 6 }, Hex(0x1D2630));
    w.cyl(M_METAL, Vector3{ 4, 0, 9 }, 0.25f, 4, 1, Hex(0xB9C4CF), 10);
    w.sphere(M_FOLIAGE, Vector3{ -5, 1.0f, 2 }, 0.8f, Hex(0x4E9E46), 8, 5, VF_WIND, 0.9f);
    w.box(M_GLASS, Vector3{ 3, 1.2f, 10 }, Vector3{ 6, 2.4f, 0.08f }, Col{ 200, 230, 250, 110 }, false, 0.0f);
    w.box(M_GLOW, Vector3{ 0, 2.2f, 6 }, Vector3{ 3.04f, 0.08f, 0.08f }, Hex(0x28E0FF), false, 0.0f, VF_PULSE);
    w.box(M_TOWER, Vector3{ -20, 18, 50 }, Vector3{ 14, 40, 14 }, Hex(0x9FB4C8), false, 0.2f);
    w.box(M_HOLOGRAM, Vector3{ 0, 3.4f, 6 }, Vector3{ 4, 1.0f, 0.05f }, Hex(0x28E0FF), false, 0.0f);
    w.finalize();
    TraceLog(LOG_INFO, "world verts=%d chunks=%d solids=%d bg=%d", (int)w.verts.size(), (int)w.chunks.size(), (int)w.solids.size(), (int)w.bgChunks.size());
    ViewInfo v;
    v.pos = Vector3{ qparam("x", 0.0f), qparam("y", 7.0f), qparam("z", -14.0f) };
    v.yaw = qparam("yaw", 0.0f); v.pitch = qparam("pitch", -0.42f); v.fov = qparam("fov", 80.0f);
    int dbg = (int)qparam("dbg", 0.0f);
    float wire = qparam("wire", 1.0f);
    v.debugView = dbg;
    double t0 = GetTime();
    while (!WindowShouldClose()) {
        v.time = (float)(GetTime() - t0);
        v.dt = GetFrameTime();
        if (IsKeyDown(KEY_A)) v.yaw -= 1.2f * v.dt;
        if (IsKeyDown(KEY_D)) v.yaw += 1.2f * v.dt;
        if (IsKeyDown(KEY_W)) v.pitch += 0.8f * v.dt;
        if (IsKeyDown(KEY_S)) v.pitch -= 0.8f * v.dt;
        Stats st;
        R.render(w, LookForTheme(0), v, nullptr, nullptr, 0, 0, st);
        static float nextLog = 0.0f;
        if (v.time > nextLog) { nextLog = v.time + 2.0f; TraceLog(LOG_INFO, "STATS draw=%d tris=%d chunks=%d/%d frustumCull=%d occlCull=%d dbg=%d dt=%.1f", st.drawCalls, st.tris, st.chunksDrawn, st.chunksTotal, st.chunksCulledFrustum, st.chunksCulledOccl, v.debugView, st.frameMs); }
        BeginDrawing();
        if (wire > 0.5f) {
            Matrix m = R.prevVP;
            auto proj = [&](Vector3 p, bool& ok) -> Vector2 {
                float cx = m.m0 * p.x + m.m4 * p.y + m.m8 * p.z + m.m12;
                float cy = m.m1 * p.x + m.m5 * p.y + m.m9 * p.z + m.m13;
                float cw = m.m3 * p.x + m.m7 * p.y + m.m11 * p.z + m.m15;
                ok = cw > 0.05f; if (!ok) return Vector2{ 0, 0 };
                return Vector2{ (cx / cw * 0.5f + 0.5f) * GetScreenWidth(), (1.0f - (cy / cw * 0.5f + 0.5f)) * GetScreenHeight() };
            };
            int ci = 0;
            for (auto& c : w.chunks) {
                Color colr = ((ci++ % 2) == 0) ? Color{ 255, 60, 60, 255 } : Color{ 60, 255, 120, 255 };
                Vector3 cs[8] = { {c.bounds.mn.x,c.bounds.mn.y,c.bounds.mn.z},{c.bounds.mx.x,c.bounds.mn.y,c.bounds.mn.z},{c.bounds.mn.x,c.bounds.mx.y,c.bounds.mn.z},{c.bounds.mx.x,c.bounds.mx.y,c.bounds.mn.z},{c.bounds.mn.x,c.bounds.mn.y,c.bounds.mx.z},{c.bounds.mx.x,c.bounds.mn.y,c.bounds.mx.z},{c.bounds.mn.x,c.bounds.mx.y,c.bounds.mx.z},{c.bounds.mx.x,c.bounds.mx.y,c.bounds.mx.z} };
                static const int E[12][2] = {{0,1},{2,3},{4,5},{6,7},{0,2},{1,3},{4,6},{5,7},{0,4},{1,5},{2,6},{3,7}};
                Vector2 sp[8]; bool ok[8];
                for (int i = 0; i < 8; i++) sp[i] = proj(cs[i], ok[i]);
                for (int e = 0; e < 12; e++) if (ok[E[e][0]] && ok[E[e][1]]) DrawLineEx(sp[E[e][0]], sp[E[e][1]], 1.5f, colr);
            }
        }
        DrawRectangle(10, 10, 420, 26, Color{ 0, 0, 0, 160 });
        DrawText(TextFormat("draw %d tris %d chunks %d/%d cull %d/%d", st.drawCalls, st.tris, st.chunksDrawn, st.chunksTotal, st.chunksCulledFrustum, st.chunksCulledOccl), 16, 16, 10, WHITE);
        EndDrawing();
    }
    CloseWindow();
    return 0;
}
