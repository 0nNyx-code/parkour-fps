// PARKOUR//ZERO v3 — main: app loop, screens, input, save, rendering
#include "raylib.h"
#include "render.h"
#include "gfx.h"
#include "world.h"
#include "player.h"
#include "fx.h"
#include "audio.h"
#include "ui.h"
#include "app.h"
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#endif

AppState gApp;
static Renderer gRen;
static World gWorld;
static Player gPlayer;
static Fx gFx;
static std::vector<Vert> gVm;
static std::vector<uint32_t> gVmIdx;
static std::vector<float> gPartBuf;
static ViewModelDraw gVmDraw;
static float gMenuYaw = 0;
static int gSettingsReturn = SCR_MENU;
static bool gWasTouch = false;
static int gLastLevelInWorld = -2;   // -1 menu, >=0 level id
static int gRankSoundStage = 0;
static float gFinishDelay = -1.0f;
static bool gLevelBuilt = false;
static double gFpsEma = 60.0;
static bool gFirstTouchSeen = false;
static float gStartDelay = 0.0f;
static int gDbgNoUi = 0;
static int gDbgArch = 0;      // ?arch=1 — QA: finish arch near the menu stage

static const float ORB_TOTALS[8] = { 4, 3, 3, 5, 4, 3, 3, 5 };
int levelOrbTotal(int idx) { return idx >= 0 && idx < 8 ? (int)ORB_TOTALS[idx] : 0; }

void fmtTime(float t, char* out, int n) {
    if (t < 0) t = 0;
    int m = (int)(t / 60.0f);
    float s = t - m * 60.0f;
    int si = (int)s;
    int cs = (int)((s - si) * 100.0f);
    snprintf(out, n, "%02d:%02d.%02d", m, si, cs);
}

// ---------------------------------------------------------------- save / load
static void saveProgress() {
    char buf[1024];
    int p = 0;
    p += snprintf(buf + p, sizeof(buf) - p, "v3|%.2f,%.2f,%.2f,%d,%d,%d,%d,%d|%d|",
                  gApp.set.music, gApp.set.sfx, gApp.set.sens, gApp.set.quality, gApp.set.scaleMode,
                  gApp.set.invertY ? 1 : 0, gApp.set.touchMode, gApp.set.showFps ? 1 : 0, gApp.unlockedLevels);
    for (int i = 0; i < 8; i++) p += snprintf(buf + p, sizeof(buf) - p, "%.3f,%d%s", gApp.res[i].best, gApp.res[i].orbs, i < 7 ? ";" : "");
#ifdef PZ_WEB
    EM_ASM({ localStorage.setItem('pz3save', UTF8ToString($0)); }, buf);
#else
    SaveFileData("pz3_save.txt", buf, (unsigned int)strlen(buf));
#endif
}

static void loadProgress() {
    char buf[1024] = { 0 };
#ifdef PZ_WEB
    { const char* s = (const char*)EM_ASM_INT({ var v = localStorage.getItem('pz3save'); if (!v) return 0; var b = allocateUTF8(v); return b; }); (void)s; }
    EM_ASM({ var v = localStorage.getItem('pz3save'); if (v) { stringToUTF8(v, $0, 1200); } }, buf);
#else
    if (FileExists("pz3_save.txt")) {
        int sz = 0; unsigned char* d = LoadFileData("pz3_save.txt", &sz);
        if (d) { int n = pzmin(sz, (int)sizeof(buf) - 1); memcpy(buf, d, n); buf[n] = 0; UnloadFileData(d); }
    }
#endif
    if (strncmp(buf, "v3|", 3) != 0) return;
    char* save = nullptr;
    char* s1 = strtok_r(buf + 3, "|", &save);
    char* s2 = strtok_r(nullptr, "|", &save);
    char* s3 = strtok_r(nullptr, "|", &save);
    char* s4 = strtok_r(nullptr, "\n", &save);
    if (!s1 || !s2 || !s3 || !s4) return;
    int inv = 0, tm = 0, sf = 0;
    sscanf(s1, "%f,%f,%f,%d,%d,%d,%d,%d", &gApp.set.music, &gApp.set.sfx, &gApp.set.sens, &gApp.set.quality,
           &gApp.set.scaleMode, &inv, &tm, &sf);
    gApp.set.invertY = inv != 0; gApp.set.touchMode = tm; gApp.set.showFps = sf != 0;
    gApp.unlockedLevels = atoi(s3);
    char* tok = strtok_r(s4, ";", &save);
    for (int i = 0; i < 8 && tok; i++) {
        float b = -1; int o = 0;
        sscanf(tok, "%f,%d", &b, &o);
        gApp.res[i].best = b; gApp.res[i].orbs = o;
        tok = strtok_r(nullptr, ";", &save);
    }
    gApp.set.music = clampf(gApp.set.music, 0, 1); gApp.set.sfx = clampf(gApp.set.sfx, 0, 1);
    gApp.set.quality = (int)clampf((float)gApp.set.quality, 0, 2);
    gApp.set.scaleMode = (int)clampf((float)gApp.set.scaleMode, 0, 3);
    gApp.set.touchMode = (int)clampf((float)gApp.set.touchMode, 0, 2);
}

// ---------------------------------------------------------------- quality mapping
static Quality qualityFor(const Settings& s) {
    Quality q;
    int tier = s.quality;
    float baseScale = tier == 0 ? 0.62f : (tier == 1 ? 0.8f : 1.0f);
    if (s.scaleMode == 1) q.scale = 0.6f; else if (s.scaleMode == 2) q.scale = 0.75f; else if (s.scaleMode == 3) q.scale = 1.0f; else q.scale = baseScale;
    q.dynamicRes = (s.scaleMode == 0);
    q.shadowSize = tier == 0 ? 512 : 1024;
    q.softShadow = tier >= 1;
    q.bloom = tier >= 1;
    q.motionBlur = tier >= 1;
    q.godrays = tier >= 2;
    q.fxaa = tier >= 1;
    return q;
}

// ---------------------------------------------------------------- world mgmt
static void rebuildMenuWorld() {
    buildMenuWorld(gWorld);
    if (gDbgArch) {
        // ?arch=1 — QA view of the bob-authored finish arch + flanking beacon + Z-EYE
        gWorld.meshFile("assets/models/arch.pzmesh", Vector3{ -6.8f, 0.0f, 1.8f }, 24.0f, 0.78f);
        gWorld.meshFile("assets/models/beacon.pzmesh", Vector3{ -9.8f, 0.0f, -0.4f }, 24.0f, 0.9f);
        gWorld.meshFile("assets/models/drone.pzmesh", Vector3{ -6.8f, 5.6f, 1.8f }, 48.0f, 0.9f);
    }
    gWorld.finalize();
    ui::renderSignAtlas(gWorld);
    gLastLevelInWorld = -1;
}

static void startLevel(int idx) {
    buildLevel(idx, gWorld);
    gWorld.finalize();
    ui::renderSignAtlas(gWorld);
    gLastLevelInWorld = idx;
    player::reset(gPlayer, gWorld.start, gWorld.startYaw);
    gPlayer.checkpointPos = gWorld.start; gPlayer.checkpointYaw = gWorld.startYaw;
    gFx.clear();
    gApp.playTime = 0.0f; gApp.toastT = 0.0f; gRankSoundStage = 0; gFinishDelay = -1.0f; gStartDelay = 0.35f;
}

static void applyScreen(int target, int prev) {
    gApp.screen = target; gApp.t = 0.0f;
    gApp.resSel = 0; gApp.pauseSel = 0;
    switch (target) {
    case SCR_MENU:
        if (gLastLevelInWorld != -1) rebuildMenuWorld();
        audio::music(0); ui::resetTouch(); EnableCursor();
        break;
    case SCR_LEVELS: case SCR_SETTINGS: case SCR_HOWTO:
        EnableCursor();
        break;
    case SCR_LOADING:
        EnableCursor();
        break;
    case SCR_PLAY:
        if (prev == SCR_LOADING || !gLevelBuilt || gLastLevelInWorld != gApp.curLevel) {
            startLevel(gApp.curLevel);
            gLevelBuilt = true;
        }
        audio::music(1); ui::resetTouch(); gApp.pauseSel = 0;
        if (gApp.touchUI) EnableCursor();
        break;
    case SCR_PAUSE:
        EnableCursor(); audio::play(audio::S_UI_SELECT, 0.6f);
        break;
    case SCR_RESULT:
        EnableCursor(); gRankSoundStage = 0;
        break;
    default: break;
    }
}

static void goTo(int screen) {
    if (gApp.fadeDir != 0) return;
    if (gApp.fadeTarget == screen) return;
    gApp.fadeTarget = screen; gApp.fadeDir = +1;
}

static void setToast(const char* msg) {
    snprintf(gApp.toast, sizeof(gApp.toast), "%s", msg);
    gApp.toastT = 1.6f;
}

// ---------------------------------------------------------------- events
static Vector3 col3(uint32_t rgb, float mul = 1.0f) {
    return Vector3{ ((rgb >> 16) & 255) / 255.0f * mul, ((rgb >> 8) & 255) / 255.0f * mul, (rgb & 255) / 255.0f * mul };
}

static void handleEvents() {
    for (int i = 0; i < gPlayer.evN; i++) {
        switch (gPlayer.ev[i]) {
        case PEv::Jump: audio::play(audio::S_JUMP, 0.8f, 0.96f + 0.08f * gFx.rng.f()); gFx.jumpPuff(gPlayer.pos); break;
        case PEv::DoubleJump: audio::play(audio::S_DJUMP, 0.85f); gFx.checkpointBurst(gPlayer.pos, Vector3{ 0.55f, 0.9f, 1.0f }); break;
        case PEv::Land: audio::play(audio::S_LAND, 0.55f, 0.95f + 0.1f * gFx.rng.f()); gFx.landPuff(gPlayer.pos, 0.35f); break;
        case PEv::HardLand: audio::play(audio::S_HARD, 0.8f); gFx.landPuff(gPlayer.pos, 0.95f); break;
        case PEv::SlideStart: audio::play(audio::S_SLIDE, 0.8f); break;
        case PEv::WallRunStart: audio::play(audio::S_WALL, 0.75f, 0.94f + 0.1f * gFx.rng.f()); gFx.wallSparks(gPlayer.pos, gPlayer.wallN, Vector3{ 0.5f, 0.92f, 1.0f }); break;
        case PEv::WallJump: audio::play(audio::S_WALLJUMP, 0.85f); gFx.checkpointBurst(gPlayer.pos, Vector3{ 0.55f, 0.9f, 1.0f }); break;
        case PEv::Mantle: audio::play(audio::S_MANTLE, 0.7f); break;
        case PEv::Pad: audio::play(audio::S_PAD, 0.85f); gFx.boostBurst(gPlayer.pos, Vector3{ 0, 1, 0 }, Vector3{ 1.0f, 0.8f, 0.3f }); break;
        case PEv::Boost: audio::play(audio::S_BOOST, 0.8f); gFx.boostBurst(gPlayer.pos, Vector3{ sinf(gPlayer.yaw), 0.1f, cosf(gPlayer.yaw) }, Vector3{ 0.3f, 0.9f, 1.0f }); setToast("BOOST"); break;
        case PEv::Orb: audio::play(audio::S_ORB, 0.9f); gFx.orbBurst(Vector3{ gPlayer.pos.x, gPlayer.pos.y + 1.0f, gPlayer.pos.z }); setToast("ORB +1"); break;
        case PEv::Checkpoint: audio::play(audio::S_CHECK, 0.85f); gFx.checkpointBurst(gPlayer.pos, Vector3{ 0.5f, 0.92f, 1.0f }); setToast("CHECKPOINT"); break;
        case PEv::Finish: {
            audio::play(audio::S_FINISH, 0.95f);
            gFx.confetti(Vector3{ gWorld.finishPos.x, gWorld.finishPos.y + 1.5f, gWorld.finishPos.z });
            gFinishDelay = 0.85f;
        } break;
        case PEv::Fall: audio::play(audio::S_FALL, 0.8f); gFx.resetFlash(gPlayer.checkpointPos, Vector3{ 1.0f, 0.5f, 0.4f }); break;
        case PEv::Laser: audio::play(audio::S_LASER, 0.85f); gFx.resetFlash(gPlayer.pos, Vector3{ 1.0f, 0.35f, 0.3f }); break;
        case PEv::Respawn: audio::play(audio::S_UI_BACK, 0.7f); break;
        }
    }
    gPlayer.evN = 0;
}

static void finishRun() {
    gApp.lastLevel = gApp.curLevel;
    gApp.lastTime = gApp.playTime;
    gApp.lastPar = gWorld.par > 0 ? gWorld.par : 40.0f;
    gApp.lastRank = player::rankFor(gApp.playTime, gApp.lastPar);
    gApp.lastOrbs = gPlayer.orbs;
    gApp.lastOrbTotal = gWorld.orbCount;
    LevelResult& r = gApp.res[gApp.curLevel];
    gApp.lastNewBest = (r.best < 0.0f || gApp.playTime < r.best);
    if (gApp.lastNewBest) r.best = gApp.playTime;
    if (gPlayer.orbs > r.orbs) r.orbs = gPlayer.orbs;
    gApp.lastBest = r.best;
    if (gApp.unlockedLevels < 8) gApp.unlockedLevels = pzmax(gApp.unlockedLevels, gApp.curLevel + 2);
    saveProgress();
    goTo(SCR_RESULT);
}

// ---------------------------------------------------------------- input
static InputState buildInput(float dt, ui::TouchCtl& tc) {
    InputState in;
    float sens = gApp.set.sens * 0.0022f;
    bool jumpKey = IsKeyPressed(KEY_SPACE);
    bool slideKey = IsKeyDown(KEY_C) || IsKeyDown(KEY_LEFT_CONTROL) || IsKeyDown(KEY_DOWN);
    float mx = (IsKeyDown(KEY_D) || IsKeyDown(KEY_RIGHT) ? 1.0f : 0.0f) - (IsKeyDown(KEY_A) || IsKeyDown(KEY_LEFT) ? 1.0f : 0.0f);
    float mz = (IsKeyDown(KEY_W) || IsKeyDown(KEY_UP) ? 1.0f : 0.0f) - (IsKeyDown(KEY_S) || IsKeyDown(KEY_DOWN) ? 1.0f : 0.0f);
    in.moveX = mx; in.moveZ = mz; in.slideHeld = slideKey;
    if (!gApp.touchUI && IsCursorHidden()) {
        Vector2 md = GetMouseDelta();
        in.lookX = md.x * sens; in.lookY = -md.y * sens * (gApp.set.invertY ? -1.0f : 1.0f);
    }
    if (gApp.touchUI) {
        if (fabsf(tc.moveX) > 0.08f || fabsf(tc.moveZ) > 0.08f) { in.moveX = tc.moveX; in.moveZ = tc.moveZ; }
        in.lookX += tc.lookX; in.lookY += tc.lookY * (gApp.set.invertY ? -1.0f : 1.0f);
        in.jump = tc.jump || jumpKey;
        in.slideHeld = tc.slideHeld || in.slideHeld;
        in.slide = tc.slide;
    } else in.jump = jumpKey;
    (void)dt;
    return in;
}

// ---------------------------------------------------------------- menu camera
static void menuView(ViewInfo& v, float t) {
    // Persona-5-style reactive camera: each menu selection eases the orbit to a new
    // angle so the campus spotlights whatever the player is about to pick.
    static const float SEL_YAW[4] = { 0.0f, 0.62f, -0.62f, 1.18f };
    int sel = gApp.menuSel; if (sel < 0) sel = 0; if (sel > 3) sel = 3;
    gMenuYaw += (SEL_YAW[sel] - gMenuYaw) * 0.055f;
    float orbit = t * 0.065f + 0.9f + gMenuYaw;
    float rad = 10.8f + sinf(t * 0.11f) * 1.2f;
    Vector3 pos = { cosf(orbit) * rad, 2.7f + sinf(t * 0.17f) * 0.35f, 3.0f + sinf(orbit) * rad * 0.72f };
    Vector3 target = { -0.6f + gMenuYaw * 1.6f, 2.3f + sinf(t * 0.13f) * 0.15f, 2.0f };
    Vector3 d = Vector3Normalize(Vector3Subtract(target, pos));
    v.pos = pos;
    v.yaw = atan2f(d.x, d.z);
    v.pitch = asinf(clampf(d.y, -1, 1));
    v.roll = 0.0f; v.fov = 58.0f;
    v.time = t; v.dt = 1.0f / 60.0f;
    v.speed01 = 0.0f; v.flash = 0.0f; v.fade = 0.0f; v.caBoost = 0.0f; v.debugView = 0;
}

// ---------------------------------------------------------------- main
int main() {
    SetTraceLogLevel(LOG_INFO);
    SetConfigFlags(FLAG_WINDOW_RESIZABLE | FLAG_VSYNC_HINT);
    InitWindow(1280, 720, "PARKOUR//ZERO");
    SetExitKey(KEY_NULL);
    SetTargetFPS(0);
    ui::init();
    gfx::init();
    gApp.set = Settings();
    loadProgress();
    gRen.quality = qualityFor(gApp.set);
    if (!gRen.init(GetScreenWidth(), GetScreenHeight())) TraceLog(LOG_ERROR, "renderer init failed");
    audio::init();
    audio::setVolumes(gApp.set.music, gApp.set.sfx);
    // touch detection
#ifdef PZ_ANDROID
    gApp.touchUI = true;
#endif
#ifdef PZ_WEB
    gApp.touchUI = EM_ASM_INT({ return (('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) ? 1 : 0; }) != 0;
#endif
    if (gApp.set.touchMode == 1) gApp.touchUI = true;
    if (gApp.set.touchMode == 2) gApp.touchUI = false;
#ifdef PZ_WEB
    gDbgNoUi = EM_ASM_INT({ return (location.search.indexOf('noui') >= 0) ? 1 : 0; });
    gDbgArch = EM_ASM_INT({ return (location.search.indexOf('arch') >= 0) ? 1 : 0; });
#endif
    gPartBuf.assign(1500 * 4 * 10, 0.0f);
    rebuildMenuWorld();
    ui::renderSignAtlas(gWorld);
    audio::music(0);
    gApp.screen = SCR_MENU;
#ifdef PZ_WEB
    {
        int lv = EM_ASM_INT({ var m = /[?&]play=(-?[0-9]+)/.exec(location.search); return m ? parseInt(m[1]) : -1; });
                if (lv >= 0) { gApp.curLevel = lv; gLevelBuilt = false; applyScreen(SCR_PLAY, SCR_LOADING); gApp.fade = 0.0f; gApp.fadeDir = 0; }
    }
#endif
    float lastSettingsHash = -1.0f;
    int lastW = GetScreenWidth(), lastH = GetScreenHeight();
    ui::resetTouch();

    while (!WindowShouldClose()) {
        float dt = clampf(GetFrameTime(), 0.0005f, 0.05f);
        gApp.time += dt; gApp.t += dt;
        gApp.fps = (float)dampf((float)gFpsEma, 1.0f / pzmax(dt, 0.001f), 0.06f, 1.0f); // smoothed below
        double inst = 1.0 / pzmax(dt, 0.001f);
        gFpsEma = gFpsEma + (inst - gFpsEma) * 0.05;
        gApp.fps = (float)gFpsEma;
        // resize
        if (GetScreenWidth() != lastW || GetScreenHeight() != lastH) {
            lastW = GetScreenWidth(); lastH = GetScreenHeight();
            gRen.resize(lastW, lastH);
        }
        // settings → apply if changed
        {
            float hsh = gApp.set.quality * 10.0f + gApp.set.scaleMode + gApp.set.music * 0.01f + gApp.set.sfx * 0.001f;
            if (hsh != lastSettingsHash) {
                lastSettingsHash = hsh;
                gRen.setQuality(qualityFor(gApp.set));
                audio::setVolumes(gApp.set.music, gApp.set.sfx);
            }
        }
        // fades
        if (gApp.fadeDir != 0) {
            gApp.fade += gApp.fadeDir * dt * gApp.fadeSpeed;
            if (gApp.fade >= 1.0f) {
                gApp.fade = 1.0f;
                int tgt = gApp.fadeTarget; int prev = gApp.screen;
                gApp.fadeDir = -1; gApp.fadeTarget = -1;
                applyScreen(tgt, prev);
            } else if (gApp.fade <= 0.0f) {
                gApp.fade = 0.0f; gApp.fadeDir = 0; gApp.fadeTarget = -1;
            }
        }
        if (gApp.toastT > 0.0f) gApp.toastT = pzmax(0.0f, gApp.toastT - dt);
        if (gApp.screen == SCR_LOADING && gApp.t > 0.62f && gApp.fadeDir == 0) goTo(SCR_PLAY);

        ui::TouchCtl tc;
        bool playing = (gApp.screen == SCR_PLAY);
        if (playing) ui::touchFrame(gApp, tc, true);
        else { ui::resetTouch(); }

        // ---------------- gameplay update
        if (gApp.screen == SCR_PLAY) {
            if (gStartDelay > 0.0f) gStartDelay -= dt;
            if (IsKeyPressed(KEY_ESCAPE) || IsKeyPressed(KEY_P) || tc.pause) {
                if (IsKeyPressed(KEY_ESCAPE) && !gApp.touchUI && IsCursorHidden()) { /* esc also unlocks cursor */ }
                goTo(SCR_PAUSE);
            } else {
                InputState in = buildInput(dt, tc);
                if (IsKeyPressed(KEY_R) || tc.reset) {
                    gPlayer.pos = gPlayer.checkpointPos; gPlayer.vel = { 0, 0, 0 }; gPlayer.yaw = gPlayer.checkpointYaw; gPlayer.pitch = 0;
                    gPlayer.state = PState::Normal; gPlayer.height = player::HEIGHT; gPlayer.onGround = false; gPlayer.dead = false;
                    gPlayer.flash = 0.35f; gPlayer.flashCol = { 1, 1, 1 }; gPlayer.evPush(PEv::Respawn);
                }
                if (!gPlayer.finished && gStartDelay <= 0.0f) gApp.playTime += dt;
                gWorld.timeNow = gApp.playTime + 0.0f;
                // movers run on total world clock (monotonic within a run)
                gWorld.timeNow = gWorld.timeNow; // level time drives movers (resets each run)
                gPlayer.time = gApp.playTime;
                // update movers/lasers use p.time inside player; keep world clock synced:
                static float sMoverClock = 0.0f;
                sMoverClock += dt;
                gWorld.timeNow = sMoverClock;
                gWorld.moveMovers(sMoverClock);
                // NOTE: player laser timing uses gPlayer.time, which we keep = playTime; movers use sMoverClock
                player::update(gPlayer, gWorld, in, dt);
                gPlayer.time = gApp.playTime;
                handleEvents();
                // particles
                gFx.update(dt);
                if (gPlayer.onGround && gPlayer.state == PState::Slide) gFx.slideSpray(gPlayer.pos, gPlayer.vel);
                if (gPlayer.state == PState::WallRun) gFx.wallSparks(Vector3Add(gPlayer.pos, Vector3{ 0, 1.0f, 0 }), gPlayer.wallN, Vector3{ 0.45f, 0.9f, 1.0f });
                if (gPlayer.state == PState::Slide || !gPlayer.onGround) gFx.speedDust(Vector3{ gPlayer.pos.x, gPlayer.pos.y + 0.6f, gPlayer.pos.z }, gPlayer.vel, gPlayer.speed01);
                if (gFinishDelay > 0.0f) { gFinishDelay -= dt; if (gFinishDelay <= 0.0f && gApp.fadeDir == 0) finishRun(); }
                // pointer lock
                if (!gApp.touchUI && !IsCursorHidden() && IsMouseButtonPressed(MOUSE_LEFT_BUTTON)) DisableCursor();
            }
        } else if (gApp.screen == SCR_PAUSE) {
            if (IsKeyPressed(KEY_ESCAPE) && gApp.fadeDir == 0) goTo(SCR_PLAY);
        } else {
            if (gApp.screen == SCR_MENU) audio::music(0);
        }

        // ---------------- build view + render
        BeginDrawing();
        ClearBackground(BLANK);
        ViewInfo view;
        Look look = LookForTheme(0);
        bool worldIsMenu = (gLastLevelInWorld == -1);
        if (gApp.screen == SCR_PLAY || gApp.screen == SCR_PAUSE) {
            player::computeView(gPlayer, view, dt, gApp.time, false);
            view.time = gApp.time;
            view.flash = gPlayer.flash; view.flashCol = gPlayer.flashCol;
            view.fade = 0.0f;
            if (gApp.screen == SCR_PLAY && gFinishDelay >= 0.0f) view.fade = clampf(gPlayer.flash * 0.0f + 0.0f, 0, 1);
            look = LookForTheme(gWorld.theme);
            player::buildViewModel(gPlayer, gVm, gVmIdx, gApp.time, (float)GetScreenWidth() / pzmax(1, GetScreenHeight()));
            gVmDraw.verts = gVm.data(); gVmDraw.vertCount = (uint32_t)gVm.size(); gVmDraw.idx = gVmIdx.data(); gVmDraw.idxCount = (uint32_t)gVmIdx.size();
        } else {
            menuView(view, gApp.time);
            look = LookForTheme(0);
            look.cloudCover = 0.44f; look.exposure = 0.60f; look.saturation = 1.36f; look.bloomAmt = 0.34f; look.rayAmt = 0.55f;
            look.fogDensity = 0.0010f; look.contrast = 1.10f; look.vignette = 0.30f;
            gVmDraw = ViewModelDraw();
            view.fade = 0.0f;
        }
        int partVerts = 0, partCount = 0;
        if (gApp.screen == SCR_PLAY || gApp.screen == SCR_PAUSE) {
            Vector3 fwd = { sinf(view.yaw) * cosf(view.pitch), sinf(view.pitch), cosf(view.yaw) * cosf(view.pitch) };
            Vector3 right = { cosf(view.yaw), 0, -sinf(view.yaw) };
            Vector3 up = Vector3Normalize(Vector3CrossProduct(fwd, right));
            gFx.build(gPartBuf.data(), partVerts, partCount, 1500, right, up);
        }
        Stats st;
        gRen.render(gWorld, look, view, &gVmDraw, partVerts > 0 ? gPartBuf.data() : nullptr, partVerts, partCount, st);
        {
            static int frameNo = 0; frameNo++;
            if (frameNo == 5 || frameNo % 240 == 0) {
                TraceLog(LOG_INFO, "FRAME %d screen=%d draw=%d tris=%d chunks=%d/%d cullF=%d cullO=%d scale=%.2f cam=(%.2f,%.2f,%.2f) yaw=%.2f pitch=%.2f vm=%d/%d pts=%d fps=%.0f state=%d gnd=%d py=%.2f",
                         frameNo, gApp.screen, st.drawCalls, st.tris, st.chunksDrawn, st.chunksTotal, st.chunksCulledFrustum, st.chunksCulledOccl, st.scale,
                         view.pos.x, view.pos.y, view.pos.z, view.yaw, view.pitch, (int)gVm.size(), (int)gVmIdx.size(), partCount, gApp.fps, (int)gPlayer.state, (int)gPlayer.onGround, gPlayer.pos.y);
            }
        }

        // ---------------- UI
        if (!gDbgNoUi)
        switch (gApp.screen) {
        case SCR_MENU: ui::drawMenu(gApp); break;
        case SCR_LEVELS: ui::drawLevels(gApp); break;
        case SCR_SETTINGS: ui::drawSettings(gApp); break;
        case SCR_HOWTO: ui::drawHowTo(gApp); break;
        case SCR_LOADING: ui::drawLoading(gApp); break;
        case SCR_PLAY:
            ui::drawHUD(gApp, gPlayer, gWorld);
            if (gApp.touchUI) { ui::touchFrame(gApp, tc, true); ui::drawTouchCtl(gApp, tc); }
            ui::drawFade(gApp);
            break;
        case SCR_PAUSE:
            ui::drawHUD(gApp, gPlayer, gWorld);
            ui::drawPause(gApp);
            break;
        case SCR_RESULT:
            ui::drawResult(gApp);
            if (gRankSoundStage == 0 && gApp.t > 0.30f) { gRankSoundStage = 1; audio::play(audio::S_RANK, 0.9f); }
            break;
        }
        if (gApp.screen == SCR_MENU) {
            // ensure settings / howto back-navigation returns to menu (handled in ui via fadeTarget)
        }
        // UI redirects: ui screens set fadeTarget; convert to fade out
        if (gApp.fadeTarget >= 0 && gApp.fadeDir == 0) {
            int tgt = gApp.fadeTarget;
            if (gApp.screen == SCR_MENU && (tgt == SCR_LEVELS || tgt == SCR_SETTINGS || tgt == SCR_HOWTO)) {
                // fade to the overlay screen
            }
            gApp.fadeDir = +1;
            (void)tgt;
            // special: settings opened from pause should return to pause
            if (tgt == SCR_SETTINGS) gSettingsReturn = 0;
        }
        EndDrawing();
    }
    audio::shutdown();
    ui::shutdown();
    gRen.shutdown();
    CloseWindow();
    return 0;
}
