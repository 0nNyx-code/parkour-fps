// PARKOUR//ZERO v3 — audio: procedural ogg music + sfx (raylib streams)
#pragma once
#include "core.h"

namespace audio {
enum Sfx {
    S_UI_MOVE = 0, S_UI_SELECT, S_UI_BACK, S_JUMP, S_DJUMP, S_LAND, S_HARD, S_SLIDE, S_WALL, S_WALLJUMP,
    S_ORB, S_CHECK, S_FINISH, S_RANK, S_FALL, S_BOOST, S_PAD, S_LASER, S_MANTLE, S_UI_DENY, S_COUNT
};
void init();
void shutdown();
void update();
void play(Sfx s, float vol = 1.0f, float pitch = 1.0f);
void music(int track);            // -1 stop, 0 menu, 1 run
void setVolumes(float musicV, float sfxV);
bool ready();
}
