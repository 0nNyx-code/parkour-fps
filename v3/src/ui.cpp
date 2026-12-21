// PARKOUR//ZERO v3 - UI implementation
#include "ui.h"
#include "audio.h"
#include "rlgl.h"
#ifdef PZ_WEB
#include <emscripten.h>
#endif
#include <cstdio>
#include <cstring>
#include <vector>

// ---------------------------------------------------------------- custom GPU text renderer
// raylib's built-in font path is unreliable on GLES3/WebGL2 (GRAY_ALPHA atlas without swizzle),
// so we build our own RGBA glyph atlas + quad renderer with raw GL.
namespace {
struct UGlyph { float u0 = 0, v0 = 0, u1 = 0, v1 = 0, ox = 0, oy = 0, w = 0, h = 0, adv = 0; };
struct UFont { GLuint tex = 0; int px = 12, atlasW = 0, atlasH = 0; UGlyph g[96]; bool ok = false; };
struct TVertex { float x, y, u, v, r, g, b, a; };
static UFont gUF[5];
static GLuint gTxtProg = 0, gTxtVao = 0, gTxtVbo = 0;
static std::vector<TVertex> gTxtVerts;
static float gTxtW = 1280, gTxtH = 720;
static float gClipX0 = -1e9f, gClipX1 = 1e9f;
static int gTxtVboCap = 0;

static const char* TXT_VS = R"GLSL(#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
layout(location=1) in vec2 aUV;
layout(location=2) in vec4 aCol;
uniform vec2 uRes;
out vec2 vUV; out vec4 vCol;
void main(){
    vUV = aUV; vCol = aCol;
    gl_Position = vec4(aPos.x / uRes.x * 2.0 - 1.0, 1.0 - aPos.y / uRes.y * 2.0, 0.0, 1.0);
}
)GLSL";
static const char* TXT_FS = R"GLSL(#version 300 es
precision highp float;
in vec2 vUV; in vec4 vCol;
out vec4 oCol;
uniform sampler2D uTex;
void main(){
    float a = texture(uTex, vUV).a;
    oCol = vec4(vCol.rgb, vCol.a * a);
}
)GLSL";

static void txtInitGpu() {
    gTxtProg = gfx::compileShader("uitext", TXT_VS, TXT_FS);
    glGenVertexArrays(1, &gTxtVao);
    glBindVertexArray(gTxtVao);
    glGenBuffers(1, &gTxtVbo);
    glBindBuffer(GL_ARRAY_BUFFER, gTxtVbo);
    glBufferData(GL_ARRAY_BUFFER, 0, nullptr, GL_DYNAMIC_DRAW);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 32, (void*)0);
    glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 32, (void*)8);
    glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, 32, (void*)16);
    glEnableVertexAttribArray(0); glEnableVertexAttribArray(1); glEnableVertexAttribArray(2);
    glBindVertexArray(0);
    gTxtVboCap = 0;
}

static void txtFlush() {
    if (gTxtVerts.empty() || !gTxtProg) { gTxtVerts.clear(); return; }
    rlDrawRenderBatchActive();                 // flush raylib's pending 2D batch first (ordering!)
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glDisable(GL_DEPTH_TEST); glDisable(GL_CULL_FACE);
    glUseProgram(gTxtProg);
    glUniform2f(glGetUniformLocation(gTxtProg, "uRes"), gTxtW, gTxtH);
    glActiveTexture(GL_TEXTURE0);
    glBindVertexArray(gTxtVao);
    glBindBuffer(GL_ARRAY_BUFFER, gTxtVbo);
    int bytes = (int)gTxtVerts.size() * 32;
    if (bytes > gTxtVboCap) { gTxtVboCap = bytes + 4096; glBufferData(GL_ARRAY_BUFFER, gTxtVboCap, nullptr, GL_DYNAMIC_DRAW); }
    glBufferSubData(GL_ARRAY_BUFFER, 0, bytes, gTxtVerts.data());
    // one draw per texture run (usually all same font)
    size_t i = 0;
    while (i < gTxtVerts.size()) {
        // find run by scanning tex of glyphs? vertices don't carry texture; we issue per-font by construction (caller flushes per run)
        break;
    }
    glDrawArrays(GL_TRIANGLES, 0, (GLsizei)gTxtVerts.size());
    glBindVertexArray(0);
    glUseProgram(0);
    glBindTexture(GL_TEXTURE_2D, 0);
    rlSetTexture(0);
    gTxtVerts.clear();
}

static void txtFlushTex(GLuint tex) {
    if (gTxtVerts.empty() || !gTxtProg) { gTxtVerts.clear(); return; }
    rlDrawRenderBatchActive();
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glDisable(GL_DEPTH_TEST); glDisable(GL_CULL_FACE);
    glUseProgram(gTxtProg);
    glUniform2f(glGetUniformLocation(gTxtProg, "uRes"), gTxtW, gTxtH);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, tex);
    glBindVertexArray(gTxtVao);
    glBindBuffer(GL_ARRAY_BUFFER, gTxtVbo);
    int bytes = (int)gTxtVerts.size() * 32;
    if (bytes > gTxtVboCap) { gTxtVboCap = bytes + 4096; glBufferData(GL_ARRAY_BUFFER, gTxtVboCap, nullptr, GL_DYNAMIC_DRAW); }
    glBufferSubData(GL_ARRAY_BUFFER, 0, bytes, gTxtVerts.data());
    glDrawArrays(GL_TRIANGLES, 0, (GLsizei)gTxtVerts.size());
    glBindVertexArray(0);
    glUseProgram(0);
    glBindTexture(GL_TEXTURE_2D, 0);
    rlSetTexture(0);
    gTxtVerts.clear();
}

static void txtBuild(UFont& F, const char* str, float x, float y, float sizePx, Color c, float spacingPx) {
    if (!F.ok || !str) return;
    float sc = sizePx / (float)F.px;
    float pen = x;
    float a = c.a / 255.0f;
    for (const char* p = str; *p; p++) {
        int idx = (unsigned char)*p - 32;
        if (idx < 0 || idx > 94) { pen += sizePx * 0.4f; continue; }
        const UGlyph& g = F.g[idx];
        if (g.w > 0.0f && g.h > 0.0f) {
            float x0 = pen + g.ox * sc, y0 = y + g.oy * sc;
            float x1 = x0 + g.w * sc, y1 = y0 + g.h * sc;
            float u0 = g.u0, u1 = g.u1;
            // horizontal clip (ticker / marquee)
            if (x1 > gClipX0 && x0 < gClipX1) {
                if (x0 < gClipX0) { float tt = (gClipX0 - x0) / (x1 - x0); u0 = g.u0 + (g.u1 - g.u0) * tt; x0 = gClipX0; }
                if (x1 > gClipX1) { float tt = (gClipX1 - x0) / (x1 - x0); u1 = u0 + (u1 - u0) * tt; x1 = gClipX1; }
                TVertex v0{ x0, y0, u0, g.v0, c.r / 255.0f, c.g / 255.0f, c.b / 255.0f, a };
                TVertex v1{ x1, y0, u1, g.v0, c.r / 255.0f, c.g / 255.0f, c.b / 255.0f, a };
                TVertex v2{ x1, y1, u1, g.v1, c.r / 255.0f, c.g / 255.0f, c.b / 255.0f, a };
                TVertex v3{ x0, y1, u0, g.v1, c.r / 255.0f, c.g / 255.0f, c.b / 255.0f, a };
                gTxtVerts.push_back(v0); gTxtVerts.push_back(v1); gTxtVerts.push_back(v2);
                gTxtVerts.push_back(v0); gTxtVerts.push_back(v2); gTxtVerts.push_back(v3);
            }
        }
        pen += g.adv * sc + spacingPx;
    }
}
static float txtWidth(UFont& F, const char* str, float sizePx, float spacingPx) {
    if (!F.ok || !str || !*str) return 0.0f;
    float sc = sizePx / (float)F.px;
    float pen = 0.0f; int n = 0;
    for (const char* p = str; *p; p++) {
        int idx = (unsigned char)*p - 32;
        if (idx < 0 || idx > 94) { pen += sizePx * 0.4f; n++; continue; }
        pen += F.g[idx].adv * sc + spacingPx; n++;
    }
    return pen - spacingPx; // trailing spacing removed
}
} // namespace

namespace ui {

static float gS = 1.0f, gVW = 1280.0f, gVH = 720.0f;

static const Color C_WHITE = { 244, 248, 252, 255 };
static const Color C_DIM   = { 186, 212, 232, 170 };
static const Color C_DIM2  = { 186, 212, 232, 95 };
static const Color C_CYAN  = { 42, 216, 245, 255 };
static const Color C_CORAL = { 255, 90, 78, 255 };
static const Color C_YEL   = { 255, 201, 60, 255 };
static const Color C_LIME  = { 184, 240, 74, 255 };
static const Color C_INK   = { 9, 16, 26, 255 };
static const Color C_PINK  = { 255, 95, 168, 255 };
static const Color C_GREEN = { 120, 230, 140, 255 };

static const uint32_t THEME_ACC[8] = { 0x2AD8F5, 0x2AD8F5, 0xFFC93C, 0xB8F04A, 0x2AD8F5, 0xFF8A3D, 0xA78BFA, 0xFF5FA8 };
static const char* LVL_NAMES[8] = { "ORIENTASI", "VERTIGO", "SKYBRIDGE", "SOLAR DECK", "GLASSHOUSE", "OVERPASS", "HELIX", "ZERO" };
static const char* LVL_SUBS[8] = { "ATRIUM // TUTORIAL", "TOWER A // TINGGI 42M", "JEMBATAN // 138M", "TAMAN ATAP // KOLAM", "ATRIUM BOTANI // 3 LANTAI", "TRANSIT // KARGO", "SPIRE // SPIRAL", "FINAL // SEMUA MEKANIK" };
static const float LVL_PAR[8] = { 34.0f, 58.0f, 52.0f, 48.0f, 56.0f, 56.0f, 54.0f, 74.0f };

Color colA(Color c, float a) { c.a = (unsigned char)(clampf(a, 0, 1) * c.a); return c; }
static void clipOn(float x0, float x1) { gClipX0 = x0 * gS; gClipX1 = x1 * gS; }
static void clipOff() { gClipX0 = -1e9f; gClipX1 = 1e9f; }
static Color hexc(uint32_t h, float a = 1.0f) { return Color{ (unsigned char)((h >> 16) & 255), (unsigned char)((h >> 8) & 255), (unsigned char)(h & 255), (unsigned char)(a * 255) }; }

// GosGilA company mark (assets/logo.png) — lazy loaded, used by splash + top bar
static Texture2D gLogo; static bool gLogoLoaded = false;
static Texture2D& logoTex() {
    if (!gLogoLoaded) {
        gLogo = LoadTexture("assets/logo.png");
        if (gLogo.id) SetTextureFilter(gLogo, TEXTURE_FILTER_BILINEAR);
        gLogoLoaded = true;
    }
    return gLogo;
}

static Rectangle VR(float x, float y, float w, float h) { return Rectangle{ x * gS, y * gS, w * gS, h * gS }; }

void init() {
    struct FDef { int id; const char* path; int size; };
    FDef defs[5] = {
        { F_DISP, "assets/fonts/BebasNeue.ttf", 168 },
        { F_UI, "assets/fonts/SpaceGrotesk-Medium.ttf", 44 },
        { F_BOLD, "assets/fonts/SpaceGrotesk-Bold.ttf", 44 },
        { F_MONO, "assets/fonts/ChakraPetch-SemiBold.ttf", 48 },
        { F_SMALL, "assets/fonts/SpaceGrotesk-Medium.ttf", 28 },
    };
    txtInitGpu();
    for (auto& d : defs) {
        UFont& F = gUF[d.id];
        F.ok = false; F.tex = 0; F.px = d.size;
        int sz = 0;
        unsigned char* bytes = LoadFileData(d.path, &sz);
        if (!bytes) { TraceLog(LOG_WARNING, "ui font missing: %s", d.path); continue; }
        int gc = 0;
        GlyphInfo* gi = LoadFontData(bytes, sz, d.size, nullptr, 95, 0, &gc);
        if (!gi || gc <= 0) { UnloadFileData(bytes); TraceLog(LOG_WARNING, "ui font parse failed: %s", d.path); continue; }
        Rectangle* recs = nullptr;
        Image atlas = GenImageFontAtlas(gi, &recs, gc, d.size, 4, 0);
        // convert (255, coverage) GRAY_ALPHA atlas to RGBA (white + alpha) for a plain texture2D sample
        Image rgba = GenImageColor(atlas.width, atlas.height, BLANK);
        for (int y = 0; y < atlas.height; y++) for (int x = 0; x < atlas.width; x++) {
            unsigned char cov = ((unsigned char*)atlas.data)[(y * atlas.width + x) * 2 + 1];
            ImageDrawPixel(&rgba, x, y, Color{ 255, 255, 255, cov });
        }
        Texture2D tex = LoadTextureFromImage(rgba);
        SetTextureFilter(tex, TEXTURE_FILTER_BILINEAR);
        F.tex = tex.id; F.atlasW = atlas.width; F.atlasH = atlas.height; F.ok = true;
        for (int i = 0; i < gc && i < 96; i++) {
            UGlyph& g = F.g[i];
            g.u0 = recs[i].x / (float)atlas.width; g.v0 = recs[i].y / (float)atlas.height;
            g.u1 = (recs[i].x + recs[i].width) / (float)atlas.width; g.v1 = (recs[i].y + recs[i].height) / (float)atlas.height;
            g.ox = (float)gi[i].offsetX; g.oy = (float)gi[i].offsetY;
            g.w = recs[i].width; g.h = recs[i].height; g.adv = (float)gi[i].advanceX;
        }
        UnloadImage(rgba); UnloadImage(atlas); UnloadFontData(gi, gc); UnloadFileData(bytes);
        TraceLog(LOG_INFO, "ui font ok: %s (%dpx, atlas %dx%d, %d glyphs)", d.path, d.size, F.atlasW, F.atlasH, gc);
    }
}

void shutdown() {
    for (int i = 0; i < 5; i++) if (gUF[i].tex) glDeleteTextures(1, &gUF[i].tex), gUF[i].tex = 0;
    if (gTxtVbo) glDeleteBuffers(1, &gTxtVbo);
    if (gTxtVao) glDeleteVertexArrays(1, &gTxtVao);
}

float S() { gS = GetScreenHeight() / 720.0f; if (gS < 0.2f) gS = 0.2f; gVH = 720.0f; gVW = GetScreenWidth() / gS; return gS; }
float VW() { S(); return gVW; }
float VH() { S(); return gVH; }

float textW(const char* s, float size, int fontId, float spacing) {
    if (!s || !*s) return 0;
    return txtWidth(gUF[fontId], s, size * gS, spacing * gS) / gS;
}

void text(const char* s, float x, float y, float size, Color c, int align, int fontId, float spacing) {
    if (!s || !*s || c.a == 0) return;
    UFont& F = gUF[fontId];
    if (!F.ok) return;
    gTxtW = (float)GetScreenWidth(); gTxtH = (float)GetScreenHeight();
    float wpx = txtWidth(F, s, size * gS, spacing * gS);
    float px = x * gS;
    if (align == 1) px -= wpx * 0.5f; else if (align == 2) px -= wpx;
    txtBuild(F, s, px, y * gS, size * gS, c, spacing * gS);
    txtFlushTex(F.tex);
}

// ---- kinetic typography (insp. cinetic-studio: stagger, fast focus shift, typewriter)
// mode 0 = drop-in (stagger), 1 = typewriter, 2 = wave, 3 = slide-in from right, 4 = pop
void textKin(const char* s, float x, float y, float size, Color c, int align, int fontId, float spacing,
             int mode, float t, float stagger, float dur, float amp) {
    if (!s || !*s || c.a == 0) return;
    UFont& F = gUF[fontId];
    if (!F.ok) return;
    gTxtW = (float)GetScreenWidth(); gTxtH = (float)GetScreenHeight();
    float wpx = txtWidth(F, s, size * gS, spacing * gS);
    float px = x * gS;
    if (align == 1) px -= wpx * 0.5f; else if (align == 2) px -= wpx;
    float py = y * gS, sz = size * gS, sp = spacing * gS, sc = sz / (float)F.px;
    float pen = px;
    int n = (int)strlen(s);
    for (int i = 0; i < n; i++) {
        int idx = (unsigned char)s[i] - 32;
        float adv = (idx >= 0 && idx <= 94) ? F.g[idx].adv * sc + sp : sz * 0.4f;
        float a = 1.0f, dx = 0.0f, dy = 0.0f, scl = 1.0f;
        float lt = t - i * stagger;
        if (mode == 0) {
            float k = clampf(lt / pzmax(dur, 0.001f), 0.0f, 1.0f);
            float e = 1.0f - powf(1.0f - k, 3.0f);
            dy = -(1.0f - e) * amp * sz;
            a = clampf(k * 2.4f, 0.0f, 1.0f);
        } else if (mode == 1) {
            a = lt > 0.0f ? 1.0f : 0.0f;
            if (lt > 0.0f && lt < 0.07f) dx = amp * sz * (1.0f - lt / 0.07f);
        } else if (mode == 2) {
            dy = sinf(t * 2.6f + i * 0.5f) * amp * sz * 0.055f;
        } else if (mode == 3) {
            float k = clampf(lt / pzmax(dur, 0.001f), 0.0f, 1.0f);
            float e = 1.0f - powf(1.0f - k, 3.0f);
            dx = (1.0f - e) * amp * sz;
            a = clampf(k * 2.0f, 0.0f, 1.0f);
        } else {
            float k = clampf(lt / pzmax(dur, 0.001f), 0.0f, 1.0f);
            float e = 1.0f - powf(1.0f - k, 3.0f);
            scl = 0.55f + 0.45f * e + sinf(k * 3.14159f) * 0.10f * (1.0f - k);
            a = clampf(k * 1.6f, 0.0f, 1.0f);
        }
        if (a > 0.004f && idx >= 0 && idx <= 94) {
            const UGlyph& g = F.g[idx];
            if (g.w > 1.0f && g.h > 1.0f) {
                float gx = pen + g.ox * sc + g.w * sc * 0.5f + dx;
                float gy = py + g.oy * sc + g.h * sc * 0.5f + dy;
                float hw = g.w * sc * 0.5f * scl, hh = g.h * sc * 0.5f * scl;
                float x0 = gx - hw, y0 = gy - hh, x1 = gx + hw, y1 = gy + hh;
                float fa = (c.a / 255.0f) * a;
                float fr = c.r / 255.0f, fg = c.g / 255.0f, fb = c.b / 255.0f;
                TVertex v0{ x0, y0, g.u0, g.v0, fr, fg, fb, fa };
                TVertex v1{ x1, y0, g.u1, g.v0, fr, fg, fb, fa };
                TVertex v2{ x1, y1, g.u1, g.v1, fr, fg, fb, fa };
                TVertex v3{ x0, y1, g.u0, g.v1, fr, fg, fb, fa };
                gTxtVerts.push_back(v0); gTxtVerts.push_back(v1); gTxtVerts.push_back(v2);
                gTxtVerts.push_back(v0); gTxtVerts.push_back(v2); gTxtVerts.push_back(v3);
            }
        }
        pen += adv;
    }
    txtFlushTex(F.tex);
}

static void rect(float x, float y, float w, float h, Color c) { DrawRectangleRec(VR(x, y, w, h), c); }
static void line(float x0, float y0, float x1, float y1, float th, Color c) { DrawLineEx(Vector2{ x0 * gS, y0 * gS }, Vector2{ x1 * gS, y1 * gS }, th * gS, c); }
static void rrect(float x, float y, float w, float h, float r, Color c) { DrawRectangleRounded(VR(x, y, w, h), r / pzmin(w, h), 8, c); }
static void rrectL(float x, float y, float w, float h, float r, float th, Color c) { DrawRectangleRoundedLinesEx(VR(x, y, w, h), r / pzmin(w, h), 8, th * gS, c); }
static void panel(float x, float y, float w, float h, float r, Color bg, Color ln) {
    rrect(x, y, w, h, r, bg);
    rrectL(x, y, w, h, r, 1.2f, ln);
}
// parallelogram with slanted right edge
static void slashRect(float x, float y, float w, float h, float cut, Color c) {
    rect(x, y, w - cut, h, c);
    DrawTriangle(Vector2{ (x + w - cut) * gS, y * gS }, Vector2{ (x + w - cut) * gS, (y + h) * gS }, Vector2{ (x + w) * gS, (y + h) * gS }, c);
}
static void bar(float x, float y, float w, float h, float f, Color c) {
    rect(x, y, w, h, colA(C_WHITE, 0.10f));
    rect(x, y, w * clampf(f, 0, 1), h, c);
}
static void diamond(float cx, float cy, float r, Color c, bool filled) {
    Vector2 a = { cx * gS, (cy - r) * gS }, b = { (cx + r) * gS, cy * gS }, d = { cx * gS, (cy + r) * gS }, e = { (cx - r) * gS, cy * gS };
    if (filled) { DrawTriangle(a, e, b, c); DrawTriangle(a, b, d, c); }
    else { DrawLineEx(a, b, 1.4f * gS, c); DrawLineEx(b, d, 1.4f * gS, c); DrawLineEx(d, e, 1.4f * gS, c); DrawLineEx(e, a, 1.4f * gS, c); }
}
static void ring(float cx, float cy, float r, float th, Color c) { DrawRingLinesEx(Vector2{ cx * gS, cy * gS }, pzmax(0.1f, r - 0.6f) * gS, (r + 0.6f) * gS, 0, 360, 40, th * gS, c); }
static void circleF(float cx, float cy, float r, Color c) { DrawCircleV(Vector2{ cx * gS, cy * gS }, r * gS, c); }
static void circleL(float cx, float cy, float r, float th, Color c) { DrawRingLinesEx(Vector2{ cx * gS, cy * gS }, pzmax(0.1f, r - 0.2f) * gS, (r + 0.2f) * gS, 0, 360, 48, th * gS, c); }

static bool hoverV(float x, float y, float w, float h) {
    Vector2 m = GetMousePosition(); m.x /= gS; m.y /= gS;
    return m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
}
static bool clickV(float x, float y, float w, float h) { return hoverV(x, y, w, h) && IsMouseButtonPressed(MOUSE_LEFT_BUTTON); }

bool upPressed() { return IsKeyPressed(KEY_UP) || IsKeyPressed(KEY_W); }
bool downPressed() { return IsKeyPressed(KEY_DOWN) || IsKeyPressed(KEY_S); }
bool leftPressed() { return IsKeyPressed(KEY_LEFT) || IsKeyPressed(KEY_A); }
bool rightPressed() { return IsKeyPressed(KEY_RIGHT) || IsKeyPressed(KEY_D); }
bool confirmPressed() { return IsKeyPressed(KEY_ENTER) || IsKeyPressed(KEY_KP_ENTER) || IsKeyPressed(KEY_SPACE); }
bool backPressed() { return IsKeyPressed(KEY_ESCAPE) || IsKeyPressed(KEY_BACKSPACE); }

static void corner(float x, float y, float sx, float sy, float len, Color c) {
    line(x, y, x + sx * len, y, 1.6f, c);
    line(x, y, x, y + sy * len, 1.6f, c);
}

void drawScanlines() {
    float H = VH();
    for (float y = 0; y < H; y += 4.0f) rect(0, y, VW(), 1.0f, Color{ 6, 12, 20, 16 });
}

void drawFps(AppState& A) {
    if (!A.showFps && A.screen != SCR_MENU) return;
    char b[48]; snprintf(b, 48, "%d FPS", (int)(A.fps + 0.5f));
    text(b, VW() - 148, VH() - 34, 10, C_DIM2, 2, F_SMALL);
}

void drawFade(AppState& A) {
    if (A.fade > 0.005f) rect(0, 0, VW(), VH(), Color{ 4, 8, 14, (unsigned char)(clampf(A.fade, 0, 1) * 255) });
}

// ---------------------------------------------------------------- sign atlas
void renderSignAtlas(World& w) {
    if (w.signTex) { glDeleteTextures(1, &w.signTex); w.signTex = 0; }
    if (w.signs.empty()) return;
    const int W = 1024, H = 2048;
    RenderTexture2D rt = LoadRenderTexture(W, H);
    if (rt.id == 0) return;
    BeginTextureMode(rt);
    ClearBackground(Color{ 0, 0, 0, 255 });
    float prevS = gS;
    gS = 1.0f; gTxtW = (float)W; gTxtH = (float)H;
    int slots = pzmin((int)w.signs.size(), 8);
    for (int i = 0; i < slots; i++) {
        SignEnt& s = w.signs[i];
        float y0 = (float)i * 256.0f;
        // hologram panel graphics: bright white text (tinted later by vertex colour in holo.fs)
        DrawRectangleRec(Rectangle{ 6, y0 + 20, 10, 216 }, Color{ 255, 255, 255, 235 });
        float tw = textW(s.text.c_str(), 150.0f, F_DISP, 2.0f);
        text(s.text.c_str(), 46, y0 + 8, 150.0f, WHITE, 0, F_DISP, 2.0f);
        DrawRectangleRec(Rectangle{ 50, y0 + 148, pzmax(90.0f, tw * 0.55f), 6 }, WHITE);
        text(s.sub.c_str(), 52, y0 + 176, 40.0f, Color{ 255, 255, 255, 225 }, 0, F_SMALL, 2.0f);
        for (int k = 0; k < 3; k++) {
            float ax = 800.0f + k * 62.0f, ay = y0 + 128.0f;
            DrawTriangle(Vector2{ ax, ay - 46 }, Vector2{ ax, ay + 46 }, Vector2{ ax + 46, ay }, Color{ 255, 255, 255, (unsigned char)(230 - k * 55) });
        }
        DrawRectangleRec(Rectangle{ 0, y0, 1024, 3 }, Color{ 255, 255, 255, 110 });
        DrawRectangleRec(Rectangle{ 0, y0 + 253, 1024, 3 }, Color{ 255, 255, 255, 110 });
    }
    EndTextureMode();
    gS = prevS;
    gTxtW = (float)GetScreenWidth(); gTxtH = (float)GetScreenHeight();
    w.signTex = rt.texture.id;
    w.signTexH = H;
}

// ---------------------------------------------------------------- shared chrome
static void topBar(AppState& A, const char* crumb) {
    float W = VW();
    {
        Texture2D& lg = logoTex();
        if (lg.id) DrawTexturePro(lg, Rectangle{ 0, 0, (float)lg.width, (float)lg.height }, Rectangle{ 44 * gS, 17 * gS, 25 * gS, 26 * gS }, Vector2{ 0, 0 }, 0.0f, Color{ 255, 255, 255, 225 });
        text("GOSGILA // CAMPUS OS", 77, 26, 11, C_DIM, 0, F_SMALL, 0.8f);
    }
    // right pill
    float px = W - 44 - 172;
    rrect(px, 20, 172, 26, 13, colA(C_WHITE, 0.07f));
    rrectL(px, 20, 172, 26, 13, 1.0f, colA(C_WHITE, 0.14f));
    circleF(px + 15, 33, 3.2f, C_GREEN);
    text("SIMULASI AKTIF", px + 26, 26, 10, C_WHITE, 0, F_SMALL, 0.6f);
    if (crumb) text(crumb, 44, 44, 10, C_DIM2, 0, F_SMALL, 0.9f);
    corner(20, 16, 1, 1, 16, colA(C_WHITE, 0.25f));
    corner(W - 20, 16, -1, 1, 16, colA(C_WHITE, 0.25f));
}

static void bottomBar(AppState& A) {
    float W = VW(), H = VH();
    rect(44, H - 50, W - 88, 1, colA(C_WHITE, 0.14f));
    text("RUNNER // 0007", 44, H - 30, 10, C_DIM, 0, F_SMALL, 0.8f);
    bar(150, H - 23, 86, 4, 0.64f, C_CYAN);
    text("LV.12", 244, H - 30, 10, C_DIM, 0, F_SMALL, 0.8f);
    // ticker (clipped between x0..x1)
    const char* msg = "  GOSGILA TRIALS SEASON 03  //  SOLAR CAMPUS  //  SEMUA TRIAL DIBUKA  //  REKOR TERSIMPAN LOKAL  //  LARI. LOMPAT. TEMPEL. ULANGI.";
    float tw = textW(msg, 11, F_SMALL, 0.9f);
    float off = fmodf(A.time * 46.0f, tw);
    float cx0 = W * 0.5f - 230, cx1 = W * 0.5f + 230;
    rect(cx0 - 18, H - 35, 1, 20, colA(C_WHITE, 0.18f));
    rect(cx1 + 18, H - 35, 1, 20, colA(C_WHITE, 0.18f));
    clipOn(cx0, cx1);
    text(msg, cx0 - off, H - 30, 11, colA(C_WHITE, 0.62f), 0, F_SMALL, 0.9f);
    text(msg, cx0 - off + tw, H - 30, 11, colA(C_WHITE, 0.62f), 0, F_SMALL, 0.9f);
    clipOff();
    text(TextFormat("v%s", PZ_VERSION), W - 44, H - 30, 10, C_DIM, 2, F_SMALL, 0.8f);
    corner(20, H - 16, 1, -1, 16, colA(C_WHITE, 0.25f));
    corner(W - 20, H - 16, -1, -1, 16, colA(C_WHITE, 0.25f));
}

static void screenHeader(AppState& A, const char* kicker, const char* title, const char* sub) {
    float W = VW();
    topBar(A, nullptr);
    text(kicker, 48, 70, 11, hexc(THEME_ACC[A.curLevel % 8]), 0, F_SMALL, 1.2f);
    text(title, 46, 84, 74, C_WHITE, 0, F_DISP, 1.0f);
    if (sub) text(sub, W - 48, 116, 11, C_DIM, 2, F_SMALL, 0.8f);
    rect(48, 170, 46, 4, C_CORAL);
    rect(98, 170, 12, 4, colA(C_WHITE, 0.25f));
}

// ---------------------------------------------------------------- MAIN MENU
static bool sBootDone = false;
static int sPrevLi = -1;
static float sSweepStart = -9.0f;
static float sLastT = -1.0f;
static int sSelPrev = -1;
static float sSelT = -9.0f;
// intro stage machine: 0 = GosGilA logo splash, 1 = boot panel, 2 = menu
static int sIntroStage = 0;
static float sIntroT0 = -1.0f;
static float sMenuT0 = -1.0f;

// ---- GosGilA company logo splash: short fade in -> hold -> fade out (first entry only)
static void drawLogoSplash(float t, float W, float H) {
    rect(0, 0, W, H, Color{ 4, 8, 14, 255 });
    // faint perspective floor grid
    float hy = H * 0.78f;
    for (int i = 0; i < 8; i++) line(0, hy + i * i * 3.2f + 2, W, hy + i * i * 3.2f + 2, 1.0f, colA(C_CYAN, 0.030f - i * 0.003f));
    for (int i = -8; i <= 8; i++) { float x = W * 0.5f + i * 90; line(W * 0.5f + (x - W * 0.5f) * 0.45f, hy, x * 1.0f + (x - W * 0.5f) * 1.3f, H, 1.0f, colA(C_CYAN, 0.022f)); }
    drawScanlines();
    // fade envelope: in 0..0.45, hold, out 1.50..2.00
    float fin = clampf(t / 0.45f, 0.0f, 1.0f); fin = 1.0f - powf(1.0f - fin, 3.0f);
    float fout = 1.0f - clampf((t - 1.50f) / 0.50f, 0.0f, 1.0f); fout = fout * fout;
    float a = fin * fout;
    float e = 1.0f - powf(1.0f - clampf(t / 0.85f, 0.0f, 1.0f), 3.0f);
    float sc = 1.0f + 0.05f * (1.0f - e) - 0.012f * clampf((t - 0.85f) / 1.1f, 0.0f, 1.0f);
    float lw = 414.0f * 1.02f, lh = 438.0f * 1.02f;
    if (lh > H * 0.60f) { float k = H * 0.60f / lh; lw *= k; lh *= k; }
    lw *= sc; lh *= sc;
    float cx = W * 0.5f, cy = H * 0.5f - 14;
    Texture2D& lg = logoTex();
    if (lg.id) {
        Rectangle src{ 0, 0, (float)lg.width, (float)lg.height };
        Rectangle dst{ cx - lw * 0.5f, cy - lh * 0.5f, lw, lh };
        DrawTexturePro(lg, src, Rectangle{ cx - lw * 0.545f, cy - lh * 0.545f, lw * 1.09f, lh * 1.09f }, Vector2{ (float)lg.width * 0.5f, (float)lg.height * 0.5f }, 0.0f, Color{ 255, 255, 255, (unsigned char)(a * 200) });
        DrawTexturePro(lg, src, Rectangle{ cx - lw * 0.51f, cy - lh * 0.51f, lw * 1.02f, lh * 1.02f }, Vector2{ (float)lg.width * 0.5f, (float)lg.height * 0.5f }, 0.0f, Color{ 255, 255, 255, (unsigned char)(a * 70) });
        DrawTexturePro(lg, src, dst, Vector2{ (float)lg.width * 0.5f, (float)lg.height * 0.5f }, 0.0f, Color{ 255, 255, 255, (unsigned char)(a * 255) });
    }
    // cyan scan sweep across the mark during the hold
    {
        float sw = clampf((t - 0.32f) / 0.80f, 0.0f, 1.0f);
        if (sw > 0.0f && sw < 1.0f) {
            float sy = cy - lh * 0.56f + sw * lh * 1.12f;
            rect(cx - lw * 0.58f, sy, lw * 1.16f, 1.8f, colA(C_CYAN, 0.5f * sinf(sw * 3.14159f) * a));
        }
    }
    // caption typewriter under the mark
    textKin("GOSGILA  //  SOLAR CAMPUS DIVISION", cx, cy + lh * 0.5f + 24, 11, colA(C_WHITE, 0.62f * a), 1, F_SMALL, 2.8f, 1, t - 0.50f, 0.020f, 0.07f, 0.5f);
    // corner metadata
    text("EST. 2087", 48, 36, 10, colA(C_WHITE, 0.32f * a), 0, F_MONO, 1.4f);
    text("CAMPUS OS // v3", W - 48, 36, 10, colA(C_WHITE, 0.32f * a), 2, F_MONO, 1.4f);
    text("TEKAN APA SAJA UNTUK LEWATI", cx, H - 56, 10, colA(C_WHITE, (0.28f + 0.22f * sinf(t * 5.0f)) * a), 1, F_SMALL, 1.6f);
}

// Cyberpunk-style diagnostic boot panel, shown once per process over the live menu scene
static void drawBootOverlay(AppState& A, float t) {
    float W = VW(), H = VH(); (void)A;
    rect(0, 0, W, H, Color{ 3, 7, 12, 236 });
    float pw = 560, ph = 300, px = W * 0.5f - pw * 0.5f, py = H * 0.5f - ph * 0.5f;
    panel(px, py, pw, ph, 4, Color{ 8, 16, 26, 250 }, colA(C_CYAN, 0.35f));
    corner(px - 8, py - 8, 1, 1, 22, C_CYAN);
    corner(px + pw + 8, py - 8, -1, 1, 22, C_CYAN);
    corner(px - 8, py + ph + 8, 1, -1, 22, C_CYAN);
    corner(px + pw + 8, py + ph + 8, -1, -1, 22, C_CYAN);
    text("GOSGILA CAMPUS OS", px + 24, py + 20, 13, C_CYAN, 0, F_SMALL, 2.0f);
    text("BOOT SEQUENCE // v3.0", px + pw - 24, py + 22, 10, C_DIM2, 2, F_SMALL, 1.0f);
    rect(px + 24, py + 48, pw - 48, 1, colA(C_WHITE, 0.15f));
    const char* lines[5] = { "RENDER CORE .......", "PHYSICS SOLVER ......", "AUDIO ENGINE ........", "NEURAL LINK .........", "CAMPUS UPLINK ......." };
    for (int i = 0; i < 5; i++) {
        float lt = 0.22f + i * 0.30f;
        if (t < lt) break;
        float a = clampf((t - lt) / 0.12f, 0, 1);
        textKin(lines[i], px + 28, py + 64 + i * 26, 12, colA(C_WHITE, 0.85f), 0, F_MONO, 0.6f, 1, t - lt, 0.014f, 0.06f, 0.45f);
        if (t >= lt + 0.30f) textKin("OK", px + pw - 30, py + 64 + i * 26, 12, colA(C_GREEN, a), 2, F_MONO, 0.6f, 4, t - lt - 0.30f, 0.03f, 0.18f, 0.5f);
    }
    float f = clampf(t / 1.9f, 0, 1);
    bar(px + 28, py + ph - 56, pw - 56, 5, f, C_CYAN);
    char pct[16]; snprintf(pct, 16, "%03d%%", (int)(f * 100));
    text(pct, px + pw - 28, py + ph - 80, 11, C_DIM, 2, F_MONO, 0.6f);
    text("TEKAN APA SAJA UNTUK LEWATI", W * 0.5f, py + ph + 18, 10, colA(C_WHITE, 0.45f + 0.30f * sinf(t * 4.0f)), 1, F_SMALL, 1.6f);
    if (t > 2.3f) sBootDone = true;
    if (IsKeyPressed(KEY_ENTER) || IsKeyPressed(KEY_SPACE) || IsMouseButtonPressed(MOUSE_LEFT_BUTTON) || IsKeyPressed(KEY_ESCAPE)) sBootDone = true;
}

void drawMenu(AppState& A) {
    S();
    float W = VW(), H = VH(), t = A.time;
    float dt = sLastT < 0.0f ? 0.016f : clampf(t - sLastT, 0.0f, 0.1f);
    sLastT = t; (void)dt;
#ifdef PZ_WEB
    // QA / dev: ?nointro=1 skips the splash + boot
    static int sNoIntroQ = -1;
    if (sNoIntroQ < 0) sNoIntroQ = EM_ASM_INT({ return /[?&]nointro=1/.test(location.search) ? 1 : 0; });
    if (sNoIntroQ == 1 && sIntroStage < 2) { sIntroStage = 2; sMenuT0 = t; }
#endif
    // one-time intro: GosGilA logo splash -> boot panel -> menu
    if (sIntroStage < 2) {
        if (sIntroT0 < 0.0f) sIntroT0 = t;
        float it = t - sIntroT0;
        bool skip = IsKeyPressed(KEY_ENTER) || IsKeyPressed(KEY_SPACE) || IsKeyPressed(KEY_ESCAPE) || IsKeyPressed(KEY_BACKSPACE) || IsMouseButtonPressed(MOUSE_LEFT_BUTTON);
        if (sIntroStage == 0) {
            drawLogoSplash(it, W, H);
            if (it > 2.05f || (skip && it > 0.25f)) { sIntroStage = 1; sIntroT0 = t; sBootDone = false; }
            drawFps(A);
            return;
        }
        drawBootOverlay(A, it);
        if (!sBootDone) { drawFps(A); return; }
        sIntroStage = 2; sMenuT0 = t;
        drawFps(A);
        return;   // consume the skip key: never confirm the menu on the same frame
    }
    if (sMenuT0 < 0.0f) sMenuT0 = t;
    // readability scrims over the 3D backdrop (keep the scene visible on the right)
    rect(0, 0, W, H, Color{ 6, 12, 22, 66 });
    DrawRectangleGradientEx(VR(0, 0, W * 0.70f, H), Color{ 6, 12, 22, 246 }, Color{ 6, 12, 22, 246 }, Color{ 6, 12, 22, 0 }, Color{ 6, 12, 22, 0 });
    DrawRectangleGradientEx(VR(0, 0, W, H), Color{ 6, 12, 22, 120 }, Color{ 6, 12, 22, 0 }, Color{ 6, 12, 22, 0 }, Color{ 6, 12, 22, 0 }); // top fade
    DrawRectangleGradientEx(VR(0, H - 130, W, 130), Color{ 6, 12, 22, 0 }, Color{ 6, 12, 22, 170 }, Color{ 6, 12, 22, 170 }, Color{ 6, 12, 22, 0 });
    rect(0, H - 50, W, 50, colA(C_INK, 0.78f));
    drawScanlines();
    topBar(A, nullptr);

    // ---- watermark season number
    text("03", W - 56, 60, 240, colA(C_WHITE, 0.045f), 2, F_DISP);

    // ---- brand block (chromatic glitch on ZERO every ~4.7 s)
    float bx = 48, by = 60;
    float mt = t - sMenuT0;   // seconds since menu appeared -> kinetic entry
    rect(bx, by + 6, 5, 96, colA(C_CORAL, clampf(mt / 0.25f, 0.0f, 1.0f)));
    textKin("PARKOUR", bx + 20, by - 6, 104, C_WHITE, 0, F_DISP, 2.0f, 0, mt, 0.030f, 0.40f, 0.85f);
    float zx = bx + 20 + textW("PARKOUR", 104, F_DISP, 2.0f) + 6;
    textKin("//", zx, by + 46, 104, colA(C_CORAL, 0.95f), 0, F_DISP, 0.0f, 0, mt - 0.24f, 0.030f, 0.30f, 0.60f);
    zx += textW("//", 104, F_DISP, 0.0f) + 8;
    float gt = fmodf(t, 4.7f);
    if (gt < 0.13f && mt > 0.85f) {
        float gx = sinf(t * 97.0f) * 3.0f;
        text("ZERO", zx + gx, by + 46, 104, colA(C_CORAL, 0.85f), 0, F_DISP, 2.0f);
        text("ZERO", zx - gx, by + 46, 104, C_CYAN, 0, F_DISP, 2.0f);
    } else {
        textKin("ZERO", zx, by + 46, 104, C_CYAN, 0, F_DISP, 2.0f, 0, mt - 0.30f, 0.035f, 0.45f, 0.90f);
    }
    textKin("LARI. LOMPAT. TEMPEL. ULANGI.", bx + 24, by + 138, 11, colA(C_WHITE, 0.72f), 0, F_SMALL, 2.2f, 2, t, 0.0f, 0.0f, 0.55f);
    circleF(bx + 28, by + 164, 3.0f, colA(C_GREEN, 0.55f + 0.45f * sinf(t * 2.4f)));
    text("GOSGILA CAMPUS TRIALS - SEASON 03 / SOLAR CAMPUS", bx + 38, by + 158, 10, C_DIM2, 0, F_SMALL, 1.3f);

    // ---- menu list (slash accent + L-brackets on selection)
    const char* items[4] = { "MULAI LARI", "TRIAL", "PENGATURAN", "CARA MAIN" };
    const char* subs[4] = { "MASUK KE TRIAL TERAKHIR", "8 TRIAL TERSEDIA", "GRAFIS / AUDIO / KONTROL", "MEKANIK & KONTROL" };
    for (int i = 0; i < 4; i++) {
        float y = 286 + i * 62;
        bool sel = (A.menuSel == i);
        if (sel && sSelPrev != i) { sSelPrev = i; sSelT = t; }
        float selT = t - sSelT;
        bool hov = hoverV(40, y - 8, 400, 52);
        float lw = textW(items[i], 40, F_DISP, 1.6f);
        if (sel) {
            float pulse = 0.5f + 0.5f * sinf(t * 3.0f);
            slashRect(50, y - 7, 372, 50, 26, C_CORAL);
            slashRect(38, y - 7, 8, 50, 3, colA(C_WHITE, 0.65f + 0.25f * pulse));
            corner(30, y - 15, 1, 1, 11, colA(C_CORAL, 0.9f));
            corner(432, y - 15, -1, 1, 11, colA(C_CORAL, 0.9f));
            corner(30, y + 51, 1, -1, 11, colA(C_CORAL, 0.9f));
            corner(432, y + 51, -1, -1, 11, colA(C_CORAL, 0.9f));
            text(">", 16, y + 11, 15, colA(C_CORAL, 0.7f + 0.3f * pulse), 0, F_MONO, 0.0f);
            text(TextFormat("%02d", i + 1), 68, y + 15, 12, colA(C_INK, 0.75f), 0, F_MONO, 1.0f);
            textKin(items[i], 106, y + 0, 40, C_INK, 0, F_DISP, 1.6f, 3, selT, 0.014f, 0.22f, 0.40f);
            text(subs[i], 106 + lw + 14, y + 17, 9, colA(C_INK, 0.72f), 0, F_SMALL, 0.9f);
        } else {
            if (hov) slashRect(44, y - 4, 380, 44, 18, colA(C_WHITE, 0.05f));
            text(TextFormat("%02d", i + 1), 62, y + 15, 12, colA(C_CYAN, 0.85f), 0, F_MONO, 1.0f);
            text(items[i], 100, y + 0, 40, hov ? C_WHITE : colA(C_WHITE, 0.78f), 0, F_DISP, 1.6f);
            text(subs[i], 100 + lw + 16, y + 17, 9, hov ? colA(C_WHITE, 0.70f) : C_DIM2, 0, F_SMALL, 0.9f);
            line(46, y + 8, 46, y + 36, 1.5f, colA(C_CYAN, hov ? 0.70f : 0.25f));
        }
        if (clickV(40, y - 8, 400, 52)) {
            if (A.menuSel == i) { /* confirm below */ } else { A.menuSel = i; audio::play(audio::S_UI_MOVE, 0.7f); }
            if (A.menuSel == i) goto confirmed;
        }
    }
    if (upPressed()) { A.menuSel = (A.menuSel + 3) % 4; audio::play(audio::S_UI_MOVE, 0.7f); }
    if (downPressed()) { A.menuSel = (A.menuSel + 1) % 4; audio::play(audio::S_UI_MOVE, 0.7f); }
    if (leftPressed() || rightPressed()) {
        A.menuPreview = (A.menuPreview + (rightPressed() ? 1 : 3)) % 8;
        audio::play(audio::S_UI_MOVE, 0.6f);
    }
    if (confirmPressed()) { audio::play(audio::S_UI_SELECT, 0.9f); goto confirmed; }
    goto done;
confirmed:
    audio::play(audio::S_UI_SELECT, 0.9f);
    if (A.menuSel == 0) { A.curLevel = A.menuPreview >= 0 ? 0 : 0; A.fadeTarget = SCR_LOADING; }
    else if (A.menuSel == 1) A.fadeTarget = SCR_LEVELS;
    else if (A.menuSel == 2) A.fadeTarget = SCR_SETTINGS;
    else A.fadeTarget = SCR_HOWTO;
done:

    // ---- featured trial card (right side): L-brackets + sweep + difficulty pips
    {
        int li = A.menuPreview;
        if (li != sPrevLi) { sPrevLi = li; sSweepStart = t; }
        float cw = 360, ch = 268;
        float cx = W - cw - 48, cy = 236;
        Color ac = hexc(THEME_ACC[li]);
        panel(cx, cy, cw, ch, 6, Color{ 10, 20, 33, 210 }, colA(C_WHITE, 0.14f));
        corner(cx - 6, cy - 6, 1, 1, 16, colA(ac, 0.9f));
        corner(cx + cw + 6, cy - 6, -1, 1, 16, colA(ac, 0.9f));
        corner(cx - 6, cy + ch + 6, 1, -1, 16, colA(ac, 0.9f));
        corner(cx + cw + 6, cy + ch + 6, -1, -1, 16, colA(ac, 0.9f));
        // accent sweep when the featured trial changes
        float sp = clampf((t - sSweepStart) / 0.45f, 0, 1);
        if (sp < 1.0f) {
            clipOn(cx + 3, cx + cw - 3);
            rect(cx + 6 + sp * (cw - 14), cy + 5, 2.5f, ch - 10, colA(ac, 0.75f * (1.0f - sp)));
            clipOff();
        }
        // accent strip top
        rect(cx + 20, cy + 20, 42, 4, ac);
        text("TRIAL PILIHAN", cx + 72, cy + 14, 10, ac, 0, F_SMALL, 1.4f);
        text(TextFormat("%02d", li + 1), cx + cw - 18, cy + 22, 112, colA(C_WHITE, 0.16f), 2, F_DISP);
        text(LVL_NAMES[li], cx + 20, cy + 60, 50, C_WHITE, 0, F_DISP, 1.4f);
        text(LVL_SUBS[li], cx + 22, cy + 114, 10, C_DIM, 0, F_SMALL, 1.3f);
        // stats
        rect(cx + 20, cy + 142, cw - 40, 1, colA(C_WHITE, 0.10f));
        text("PAR", cx + 22, cy + 154, 9, C_DIM2, 0, F_SMALL, 1.2f);
        char tb[16]; fmtTime(LVL_PAR[li], tb);
        text(tb, cx + 22, cy + 166, 24, C_WHITE, 0, F_MONO, 0.6f);
        text("REKOR", cx + 132, cy + 154, 9, C_DIM2, 0, F_SMALL, 1.2f);
        if (A.res[li].best > 0) { fmtTime(A.res[li].best, tb); text(tb, cx + 132, cy + 166, 24, hexc(THEME_ACC[li]), 0, F_MONO, 0.6f); }
        else text("--:--", cx + 132, cy + 166, 24, C_DIM2, 0, F_MONO, 0.6f);
        text("ORB", cx + 246, cy + 154, 9, C_DIM2, 0, F_SMALL, 1.2f);
        text(TextFormat("%d/%d", A.res[li].orbs, levelOrbTotal(li)), cx + 246, cy + 166, 24, C_WHITE, 0, F_MONO, 0.6f);
        // difficulty pips
        text("TINGKAT", cx + 22, cy + 202, 9, C_DIM2, 0, F_SMALL, 1.2f);
        for (int k = 0; k < 8; k++) diamond(cx + 96 + k * 16, cy + 207, 4.0f, k <= li ? ac : colA(C_WHITE, 0.22f), k <= li);
        // pager
        text("<", cx + 26, cy + ch - 36, 20, colA(C_WHITE, 0.65f), 0, F_MONO);
        text(">", cx + cw - 40, cy + ch - 36, 20, colA(C_WHITE, 0.65f), 0, F_MONO);
        text(TextFormat("%d / 8", li + 1), cx + cw * 0.5f, cy + ch - 34, 10, C_DIM, 1, F_SMALL, 1.0f);
        if (clickV(cx + 12, cy + ch - 48, 44, 40)) { A.menuPreview = (A.menuPreview + 7) % 8; audio::play(audio::S_UI_MOVE, 0.6f); }
        if (clickV(cx + cw - 56, cy + ch - 48, 44, 40)) { A.menuPreview = (A.menuPreview + 1) % 8; audio::play(audio::S_UI_MOVE, 0.6f); }
        // CTA pill under the card
        rrect(cx, cy + ch + 16, cw, 40, 8, colA(C_INK, 0.80f));
        rrectL(cx, cy + ch + 16, cw, 40, 8, 1.0f, colA(C_WHITE, 0.18f));
        text("ENTER / TAP  >  MULAI", cx + cw * 0.5f, cy + ch + 29, 11, colA(C_WHITE, 0.9f), 1, F_SMALL, 1.4f);
    }

    // ---- right vertical label
    {
        const char* v = "SOLAR CAMPUS  /  SEASON 03  /  GOSGILA";
        text(v, W - 48, H - 70, 9, colA(C_WHITE, 0.32f), 2, F_SMALL, 2.0f);
        rect(W - 42, H - 84, 1, 18, colA(C_WHITE, 0.22f));
    }
    bottomBar(A);
    drawFps(A);
}

// ---------------------------------------------------------------- LEVEL SELECT
void drawLevels(AppState& A) {
    S();
    float W = VW(), H = VH();
    rect(0, 0, W, H, Color{ 6, 11, 20, 236 });
    drawScanlines();
    screenHeader(A, "ARSIP TRIAL // GOSGILA", "PILIH TRIAL", "8 TRIAL / SEMUA DIBUKA");
    float cw = 272, ch = 196, gap = 16;
    float x0 = 48, y0 = 196;
    for (int i = 0; i < 8; i++) {
        int col = i % 4, row = i / 4;
        float x = x0 + col * (cw + gap), y = y0 + row * (ch + gap) + (row == 1 ? 6 : 0);
        bool sel = (A.lvlSel == i);
        bool hov = hoverV(x, y, cw, ch);
        Color ac = hexc(THEME_ACC[i]);
        float lift = sel ? -6.0f : 0.0f;
        y += lift;
        panel(x, y, cw, ch, 12, sel ? Color{ 16, 30, 48, 240 } : Color{ 11, 21, 35, 225 }, sel ? colA(ac, 0.9f) : colA(C_WHITE, 0.12f));
        // top accent line
        rect(x + 16, y + 16, 34, 4, ac);
        text(TextFormat("%02d", i + 1), x + 16, y + 26, 76, sel ? C_WHITE : colA(C_WHITE, 0.82f), 0, F_DISP, 1.0f);
        text(LVL_NAMES[i], x + 16, y + 100, 26, sel ? C_WHITE : colA(C_WHITE, 0.8f), 0, F_DISP, 1.2f);
        text(LVL_SUBS[i], x + 17, y + 128, 8, C_DIM2, 0, F_SMALL, 0.9f);
        // bottom row: best & orbs
        char tb[16];
        if (A.res[i].best > 0) { fmtTime(A.res[i].best, tb); text(tb, x + 16, y + 150, 17, ac, 0, F_MONO, 0.4f); }
        else text("--:--", x + 16, y + 150, 17, C_DIM2, 0, F_MONO, 0.4f);
        // orbs pips
        int tot = levelOrbTotal(i), got = A.res[i].orbs;
        for (int k = 0; k < tot; k++) diamond(x + cw - 20 - k * 14, y + 160, 4.0f, k < got ? C_YEL : colA(C_WHITE, 0.25f), k < got);
        // par
        fmtTime(LVL_PAR[i], tb);
        text(TextFormat("PAR %s", tb), x + cw - 16, y + 132, 8, C_DIM2, 2, F_SMALL, 0.6f);
        if (hov && !sel) rrectL(x, y, cw, ch, 12, 1.6f, colA(C_WHITE, 0.4f));
        if (clickV(x, y, cw, ch)) {
            if (A.lvlSel == i) { audio::play(audio::S_UI_SELECT, 0.9f); A.curLevel = i; A.fadeTarget = SCR_LOADING; }
            else { A.lvlSel = i; audio::play(audio::S_UI_MOVE, 0.7f); }
        }
    }
    if (leftPressed()) { A.lvlSel = (A.lvlSel + 7) % 8; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (rightPressed()) { A.lvlSel = (A.lvlSel + 1) % 8; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (upPressed() || downPressed()) { A.lvlSel = (A.lvlSel + 4) % 8; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (confirmPressed()) { audio::play(audio::S_UI_SELECT, 0.9f); A.curLevel = A.lvlSel; A.fadeTarget = SCR_LOADING; }
    else if (backPressed()) { audio::play(audio::S_UI_BACK, 0.8f); A.fadeTarget = SCR_MENU; }
    // footer help
    text("A/D W/S  PILIH   /   ENTER  MULAI   /   ESC  KEMBALI", W * 0.5f, H - 58, 10, C_DIM2, 1, F_SMALL, 1.4f);
    drawFade(A);
    drawFps(A);
}

// ---------------------------------------------------------------- SETTINGS
static const char* QUALITY_NAMES[3] = { "HEMAT", "SEIMBANG", "ULTRA" };
static const char* SCALE_NAMES[4] = { "AUTO", "60%", "75%", "100%" };
static const char* TOUCH_NAMES[3] = { "AUTO", "ON", "OFF" };

void drawSettings(AppState& A) {
    S();
    float W = VW(), H = VH();
    rect(0, 0, W, H, Color{ 6, 11, 20, 236 });
    drawScanlines();
    screenHeader(A, "SISTEM // KONFIGURASI", "PENGATURAN", "PERUBAHAN LANGSUNG DITERAPKAN");
    struct Row { const char* name; const char* val; const char* note; };
    Row rows[12];
    char b0[32], b1[32], b2[32], b3[32], b4[32];
    snprintf(b0, 32, "%s", QUALITY_NAMES[A.set.quality]);
    snprintf(b1, 32, "%s", SCALE_NAMES[A.set.scaleMode]);
    snprintf(b2, 32, "%s", A.set.invertY ? "ON" : "OFF");
    snprintf(b3, 32, "%s", TOUCH_NAMES[A.set.touchMode]);
    snprintf(b4, 32, "%s", A.set.showFps ? "ON" : "OFF");
    rows[0] = { "KUALITAS GRAFIS", b0, "bayangan, bloom, partikel" };
    rows[1] = { "SKALA RENDER", b1, "resolusi internal 3D" };
    rows[2] = { "MOTION BLUR", A.set.quality > 0 ? "ON" : "OFF", "blur kecepatan kamera" };
    rows[3] = { "BLOOM", "ON", "cahaya lembut shader-style" };
    rows[4] = { "GOD RAYS", "ON", "berkas cahaya matahari" };
    rows[5] = { "FXAA", "ON", "anti-aliasing tepi" };
    rows[6] = { "INVERT Y", b2, "balik pandangan vertikal" };
    rows[7] = { "KONTROL SENTUH", b3, "joystick + tombol layar" };
    rows[8] = { "SENSITIVITAS", TextFormat("%.1f", A.set.sens), "0.4 - 2.4" };
    rows[9] = { "VOLUME MUSIK", TextFormat("%d%%", (int)(A.set.music * 100)), "" };
    rows[10] = { "VOLUME SFX", TextFormat("%d%%", (int)(A.set.sfx * 100)), "" };
    rows[11] = { "TAMPILKAN FPS", b4, "penghitung frame" };

    float y0 = 192, rh = 39.5f, x = 48, w = W - 96;
    for (int i = 0; i < 12; i++) {
        float y = y0 + i * rh;
        bool sel = (A.setSel == i);
        bool hov = hoverV(x, y, w, rh - 3);
        if (sel) { slashRect(x, y, w, rh - 4, 16, colA(C_WHITE, 0.075f)); rect(x, y, 4, rh - 4, C_CYAN); }
        else if (hov) rect(x, y, w, rh - 4, colA(C_WHITE, 0.04f));
        text(rows[i].name, x + 22, y + 9, 22, sel ? C_WHITE : colA(C_WHITE, 0.72f), 0, F_DISP, 1.2f);
        text(rows[i].note, x + 300, y + 12, 9, C_DIM2, 0, F_SMALL, 0.8f);
        // value with arrows
        text(rows[i].val, x + w - 150, y + 8, 17, sel ? C_CYAN : colA(C_WHITE, 0.8f), 1, F_MONO, 0.6f);
        text("<", x + w - 232, y + 4, 22, colA(C_WHITE, sel ? 0.85f : 0.3f), 0, F_DISP);
        text(">", x + w - 68, y + 4, 22, colA(C_WHITE, sel ? 0.85f : 0.3f), 0, F_DISP);
        if (clickV(x, y, w, rh - 3)) { A.setSel = i; audio::play(audio::S_UI_MOVE, 0.6f); }
        if (clickV(x + w - 244, y + 2, 40, rh - 8)) { A.setSel = i; /* treat as left adjust */ A.setSel = i; if (i <= 1 || i == 6 || i == 7 || i == 11) { /* toggle */ } }
        (void)hov;
    }
    // adjust
    int dir = 0;
    if (leftPressed()) dir = -1;
    if (rightPressed()) dir = +1;
    // mouse click on arrows: detect click near value arrows
    if (IsMouseButtonPressed(MOUSE_LEFT_BUTTON)) {
        Vector2 m = GetMousePosition(); m.x /= gS; m.y /= gS;
        float ty = y0 + A.setSel * rh;
        if (m.y >= ty && m.y <= ty + rh) {
            if (m.x >= x + w - 250 && m.x <= x + w - 200) dir = -1;
            else if (m.x >= x + w - 90 && m.x <= x + w - 40) dir = +1;
        }
    }
    if (dir != 0) {
        bool changed = true;
        switch (A.setSel) {
        case 0: A.set.quality = (A.set.quality + 3 + dir) % 3; break;
        case 1: A.set.scaleMode = (A.set.scaleMode + 4 + dir) % 4; break;
        case 2: A.set.quality = A.set.quality == 0 ? 1 : 0; break;
        case 6: A.set.invertY = !A.set.invertY; break;
        case 7: A.set.touchMode = (A.set.touchMode + 3 + dir) % 3; break;
        case 8: A.set.sens = clampf(A.set.sens + dir * 0.1f, 0.4f, 2.4f); break;
        case 9: A.set.music = clampf(A.set.music + dir * 0.05f, 0.0f, 1.0f); break;
        case 10: A.set.sfx = clampf(A.set.sfx + dir * 0.05f, 0.0f, 1.0f); break;
        case 11: A.set.showFps = !A.set.showFps; break;
        default: changed = false; break;
        }
        if (changed) audio::play(audio::S_UI_MOVE, 0.7f);
    }
    if (upPressed()) { A.setSel = (A.setSel + 11) % 12; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (downPressed()) { A.setSel = (A.setSel + 1) % 12; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (backPressed()) { audio::play(audio::S_UI_BACK, 0.8f); A.fadeTarget = SCR_MENU; }
    text("W/S  PILIH   /   A/D  UBAH   /   ESC  KEMBALI", W * 0.5f, H - 58, 10, C_DIM2, 1, F_SMALL, 1.4f);
    drawFade(A);
    drawFps(A);
}

// ---------------------------------------------------------------- HOW TO PLAY
void drawHowTo(AppState& A) {
    S();
    float W = VW(), H = VH();
    rect(0, 0, W, H, Color{ 6, 11, 20, 236 });
    drawScanlines();
    screenHeader(A, "MANUAL // RUNNER", "CARA MAIN", "MEKANIK PARKOUR GOSGILA");
    struct Card { const char* key; const char* title; const char* desc; int icon; uint32_t acc; };
    Card cards[8] = {
        { "WASD / JOYSTICK", "BERLARI", "Kamera mengikuti arah lari. Kecepatan naik saat lurus.", 0, 0x2AD8F5 },
        { "SPASI / ^", "LOMPAT x2", "Tekan dua kali untuk double jump. Tahan arah untuk menjaga momentum.", 1, 0xFFC93C },
        { "C / v", "SLIDE", "Tahan saat berlari untuk meluncur di bawah palang & menambah kecepatan.", 2, 0xFF5A4E },
        { "TEMPEL DINDING", "WALL-RUN", "Saat di udara, tempel ke panel biru bercahaya. Lari menyusuri dinding.", 3, 0x2AD8F5 },
        { "SPASI DI DINDING", "WALL-JUMP", "Lompat saat wall-run untuk menendang menjauh dan naik lebih tinggi.", 4, 0x2AD8F5 },
        { "OTOMATIS", "MANTLE", "Di depan tepian yang bisa digapai, karakter menarik diri ke atas.", 5, 0xB8F04A },
        { "PAD KUNING / CYAN", "BOOST & JUMP PAD", "Pad kuning melontarkan ke atas. Pad cyan mendorong ke depan.", 6, 0xFFC93C },
        { "GARIS FINISH", "CHECKPOINT & ORB", "Checkpoint menyimpan posisi. Kumpulkan orb untuk skor sempurna.", 7, 0xFFC93C },
    };
    float cw = (W - 96 - 3 * 14) / 4.0f, ch = 196, y0 = 196;
    for (int i = 0; i < 8; i++) {
        int col = i % 4, row = i / 4;
        float x = 48 + col * (cw + 14), y = y0 + row * (ch + 14);
        Color ac = hexc(cards[i].acc);
        panel(x, y, cw, ch, 12, Color{ 11, 21, 35, 225 }, colA(C_WHITE, 0.12f));
        rect(x + 16, y + 16, 28, 4, ac);
        // icon area
        float ix = x + cw * 0.5f, iy = y + 64;
        circleL(ix, iy, 24, 2, colA(ac, 0.55f));
        switch (cards[i].icon) {
        case 0: // run: three chevrons
            for (int k = -1; k <= 1; k++) { line(ix + k * 10 - 4, iy - 9, ix + k * 10 + 4, iy, 2.0f, ac); line(ix + k * 10 + 4, iy, ix + k * 10 - 4, iy + 9, 2.0f, ac); }
            break;
        case 1: // jump: up arrow + ground
            line(ix, iy + 10, ix, iy - 10, 2.4f, ac); line(ix - 8, iy - 2, ix, iy - 11, 2.4f, ac); line(ix + 8, iy - 2, ix, iy - 11, 2.4f, ac);
            line(ix - 14, iy + 15, ix + 14, iy + 15, 2.0f, colA(ac, 0.5f));
            break;
        case 2: // slide: down arrow + low bar
            line(ix, iy - 10, ix, iy + 8, 2.4f, ac); line(ix - 8, iy, ix, iy + 9, 2.4f, ac); line(ix + 8, iy, ix, iy + 9, 2.4f, ac);
            line(ix - 16, iy - 14, ix + 16, iy - 14, 2.0f, colA(ac, 0.5f));
            break;
        case 3: // wallrun: vertical wall + arrow
            line(ix + 14, iy - 16, ix + 14, iy + 16, 3.0f, ac); line(ix - 6, iy - 4, ix - 6, iy + 10, 2.4f, colA(ac, 0.9f));
            line(ix - 14, iy + 2, ix - 6, iy - 6, 2.4f, colA(ac, 0.9f)); line(ix + 2, iy + 2, ix - 6, iy - 6, 2.4f, colA(ac, 0.9f));
            break;
        case 4: // walljump: wall + diagonal arrow
            line(ix + 12, iy - 16, ix + 12, iy + 16, 3.0f, ac);
            line(ix - 2, iy + 2, ix - 16, iy - 12, 2.4f, ac); line(ix - 16, iy - 2, ix - 16, iy - 12, 2.4f, ac); line(ix - 6, iy - 12, ix - 16, iy - 12, 2.4f, ac);
            break;
        case 5: // mantle: ledge + arrow up
            line(ix - 16, iy + 2, ix + 6, iy + 2, 2.6f, ac); line(ix + 6, iy + 2, ix + 6, iy + 16, 2.6f, ac);
            line(ix - 6, iy + 6, ix - 6, iy - 8, 2.4f, colA(ac, 0.9f)); line(ix - 12, iy - 2, ix - 6, iy - 9, 2.4f, colA(ac, 0.9f)); line(ix, iy - 2, ix - 6, iy - 9, 2.4f, colA(ac, 0.9f));
            break;
        case 6: // pads
            line(ix - 14, iy + 10, ix + 14, iy + 10, 3.0f, ac); line(ix, iy + 4, ix, iy - 12, 2.4f, ac); line(ix - 8, iy - 4, ix, iy - 13, 2.4f, ac); line(ix + 8, iy - 4, ix, iy - 13, 2.4f, ac);
            break;
        default: // check/orb
            diamond(ix, iy, 12, ac, true); diamond(ix + 22, iy + 12, 6, colA(C_WHITE, 0.5f), false);
            break;
        }
        text(cards[i].key, x + cw * 0.5f, y + 100, 8, ac, 1, F_SMALL, 1.0f);
        text(cards[i].title, x + cw * 0.5f, y + 112, 26, C_WHITE, 1, F_DISP, 1.2f);
        // wrap desc manually into 2 lines (approx width)
        {
            const char* d = cards[i].desc;
            float fsz = 9.5f; float maxw = cw - 32;
            int len = (int)strlen(d); int cut = len;
            float wfull = textW(d, fsz, F_SMALL, 0.4f);
            if (wfull > maxw) {
                for (int k = 1; k < len; k++) { char tmp[128]; int n = pzmin(k, 127); memcpy(tmp, d, n); tmp[n] = 0; if (textW(tmp, fsz, F_SMALL, 0.4f) > maxw) { cut = k - 1; break; } }
            }
            char l1[128]; int n1 = pzmin(cut, 127); memcpy(l1, d, n1); l1[n1] = 0;
            text(l1, x + cw * 0.5f, y + 146, fsz, C_DIM, 1, F_SMALL, 0.4f);
            if (cut < len) text(d + cut, x + cw * 0.5f, y + 160, fsz, C_DIM, 1, F_SMALL, 0.4f);
        }
    }
    if (backPressed() || confirmPressed()) { audio::play(audio::S_UI_BACK, 0.8f); A.fadeTarget = SCR_MENU; }
    text("ESC  KEMBALI", W * 0.5f, H - 58, 10, C_DIM2, 1, F_SMALL, 1.4f);
    drawFade(A);
    drawFps(A);
}

// ---------------------------------------------------------------- LOADING
void drawLoading(AppState& A) {
    S();
    float W = VW(), H = VH();
    rect(0, 0, W, H, Color{ 6, 11, 20, 255 });
    // big diagonal bands
    for (int i = 0; i < 5; i++) {
        float x = -200 + i * 300 + fmodf(A.time * 40.0f, 300.0f);
        slashRect(x, 0, 90, H, 60, colA(C_WHITE, 0.018f));
    }
    drawScanlines();
    // L-bracket frame (diagnostic terminal)
    corner(28, 24, 1, 1, 26, colA(C_WHITE, 0.30f));
    corner(W - 28, 24, -1, 1, 26, colA(C_WHITE, 0.30f));
    corner(28, H - 24, 1, -1, 26, colA(C_WHITE, 0.30f));
    corner(W - 28, H - 24, -1, -1, 26, colA(C_WHITE, 0.30f));
    int li = A.curLevel;
    Color ac = hexc(THEME_ACC[li]);
    text(TextFormat("TRIAL %02d // GOSGILA", li + 1), 64, 210, 12, ac, 0, F_SMALL, 1.6f);
    textKin(LVL_NAMES[li], 60, 228, 132, C_WHITE, 0, F_DISP, 2.0f, 0, A.t, 0.035f, 0.38f, 0.75f);
    text(LVL_SUBS[li], 66, 362, 12, C_DIM, 0, F_SMALL, 1.4f);
    char tb[16]; fmtTime(LVL_PAR[li], tb);
    text(TextFormat("PAR %s  //  ORB %d", tb, levelOrbTotal(li)), W - 56, 212, 10, C_DIM, 2, F_SMALL, 1.0f);
    // deterministic diagnostic status lines
    const char* st[4] = { "MEMUAT GEOMETRI CAMPUS", "MENYIAPKAN SHADER & POST-FX", "KALIBRASI FISIKA PARKOUR", "SINKRONIASI WAKTU & ORB" };
    for (int i = 0; i < 4; i++) {
        float lt = 0.05f + i * 0.13f;
        if (A.t < lt) break;
        bool done = (A.t >= lt + 0.13f) || (A.t > 0.60f);
        textKin(done ? TextFormat("%s ... OK", st[i]) : TextFormat("%s ...", st[i]), 64, 404 + i * 20, 10,
             done ? colA(C_WHITE, 0.75f) : C_DIM2, 0, F_MONO, 0.6f, 1, A.t - lt, 0.012f, 0.06f, 0.4f);
    }
    float f = clampf(A.t / 0.55f, 0, 1);
    bar(64, 496, 420, 5, f, ac);
    char pct[16]; snprintf(pct, 16, "%03d%%", (int)(f * 100));
    text(pct, 496, 490, 12, ac, 0, F_MONO, 0.6f);
    text(f < 0.99f ? "MENYIAPKAN CAMPUS..." : "SIAP", 64, 514, 10, C_DIM2, 0, F_SMALL, 1.4f);
    text("GOSGILA // CAMPUS OS", W - 56, H - 60, 10, C_DIM2, 2, F_SMALL, 1.0f);
    drawFade(A);
}

// ---------------------------------------------------------------- HUD
static void drawMedal(float x, float y, float r, int rank, float scale = 1.0f) {
    static const char* letters[4] = { "S", "A", "B", "C" };
    static const Color cols[4] = { { 255, 208, 80, 255 }, { 42, 216, 245, 255 }, { 230, 240, 250, 255 }, { 255, 100, 86, 255 } };
    r = r * scale;
    circleF(x, y, r, colA(C_INK, 0.72f));
    circleL(x, y, r, 2.0f, cols[rank]);
    circleL(x, y, r - 4, 1.0f, colA(cols[rank], 0.25f));
    text(letters[rank], x, y - r * 0.86f, r * 1.9f, cols[rank], 1, F_DISP);
}

void drawHUD(AppState& A, Player& p, World& w) {
    S();
    float W = VW(), H = VH();
    // top gradient for legibility
    DrawRectangleGradientV(0, 0, GetScreenWidth(), (int)(120 * gS), Color{ 6, 12, 22, 130 }, Color{ 6, 12, 22, 0 });
    // timer top center
    char tb[24]; fmtTime(A.playTime, tb);
    float tw = textW(tb, 46, F_MONO, 1.0f);
    rect(W * 0.5f - tw * 0.5f - 22, 16, tw + 44, 58, colA(C_INK, 0.55f));
    rect(W * 0.5f - tw * 0.5f - 22, 16, 4, 58, C_CORAL);
    text(tb, W * 0.5f, 20, 46, C_WHITE, 1, F_MONO, 1.0f);
    // par + best line
    rect(W * 0.5f - 84, 79, 168, 16, colA(C_INK, 0.42f));
    bool under = A.playTime <= LVL_PAR[A.curLevel];
    text(TextFormat("PAR %s", (fmtTime(LVL_PAR[A.curLevel], tb), tb)), W * 0.5f - 8, 80, 10, under ? C_CYAN : C_CORAL, 2, F_SMALL, 1.2f);
    if (A.res[A.curLevel].best > 0) text(TextFormat("PB %s", (fmtTime(A.res[A.curLevel].best, tb), tb)), W * 0.5f + 8, 80, 10, C_DIM, 0, F_SMALL, 1.2f);
    else text("PB --:--", W * 0.5f + 8, 80, 10, C_DIM2, 0, F_SMALL, 1.2f);

    // top-left: trial label
    rect(44, 30, 4, 40, hexc(THEME_ACC[A.curLevel]));
    text(TextFormat("TRIAL %02d", A.curLevel + 1), 58, 26, 10, C_DIM, 0, F_SMALL, 1.4f);
    text(LVL_NAMES[A.curLevel], 58, 40, 30, C_WHITE, 0, F_DISP, 1.4f);

    // orbs (top-left second row)
    int tot = w.orbCount, got = p.orbs;
    for (int i = 0; i < tot; i++) { diamond(64 + i * 16, 92, 5, i < got ? C_YEL : colA(C_WHITE, 0.28f), i < got); }
    text(TextFormat("%d/%d", got, tot), 64 + tot * 16 + 4, 85, 11, C_DIM, 0, F_SMALL, 0.8f);

    // reticle
    float cx = W * 0.5f, cy = H * 0.5f;
    circleF(cx, cy, 1.8f, colA(C_WHITE, 0.85f));
    if (p.state == PState::WallRun) circleL(cx, cy, 12, 1.6f, colA(C_CYAN, 0.85f));
    else if (p.airJumps == 0) diamond(cx, cy, 9, colA(C_WHITE, 0.28f), false);

    // checkpoint toast (center-top under timer)
    if (A.toastT > 0.0f) {
        float k = clampf(A.toastT / 0.25f, 0, 1) * clampf((1.6f - A.toastT) / 0.25f + 0.0001f, 0, 1);
        float yy = 118 - (1.0f - clampf(k, 0, 1)) * 14.0f;
        float ww = textW(A.toast, 12, F_SMALL, 1.6f) + 44;
        rect(cx - ww * 0.5f, yy, ww, 28, colA(C_INK, 0.74f));
        rect(cx - ww * 0.5f, yy, 4, 28, C_CYAN);
        text(A.toast, cx, yy + 7, 12, C_WHITE, 1, F_SMALL, 1.6f);
    }

    // speed meter bottom-left (desktop only)
    if (!A.touchUI) {
        float sp = p.horizSpeed;
        text(TextFormat("%.1f m/s", sp), 48, H - 96, 22, colA(C_WHITE, 0.9f), 0, F_MONO, 0.4f);
        bar(48, H - 66, 150, 4, sp / 15.0f, sp > 11.5f ? C_CORAL : C_CYAN);
        text("SPASI LOMPAT / C SLIDE / R RESET / ESC JEDA", 48, H - 52, 9, C_DIM2, 0, F_SMALL, 1.0f);
    }
    // pause button (top right)
    rrect(W - 78, 22, 40, 40, 10, colA(C_INK, 0.55f));
    rrectL(W - 78, 22, 40, 40, 10, 1.2f, colA(C_WHITE, 0.25f));
    rect(W - 65, 32, 5, 20, C_WHITE); rect(W - 56, 32, 5, 20, C_WHITE);
    if (clickV(W - 78, 22, 44, 44)) { A.fadeTarget = SCR_PAUSE; audio::play(audio::S_UI_SELECT, 0.7f); }
}

// ---------------------------------------------------------------- PAUSE
void drawPause(AppState& A) {
    S();
    float W = VW(), H = VH();
    rect(0, 0, W, H, Color{ 5, 10, 18, 190 });
    drawScanlines();
    float px = W * 0.5f - 230, py = 150, pw = 460, ph = 420;
    panel(px, py, pw, ph, 16, Color{ 10, 20, 33, 235 }, colA(C_WHITE, 0.15f));
    rect(px + 28, py + 26, 40, 4, C_CORAL);
    text("JEDA", px + 28, py + 32, 70, C_WHITE, 0, F_DISP, 1.6f);
    text(TextFormat("TRIAL %02d - %s", A.curLevel + 1, LVL_NAMES[A.curLevel]), px + 30, py + 100, 10, C_DIM, 0, F_SMALL, 1.2f);
    const char* items[4] = { "LANJUTKAN", "ULANGI TRIAL", "PENGATURAN", "KELUAR KE MENU" };
    for (int i = 0; i < 4; i++) {
        float y = py + 140 + i * 56;
        bool sel = A.pauseSel == i, hov = hoverV(px + 20, y - 6, pw - 40, 48);
        if (sel) { slashRect(px + 20, y - 6, pw - 40, 46, 18, C_CORAL); text(items[i], px + 40, y + 0, 34, C_INK, 0, F_DISP, 1.4f); }
        else text(items[i], px + 40, y + 0, 34, hov ? C_WHITE : colA(C_WHITE, 0.72f), 0, F_DISP, 1.4f);
        if (clickV(px + 20, y - 6, pw - 40, 48)) { A.pauseSel = i; if (sel) goto paused_confirm; else audio::play(audio::S_UI_MOVE, 0.7f); }
        if (clickV(px + 20, y - 6, pw - 40, 48) && sel) goto paused_confirm;
    }
    goto paused_nav;
paused_nav:
    if (upPressed()) { A.pauseSel = (A.pauseSel + 3) % 4; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (downPressed()) { A.pauseSel = (A.pauseSel + 1) % 4; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (confirmPressed() || (IsKeyPressed(KEY_ESCAPE))) {
        if (IsKeyPressed(KEY_ESCAPE) && !confirmPressed()) { A.fadeTarget = SCR_PLAY; audio::play(audio::S_UI_BACK, 0.7f); return; }
        goto paused_confirm;
    }
    text("W / S  PILIH   /   ENTER  KONFIRMASI   /   ESC  LANJUT", W * 0.5f, py + ph - 36, 9, C_DIM2, 1, F_SMALL, 1.2f);
    drawFade(A);
    return;
paused_confirm:
    audio::play(audio::S_UI_SELECT, 0.8f);
    if (A.pauseSel == 0 || (IsKeyPressed(KEY_ESCAPE) && A.pauseSel == 0)) A.fadeTarget = SCR_PLAY;
    else if (A.pauseSel == 1) A.fadeTarget = SCR_LOADING;
    else if (A.pauseSel == 2) A.fadeTarget = SCR_SETTINGS;
    else A.fadeTarget = SCR_MENU;
    text("", 0, 0, 1, C_WHITE);
    drawFade(A);
}

// ---------------------------------------------------------------- RESULT
void drawResult(AppState& A) {
    S();
    float W = VW(), H = VH();
    rect(0, 0, W, H, Color{ 5, 10, 18, 205 });
    drawScanlines();
    float t = A.t;
    int li = A.lastLevel;
    Color ac = hexc(THEME_ACC[li]);
    // left: rank card
    float px = 70, py = 130, pw = 340, ph = 460;
    panel(px, py, pw, ph, 18, Color{ 10, 20, 33, 235 }, colA(ac, 0.6f));
    text("HASIL TRIAL", px + 28, py + 26, 10, ac, 0, F_SMALL, 1.4f);
    text(TextFormat("%02d  %s", li + 1, LVL_NAMES[li]), px + 28, py + 40, 34, C_WHITE, 0, F_DISP, 1.2f);
    // rank pop
    float pop = clampf(t / 0.35f, 0.0f, 1.0f);
    float overshoot = 1.0f + 0.25f * sinf(pop * PI);
    drawMedal(px + pw * 0.5f, py + 200, 84, A.lastRank, pop * overshoot);
    static const char* rtxt[4] = { "SEMPURNA", "HEBAT", "LULUS", "COBA LAGI" };
    text(rtxt[A.lastRank], px + pw * 0.5f, py + 306, 26, C_WHITE, 1, F_DISP, 1.6f);
    if (A.lastNewBest) {
        rrect(px + pw * 0.5f - 74, py + 346, 148, 28, 14, colA(C_YEL, 0.92f));
        text("REKOR BARU!", px + pw * 0.5f, py + 353, 12, C_INK, 1, F_BOLD, 1.0f);
    }
    // right: stats
    float rx = px + pw + 28, ry = py, rw = W - rx - 70, rh = ph;
    panel(rx, ry, rw, rh, 18, Color{ 10, 20, 33, 225 }, colA(C_WHITE, 0.12f));
    char tb[24];
    text("WAKTU", rx + 26, ry + 26, 9, C_DIM2, 0, F_SMALL, 1.4f);
    fmtTime(A.lastTime, tb);
    text(tb, rx + 22, ry + 36, 78, C_WHITE, 0, F_MONO, 1.0f);
    text("PAR", rx + 26, ry + 140, 9, C_DIM2, 0, F_SMALL, 1.4f); fmtTime(A.lastPar, tb); text(tb, rx + 26, ry + 152, 22, C_DIM, 0, F_MONO, 0.5f);
    text("REKOR", rx + 170, ry + 140, 9, C_DIM2, 0, F_SMALL, 1.4f); fmtTime(A.lastBest > 0 ? A.lastBest : A.lastTime, tb); text(tb, rx + 170, ry + 152, 22, ac, 0, F_MONO, 0.5f);
    text("ORB", rx + 314, ry + 140, 9, C_DIM2, 0, F_SMALL, 1.4f); text(TextFormat("%d/%d", A.lastOrbs, A.lastOrbTotal), rx + 314, ry + 152, 22, C_WHITE, 0, F_MONO, 0.5f);
    rect(rx + 26, ry + 196, rw - 52, 1, colA(C_WHITE, 0.10f));
    // medal hints row
    text("SYARAT PERINGKAT", rx + 26, ry + 208, 9, C_DIM2, 0, F_SMALL, 1.2f);
    const char* req[4] = { "S  <= 86% PAR", "A  <= 100% PAR", "B  <= 128% PAR", "C  FINISH" };
    for (int i = 0; i < 4; i++) {
        drawMedal(rx + 46 + i * 118, ry + 256, 16, i, 1.0f);
        text(req[i], rx + 70 + i * 118, ry + 248, 9, (i == A.lastRank) ? C_WHITE : C_DIM2, 0, F_SMALL, 0.6f);
    }
    // buttons
    const char* btns[3] = { "TRIAL BERIKUTNYA", "ULANGI", "MENU" };
    float bw = (rw - 52 - 2 * 12) / 3.0f, by = ry + rh - 86, bh = 54;
    for (int i = 0; i < 3; i++) {
        float bx = rx + 26 + i * (bw + 12);
        bool sel = A.resSel == i, hov = hoverV(bx, by, bw, bh);
        if (i == 0) rrect(bx, by, bw, bh, 10, sel ? C_CORAL : colA(C_CORAL, 0.82f));
        else { rrect(bx, by, bw, bh, 10, colA(C_WHITE, sel ? 0.14f : 0.07f)); rrectL(bx, by, bw, bh, 10, 1.2f, colA(C_WHITE, 0.22f)); }
        text(btns[i], bx + bw * 0.5f, by + 16, 13, i == 0 ? C_INK : C_WHITE, 1, F_BOLD, 1.4f);
        if (clickV(bx, by, bw, bh)) { A.resSel = i; audio::play(audio::S_UI_SELECT, 0.9f); goto res_confirm; }
    }
    if (leftPressed()) { A.resSel = (A.resSel + 2) % 3; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (rightPressed()) { A.resSel = (A.resSel + 1) % 3; audio::play(audio::S_UI_MOVE, 0.6f); }
    if (confirmPressed()) { audio::play(audio::S_UI_SELECT, 0.9f); goto res_confirm; }
    goto res_done;
res_confirm:
    audio::play(audio::S_UI_SELECT, 0.9f);
    if (A.resSel == 0) { int nxt = (A.lastLevel + 1) % 8; A.curLevel = nxt; A.fadeTarget = SCR_LOADING; }
    else if (A.resSel == 1) { A.curLevel = A.lastLevel; A.fadeTarget = SCR_LOADING; }
    else A.fadeTarget = SCR_MENU;
res_done:
    text("A/D  PILIH   /   ENTER  KONFIRMASI", W * 0.5f, H - 52, 10, C_DIM2, 1, F_SMALL, 1.3f);
    drawFade(A);
    drawFps(A);
}

void drawToast(AppState& A) { (void)A; }

// ---------------------------------------------------------------- touch controls
struct TouchState {
    int joyId = -1; Vector2 joyBase = { 0, 0 }, joyPos = { 0, 0 };
    int lookId = -1; Vector2 lookLast = { 0, 0 };
    int jumpId = -1, slideId = -1;
    bool jumpDown = false, slideDown = false, resetDown = false, pauseDown = false;
    bool jumpWas = false, slideWas = false;
};
static TouchState gT;

void resetTouch() { gT = TouchState(); }

static bool inCircle(Vector2 p, float cx, float cy, float r) { float dx = p.x - cx, dy = p.y - cy; return dx * dx + dy * dy <= r * r; }

void touchFrame(AppState& A, TouchCtl& t, bool playing) {
    float S_ = S(); float W = GetScreenWidth() / S_, H = 720.0f;
    t.lookX = t.lookY = 0; t.jump = t.slide = t.reset = t.pause = false;
    t.moveX = t.moveZ = 0;
    int tc = GetTouchPointCount();
    Vector2 jb = { 108.0f, H - 108.0f }, jr = { 62.0f, 62.0f };
    Vector2 bJump = { W - 104.0f, H - 110.0f }, bSlide = { W - 196.0f, H - 190.0f };
    float rJump = 52.0f, rSlide = 40.0f;
    bool jumpNow = false, slideNow = false;
    bool haveJoy = false;
    for (int i = 0; i < tc; i++) {
        Vector2 raw = GetTouchPosition(i); Vector2 p = { raw.x / S_, raw.y / S_ };
        int id = GetTouchPointId(i);
        (void)id;
        if (!playing) continue;
        // reset button (top right under pause)
        if (inCircle(p, W - 64.0f, 112.0f, 26.0f)) { t.reset = true; continue; }
        if (inCircle(p, W - 64.0f, 44.0f, 26.0f)) { t.pause = true; continue; }
        if (id == gT.jumpId) { jumpNow = true; continue; }
        if (id == gT.slideId) { slideNow = true; continue; }
        if (id == gT.lookId) {
            Vector2 d = { p.x - gT.lookLast.x, p.y - gT.lookLast.y };
            gT.lookLast = p;
            t.lookX += d.x * 0.0042f * A.set.sens;
            t.lookY -= d.y * 0.0042f * A.set.sens * (A.set.invertY ? -1.0f : 1.0f);
            continue;
        }
        if (id == gT.joyId) {
            gT.joyPos = p;
            float dx = p.x - gT.joyBase.x, dy = p.y - gT.joyBase.y;
            float m = sqrtf(dx * dx + dy * dy);
            if (m > 70.0f) { dx *= 70.0f / m; dy *= 70.0f / m; gT.joyPos = Vector2{ gT.joyBase.x + dx, gT.joyBase.y + dy }; }
            t.moveX = clampf(dx / 56.0f, -1, 1); t.moveZ = clampf(-dy / 56.0f, -1, 1);
            haveJoy = true;
            continue;
        }
        // new touch: check buttons first
        if (inCircle(p, bJump.x, bJump.y, rJump)) { gT.jumpId = id; jumpNow = true; continue; }
        if (inCircle(p, bSlide.x, bSlide.y, rSlide)) { gT.slideId = id; slideNow = true; continue; }
        if (p.x < W * 0.42f && p.y > H * 0.32f) { gT.joyId = id; gT.joyBase = p; gT.joyPos = p; haveJoy = true; continue; }
        if (p.x >= W * 0.42f) { gT.lookId = id; gT.lookLast = p; continue; }
    }
    bool jumpHeld = false, slideHeld = false;
    for (int i = 0; i < tc; i++) {
        int id = GetTouchPointId(i);
        if (gT.jumpId == id) jumpHeld = true;
        if (gT.slideId == id) slideHeld = true;
    }
    if (!jumpHeld) { if (gT.jumpId >= 0) gT.jumpId = -1; }
    if (!slideHeld) { if (gT.slideId >= 0) gT.slideId = -1; }
    if (gT.joyId >= 0 && !haveJoy) { gT.joyId = -1; }
    if (gT.joyId < 0) { gT.joyBase = jb; gT.joyPos = jb; }
    // look finger gone?
    if (gT.lookId >= 0) {
        bool still = false;
        for (int i = 0; i < tc; i++) if (GetTouchPointId(i) == gT.lookId) still = true;
        if (!still) gT.lookId = -1;
    }
    t.jump = jumpNow && !gT.jumpWas; t.jumpHeld = jumpHeld;
    t.slide = slideNow && !gT.slideWas; t.slideHeld = slideHeld;
    gT.jumpWas = jumpHeld; gT.slideWas = slideHeld;
    gT.jumpDown = jumpNow; gT.slideDown = slideNow;
    (void)jr;
}

void drawTouchCtl(AppState& A, const TouchCtl& t) {
    float S_ = S(); float W = GetScreenWidth() / S_, H = 720.0f;
    bool joy = gT.joyId >= 0;
    Vector2 jb = gT.joyBase, jp = gT.joyPos;
    circleL(jb.x, jb.y, 62, 3, colA(C_WHITE, joy ? 0.35f : 0.18f));
    circleF(jb.x, jb.y, 4, colA(C_WHITE, 0.35f));
    circleF(jp.x, jp.y, 28, colA(C_WHITE, joy ? 0.32f : 0.16f));
    circleL(jp.x, jp.y, 28, 2.0f, colA(C_WHITE, joy ? 0.7f : 0.35f));
    // jump button
    Vector2 bJump = { W - 104.0f, H - 110.0f }, bSlide = { W - 196.0f, H - 190.0f };
    circleF(bJump.x, bJump.y, 52, colA(C_INK, 0.42f));
    circleL(bJump.x, bJump.y, 52, 2.4f, colA(t.jumpHeld ? C_CYAN : C_WHITE, 0.75f));
    text("LOMPAT", bJump.x, bJump.y - 11, 12, C_WHITE, 1, F_BOLD, 1.2f);
    circleF(bSlide.x, bSlide.y, 40, colA(C_INK, 0.42f));
    circleL(bSlide.x, bSlide.y, 40, 2.2f, colA(t.slideHeld ? C_CORAL : C_WHITE, 0.75f));
    text("SLIDE", bSlide.x, bSlide.y - 9, 11, C_WHITE, 1, F_BOLD, 1.0f);
    // pause & reset
    circleF(W - 64, 44, 22, colA(C_INK, 0.5f));
    rect(W - 71, 36, 5, 16, C_WHITE); rect(W - 64, 36, 5, 16, C_WHITE);
    circleF(W - 64, 112, 22, colA(C_INK, 0.5f));
    text("R", W - 64, 101, 20, C_WHITE, 1, F_DISP);
}

} // namespace ui
