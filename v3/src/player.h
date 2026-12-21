// PARKOUR//ZERO v3 — player controller (parkour FPS) + procedural viewmodel
#pragma once
#include "core.h"
#include "world.h"
#include "render.h"

struct InputState {
    float moveX = 0, moveZ = 0;     // -1..1
    float lookX = 0, lookY = 0;     // radians delta
    bool jump = false, jumpHeld = false;
    bool slide = false, slideHeld = false;
    bool reset = false;
};

enum class PState { Normal, Slide, WallRun, Mantle };
enum class PEv { Jump, DoubleJump, Land, HardLand, SlideStart, WallRunStart, WallJump, Mantle, Pad, Boost, Orb, Checkpoint, Finish, Respawn, Fall, Laser };

struct Player {
    Vector3 pos = { 0, 0, 0 };      // feet
    Vector3 vel = { 0, 0, 0 };
    float yaw = 0.0f, pitch = 0.0f;
    bool onGround = false;
    PState state = PState::Normal;
    // wall-run
    Vector3 wallN = { 0, 0, 0 }, wallT = { 0, 0, 1 };
    float wallTimer = 0, slideTimer = 0, mantleTimer = 0;
    float mantleDur = 0.30f;
    Vector3 mantleFrom = { 0, 0, 0 }, mantleTo = { 0, 0, 0 }, mantleDir = { 0, 0, 1 };
    float coyote = 0, jumpBuf = 0;
    int airJumps = 1;
    float height = 1.78f;
    bool slideQueued = false;
    // camera feel
    float curEye = 1.62f, landKick = 0, roll = 0, fovKick = 0, bobPhase = 0, bobAmt = 0, strafeRoll = 0;
    float speed01 = 0.0f, horizSpeed = 0.0f;
    float wallSide = 1.0f;
    float sinceJump = 9.0f, sinceWall = 9.0f, sinceSlide = 9.0f;
    int groundMover = -1;
    // run state
    float time = 0.0f;
    int orbs = 0;
    int checkpointIdx = -1;
    Vector3 checkpointPos = { 0, 0, 0 }; float checkpointYaw = 0;
    bool finished = false, dead = false;
    float respawnTimer = 0.0f;
    float flash = 0.0f; Vector3 flashCol = { 1, 1, 1 };
    int lastRank = 0;
    // events this frame
    static const int MAX_EV = 12;
    PEv ev[MAX_EV]; int evN = 0;
    void evPush(PEv e) { if (evN < MAX_EV) ev[evN++] = e; }
};

namespace player {
constexpr float GRAV = 26.0f, JUMP_V = 8.5f, DJUMP_V = 7.9f, RUN_SPEED = 10.6f, GROUND_ACCEL = 78.0f, AIR_ACCEL = 30.0f;
constexpr float FRICTION = 9.0f, WALLRUN_SPEED = 12.6f, WALLRUN_TIME = 1.8f, SLIDE_BOOST = 4.4f, SLIDE_MAX = 14.6f, SLIDE_MIN = 4.2f;
constexpr float STEP_UP = 0.42f, RADIUS = 0.32f, HEIGHT = 1.78f, SLIDE_HEIGHT = 0.98f, EYE = 1.62f, EYE_SLIDE = 0.86f;

void reset(Player& p, Vector3 pos, float yaw);
void update(Player& p, World& w, const InputState& in, float dt);
void computeView(Player& p, ViewInfo& v, float dt, float time, bool menuMode);
void buildViewModel(const Player& p, std::vector<Vert>& verts, std::vector<uint32_t>& idx, float time, float aspect);
int rankFor(float time, float par);
}
