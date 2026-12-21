#include "fx.h"

static const int MAX_PARTS = 1400;

void Fx::spawn(Vector3 pos, Vector3 vel, float life, float s0, float s1, Vector3 col, int shape, float drag, float grav) {
    if ((int)parts.size() >= MAX_PARTS) return;
    P p; p.pos = pos; p.vel = vel; p.life = life; p.maxLife = life; p.s0 = s0; p.s1 = s1; p.col = col; p.shape = shape; p.drag = drag; p.grav = grav;
    parts.push_back(p);
}

void Fx::update(float dt) {
    for (size_t i = 0; i < parts.size();) {
        P& p = parts[i];
        p.life -= dt;
        if (p.life <= 0.0f) { parts[i] = parts.back(); parts.pop_back(); continue; }
        float d = expf(-p.drag * dt);
        p.vel.x *= d; p.vel.y *= d; p.vel.z *= d;
        p.vel.y -= p.grav * dt;
        p.pos.x += p.vel.x * dt; p.pos.y += p.vel.y * dt; p.pos.z += p.vel.z * dt;
        i++;
    }
}

void Fx::build(float* out, int& outVerts, int& outCount, int maxCount, Vector3 camRight, Vector3 camUp) {
    int n = 0, v = 0;
    for (auto& p : parts) {
        if (n >= maxCount) break;
        float t = clampf(p.life / p.maxLife, 0.0f, 1.0f);
        float size = lerpf(p.s1, p.s0, t);
        Vector3 r = Vector3Scale(camRight, size), u = Vector3Scale(camUp, size);
        Vector3 c = p.col;
        // fade in fast (first 12%) then out
        float fade = smooth01(clampf((1.0f - t) * 5.0f, 0.0f, 1.0f)) * smooth01(clampf(t * 3.2f, 0.0f, 1.0f));
        float a = p.shape == 1 ? fade : fade;
        float* o = out + (size_t)v * 10;
        auto put = [&](int k, Vector3 corner, float uu, float vv) {
            float* q = o + (size_t)k * 10;
            q[0] = corner.x; q[1] = corner.y; q[2] = corner.z;
            q[3] = c.x; q[4] = c.y; q[5] = c.z; q[6] = a;
            q[7] = uu; q[8] = vv; q[9] = (float)p.shape;
        };
        put(0, Vector3Subtract(Vector3Subtract(p.pos, r), u), 0, 0);
        put(1, Vector3Subtract(Vector3Add(p.pos, r), u), 1, 0);
        put(2, Vector3Add(Vector3Add(p.pos, r), u), 1, 1);
        put(3, Vector3Add(Vector3Subtract(p.pos, r), u), 0, 1);
        v += 4; n++;
    }
    outVerts = v; outCount = n;
}

void Fx::orbBurst(Vector3 pos) {
    for (int i = 0; i < 22; i++) {
        float a = rng.r(0, 6.2831f), e = rng.r(-0.4f, 1.0f);
        Vector3 d = { cosf(a) * cosf(e), sinf(e), sinf(a) * cosf(e) };
        Vector3 col = i % 3 == 0 ? Vector3{ 1.0f, 0.95f, 0.7f } : Vector3{ 1.0f, 0.78f, 0.25f };
        spawn(Vector3Add(pos, Vector3Scale(d, 0.15f)), Vector3Scale(d, rng.r(2.2f, 5.4f)), rng.r(0.35f, 0.65f), rng.r(0.07f, 0.14f), 0.0f, col, i % 4 == 0 ? 1 : 0, 3.0f, 3.5f);
    }
    spawn(pos, { 0, 0, 0 }, 0.34f, 0.9f, 0.25f, { 1.0f, 0.85f, 0.4f }, 2, 0.0f, 0.0f);
}

void Fx::landPuff(Vector3 pos, float strength) {
    int n = (int)clampf(4.0f + strength * 5.0f, 4.0f, 16.0f);
    for (int i = 0; i < n; i++) {
        float a = rng.r(0, 6.2831f);
        Vector3 d = { cosf(a), 0.12f, sinf(a) };
        spawn(Vector3Add(pos, Vector3{ cosf(a) * 0.25f, 0.08f, sinf(a) * 0.25f }), Vector3Scale(d, rng.r(1.2f, 3.2f) * (0.5f + strength * 0.5f)),
              rng.r(0.28f, 0.5f), rng.r(0.14f, 0.26f), 0.05f, { 0.75f, 0.85f, 1.0f }, 0, 3.2f, 0.5f);
    }
}

void Fx::jumpPuff(Vector3 pos) {
    for (int i = 0; i < 5; i++) {
        float a = rng.r(0, 6.2831f);
        spawn(Vector3Add(pos, Vector3{ cosf(a) * 0.2f, 0.05f, sinf(a) * 0.2f }), Vector3{ cosf(a) * 1.0f, 0.7f, sinf(a) * 1.0f },
              0.26f, 0.12f, 0.02f, { 0.8f, 0.9f, 1.0f }, 0, 2.6f, 0.0f);
    }
}

void Fx::boostBurst(Vector3 pos, Vector3 dir, Vector3 col) {
    for (int i = 0; i < 14; i++) {
        Vector3 side = { rng.r(-1.0f, 1.0f), rng.r(0.0f, 0.7f), rng.r(-1.0f, 1.0f) };
        spawn(Vector3Add(pos, Vector3Scale(side, 0.4f)), Vector3Add(Vector3Scale(dir, rng.r(4.0f, 9.0f)), Vector3Scale(side, 2.0f)),
              rng.r(0.22f, 0.42f), rng.r(0.10f, 0.2f), 0.02f, col, i % 2 ? 1 : 0, 2.2f, 0.0f);
    }
    spawn(pos, { 0, 0, 0 }, 0.28f, 1.1f, 0.3f, col, 2, 0, 0);
}

void Fx::slideSpray(Vector3 pos, Vector3 vel) {
    for (int i = 0; i < 2; i++) {
        float a = rng.r(0, 6.2831f);
        Vector3 side = { cosf(a), 0.0f, sinf(a) };
        spawn(Vector3Add(pos, Vector3{ side.x * 0.32f, 0.06f, side.z * 0.32f }),
              Vector3Subtract(Vector3Scale(vel, 0.25f), Vector3Scale(side, rng.r(1.0f, 2.4f))),
              rng.r(0.2f, 0.36f), rng.r(0.08f, 0.16f), 0.02f, { 0.85f, 0.93f, 1.0f }, 1, 2.8f, 1.0f);
    }
}

void Fx::wallSparks(Vector3 pos, Vector3 n, Vector3 col) {
    for (int i = 0; i < 2; i++) {
        Vector3 d = { rng.r(-1.0f, 1.0f), rng.r(-0.2f, 1.0f), rng.r(-1.0f, 1.0f) };
        spawn(pos, Vector3Add(Vector3Scale(n, rng.r(0.8f, 2.2f)), d), rng.r(0.15f, 0.3f), 0.06f, 0.0f, col, 1, 2.0f, 1.0f);
    }
}

void Fx::confetti(Vector3 pos) {
    for (int i = 0; i < 90; i++) {
        float a = rng.r(0, 6.2831f);
        Vector3 d = { cosf(a) * rng.r(0.5f, 3.0f), rng.r(4.0f, 9.5f), sinf(a) * rng.r(0.5f, 3.0f) };
        Vector3 col = i % 4 == 0 ? Vector3{ 0.2f, 0.85f, 1.0f } : (i % 4 == 1 ? Vector3{ 1.0f, 0.35f, 0.3f } : (i % 4 == 2 ? Vector3{ 0.72f, 0.94f, 0.3f } : Vector3{ 1.0f, 0.8f, 0.25f }));
        spawn(Vector3Add(pos, Vector3{ rng.r(-1.5f, 1.5f), rng.r(0.0f, 1.2f), rng.r(-1.5f, 1.5f) }), d, rng.r(1.0f, 2.2f), rng.r(0.06f, 0.13f), 0.03f, col, 0, 0.7f, 7.0f);
    }
}

void Fx::speedDust(Vector3 pos, Vector3 vel, float speed01) {
    if (speed01 < 0.25f) return;
    if (rng.f() > speed01 * 0.75f) return;
    Vector3 side = { rng.r(-1.4f, 1.4f), rng.r(-0.5f, 0.9f), rng.r(-1.4f, 1.4f) };
    spawn(Vector3Add(pos, side), Vector3Scale(vel, -0.1f), rng.r(0.25f, 0.45f), rng.r(0.05f, 0.10f), 0.0f, { 0.85f, 0.95f, 1.0f }, 1, 1.6f, 0.0f);
}

void Fx::checkpointBurst(Vector3 pos, Vector3 col) {
    for (int i = 0; i < 16; i++) {
        float a = (float)i / 16.0f * 6.2831f;
        Vector3 d = { cosf(a), 0.25f, sinf(a) };
        spawn(Vector3Add(pos, Vector3{ 0, 1.0f, 0 }), Vector3Scale(d, rng.r(2.0f, 4.0f)), rng.r(0.35f, 0.6f), 0.1f, 0.0f, col, 1, 2.4f, 0.5f);
    }
    spawn(Vector3Add(pos, Vector3{ 0, 1.2f, 0 }), { 0, 0, 0 }, 0.35f, 1.3f, 0.4f, col, 2, 0, 0);
}

void Fx::resetFlash(Vector3 pos, Vector3 col) {
    for (int i = 0; i < 12; i++) {
        float a = rng.r(0, 6.2831f);
        spawn(Vector3Add(pos, Vector3{ 0, 1.0f, 0 }), Vector3{ cosf(a) * 2.0f, rng.r(0.5f, 2.5f), sinf(a) * 2.0f }, 0.4f, 0.2f, 0.0f, col, 0, 2.0f, 0.0f);
    }
}
