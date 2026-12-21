// PARKOUR//ZERO v3 — UI: cinematic menu, level select, settings, HUD, touch controls, result
#pragma once
#include "app.h"
#include "world.h"

namespace ui {

enum FontId { F_DISP = 0, F_UI = 1, F_BOLD = 2, F_MONO = 3, F_SMALL = 4 };

void init();
void shutdown();

float S();
float VW();
float VH();

void text(const char* s, float x, float y, float size, Color c, int align = 0, int fontId = F_UI, float spacing = 0.0f);
float textW(const char* s, float size, int fontId = F_UI, float spacing = 0.0f);
Color colA(Color c, float a);

// render hologram sign texts of a world into w.signTex (1024x2048 atlas, 8 slots of 1024x256)
void renderSignAtlas(World& w);

// screens (draw between BeginDrawing/EndDrawing)
void drawMenu(AppState& A);
void drawLevels(AppState& A);
void drawSettings(AppState& A);
void drawHowTo(AppState& A);
void drawLoading(AppState& A);
void drawHUD(AppState& A, Player& p, World& w);
void drawPause(AppState& A);
void drawResult(AppState& A);
void drawToast(AppState& A);
void drawFade(AppState& A);
void drawScanlines();
void drawFps(AppState& A);

// touch gameplay controls (update + draw)
struct TouchCtl {
    float moveX = 0, moveZ = 0, lookX = 0, lookY = 0;
    bool jump = false, jumpHeld = false;
    bool slide = false, slideHeld = false;
    bool reset = false, pause = false;
};
void resetTouch();
void touchFrame(AppState& A, TouchCtl& t, bool playing);
void drawTouchCtl(AppState& A, const TouchCtl& t);

// nav helpers
bool upPressed(); bool downPressed(); bool leftPressed(); bool rightPressed();
bool confirmPressed(); bool backPressed();
}
