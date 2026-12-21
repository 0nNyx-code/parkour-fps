// PARKOUR//ZERO v3 — particles (additive billboards) + fx emitters
#pragma once
#include "core.h"

struct Fx {
    struct P {
        Vector3 pos, vel, col;
        float life = 1.0f, maxLife = 1.0f, s0 = 0.2f, s1 = 0.0f, drag = 1.0f, grav = 0.0f;
        int shape = 0;    // 0 soft disc, 1 streak, 2 ring
    };
    std::vector<P> parts;
    Rng rng{ 918273u };

    void clear() { parts.clear(); }
    void spawn(Vector3 pos, Vector3 vel, float life, float s0, float s1, Vector3 col, int shape = 0, float drag = 1.0f, float grav = 0.0f);
    void update(float dt);
    void build(float* out, int& outVerts, int& outCount, int maxCount, Vector3 camRight, Vector3 camUp);

    void orbBurst(Vector3 pos);
    void landPuff(Vector3 pos, float strength);
    void jumpPuff(Vector3 pos);
    void boostBurst(Vector3 pos, Vector3 dir, Vector3 col);
    void slideSpray(Vector3 pos, Vector3 vel);
    void wallSparks(Vector3 pos, Vector3 n, Vector3 col);
    void confetti(Vector3 pos);
    void speedDust(Vector3 pos, Vector3 vel, float speed01);
    void checkpointBurst(Vector3 pos, Vector3 col);
    void resetFlash(Vector3 pos, Vector3 col);
};
