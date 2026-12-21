// PARKOUR//ZERO v3 — shared app state (screens, settings, progress)
#pragma once
#include "core.h"
#include "player.h"

struct Settings {
    float music = 0.70f, sfx = 0.85f, sens = 1.0f;
    int quality = 1;       // 0 hemat / 1 seimbang / 2 ultra
    int scaleMode = 0;     // 0 auto / 1 60% / 2 75% / 3 100%
    bool invertY = false;
    int touchMode = 0;     // 0 auto / 1 on / 2 off
    bool showFps = true;
};

struct LevelResult { float best = -1.0f; int orbs = 0; };

enum ScreenId { SCR_MENU = 0, SCR_LEVELS, SCR_SETTINGS, SCR_HOWTO, SCR_LOADING, SCR_PLAY, SCR_PAUSE, SCR_RESULT };

struct AppState {
    int screen = SCR_MENU;
    float t = 0.0f;            // seconds in current screen
    float time = 0.0f;         // global seconds
    int menuSel = 0;           // 0 mulai, 1 trial, 2 pengaturan, 3 cara main
    int menuPreview = 2;       // featured trial index
    int lvlSel = 0;
    int setSel = 0;
    int pauseSel = 0;
    int resSel = 0;
    int howPage = 0;
    int curLevel = 0;
    Settings set;
    LevelResult res[8];
    int unlockedLevels = 8;
    bool touchUI = false;
    bool showFps = true;
    float fps = 60.0f;
    // fades
    float fade = 0.0f;         // 1 = full black
    int fadeDir = 0;           // +1 out (to black), -1 in
    int fadeTarget = -1;
    float fadeSpeed = 4.2f;
    // result
    float lastTime = 0.0f, lastBest = -1.0f, lastPar = 40.0f;
    int lastRank = 2, lastOrbs = 0, lastOrbTotal = 0, lastLevel = 0;
    bool lastNewBest = false;
    // toast
    char toast[64] = "";
    float toastT = 0.0f;
    float playTime = 0.0f;
    bool resultSaved = false;
};

extern AppState gApp;
int levelOrbTotal(int idx);
void fmtTime(float t, char* out, int n = 16);
