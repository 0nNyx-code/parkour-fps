#include "audio.h"

namespace audio {
static Sound sSfx[S_COUNT];
static bool sLoaded[S_COUNT];
static Music sMusic[2];
static bool sMusicLoaded[2];
static int sCur = -1;
static bool sInit = false;
static bool sDevice = false;
static float sMusicVol = 0.8f, sSfxVol = 0.85f;
static float sPitchBack[S_COUNT];

static const char* SFX_FILES[S_COUNT] = {
    "assets/audio/ui_move.ogg", "assets/audio/ui_select.ogg", "assets/audio/ui_back.ogg",
    "assets/audio/jump.ogg", "assets/audio/djump.ogg", "assets/audio/land.ogg", "assets/audio/hard.ogg",
    "assets/audio/slide.ogg", "assets/audio/wall.ogg", "assets/audio/walljump.ogg",
    "assets/audio/orb.ogg", "assets/audio/check.ogg", "assets/audio/finish.ogg", "assets/audio/rank.ogg",
    "assets/audio/fall.ogg", "assets/audio/boost.ogg", "assets/audio/pad.ogg", "assets/audio/laser.ogg",
    "assets/audio/mantle.ogg", "assets/audio/deny.ogg"
};
static const char* MUSIC_FILES[2] = { "assets/audio/music_menu.ogg", "assets/audio/music_run.ogg" };

void init() {
    for (int i = 0; i < S_COUNT; i++) { sLoaded[i] = false; sPitchBack[i] = 1.0f; }
    sMusicLoaded[0] = sMusicLoaded[1] = false;
    if (!IsAudioDeviceReady()) InitAudioDevice();
    sDevice = IsAudioDeviceReady();
    if (!sDevice) { TraceLog(LOG_WARNING, "audio: no audio device"); sInit = true; return; }
    for (int i = 0; i < S_COUNT; i++) {
        if (FileExists(SFX_FILES[i])) {
            sSfx[i] = LoadSound(SFX_FILES[i]);
            sLoaded[i] = sSfx[i].frameCount > 0;
        }
    }
    for (int i = 0; i < 2; i++) {
        if (FileExists(MUSIC_FILES[i])) {
            sMusic[i] = LoadMusicStream(MUSIC_FILES[i]);
            sMusicLoaded[i] = sMusic[i].frameCount > 0;
            if (sMusicLoaded[i]) sMusic[i].looping = true;
        }
    }
    sInit = true;
}

void shutdown() {
    if (!sInit) return;
    if (sDevice) {
        for (int i = 0; i < S_COUNT; i++) if (sLoaded[i]) UnloadSound(sSfx[i]);
        for (int i = 0; i < 2; i++) if (sMusicLoaded[i]) UnloadMusicStream(sMusic[i]);
    }
    sInit = false;
}

void setVolumes(float m, float s) { sMusicVol = clampf(m, 0, 1); sSfxVol = clampf(s, 0, 1); }

void update() {
    if (!sInit || !sDevice) return;
    if (sCur >= 0 && sMusicLoaded[sCur]) {
        UpdateMusicStream(sMusic[sCur]);
        SetMusicVolume(sMusic[sCur], sMusicVol * 0.9f);
    }
}

void music(int track) {
    if (!sInit || !sDevice) { sCur = track; return; }
    if (track == sCur) return;
    if (sCur >= 0 && sMusicLoaded[sCur]) StopMusicStream(sMusic[sCur]);
    sCur = track;
    if (track >= 0 && track < 2 && sMusicLoaded[track]) {
        SetMusicVolume(sMusic[track], sMusicVol * 0.9f);
        PlayMusicStream(sMusic[track]);
    }
}

void play(Sfx s, float vol, float pitch) {
    if (!sInit || !sDevice || s < 0 || s >= S_COUNT) return;
    if (!sLoaded[s]) return;
    SetSoundVolume(sSfx[s], clampf(sSfxVol * vol, 0, 1));
    SetSoundPitch(sSfx[s], pitch);
    PlaySound(sSfx[s]);
    SetSoundPitch(sSfx[s], 1.0f);
}
bool ready() { return sInit && sDevice; }
}
