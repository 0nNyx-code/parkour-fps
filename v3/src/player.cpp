// PARKOUR//ZERO v3 — player controller + procedural first-person arms
#include "player.h"
#include <cmath>
#include <cstring>

using namespace player;

static inline float vdot2(float ax, float az, float bx, float bz) { return ax * bx + az * bz; }

void player::reset(Player& p, Vector3 pos, float yaw) {
    p.pos = pos; p.vel = { 0, 0, 0 }; p.yaw = yaw; p.pitch = 0.0f;
    p.onGround = false; p.state = PState::Normal;
    p.wallTimer = 0; p.slideTimer = 0; p.mantleTimer = 0;
    p.coyote = 0; p.jumpBuf = 0; p.airJumps = 1; p.height = HEIGHT;
    p.curEye = EYE; p.landKick = 0; p.roll = 0; p.fovKick = 88.0f; p.bobAmt = 0; p.bobPhase = 0; p.speed01 = 0; p.strafeRoll = 0;
    p.sinceJump = p.sinceWall = p.sinceSlide = 9.0f;
    p.groundMover = -1; p.finished = false; p.dead = false; p.respawnTimer = 0;
    p.checkpointIdx = -1; p.checkpointPos = pos; p.checkpointYaw = yaw;
    p.flash = 0; p.evN = 0; p.time = 0;
    p.wallN = { 0, 0, 0 }; p.wallT = { 0, 0, 1 }; p.wallSide = 1;
}

int player::rankFor(float time, float par) {
    if (time <= par * 0.86f) return 0;   // S
    if (time <= par) return 1;           // A
    if (time <= par * 1.28f) return 2;   // B
    return 3;                            // C
}

// ---------------------------------------------------------------- viewmodel helpers
namespace {
struct VB {
    std::vector<Vert>& V; std::vector<uint32_t>& I;
    void poly(Vector3* pts, int n, Vector3 nrm, Col col, MatId mat, uint8_t flags) {
        Vector3 cr = Vector3CrossProduct(Vector3Subtract(pts[1], pts[0]), Vector3Subtract(pts[2], pts[0]));
        if (Vector3DotProduct(cr, nrm) < 0) { for (int i = 0; i < n / 2; i++) std::swap(pts[1 + i], pts[n - 1 - i]); }
        uint32_t base = (uint32_t)V.size();
        for (int i = 0; i < n; i++) V.push_back(MakeVert(pts[i], nrm, col, mat, flags));
        for (int i = 1; i < n - 1; i++) { I.push_back(base); I.push_back(base + i); I.push_back(base + i + 1); }
    }
    void box(Vector3 c, Vector3 ax, Vector3 ay, Vector3 az, float hx, float hy, float hz, Col col, MatId mat, uint8_t flags = 0) {
        Vector3 p[8];
        for (int i = 0; i < 8; i++) {
            p[i] = c;
            p[i] = Vector3Add(p[i], Vector3Scale(ax, (i & 1 ? 1.f : -1.f) * hx));
            p[i] = Vector3Add(p[i], Vector3Scale(ay, (i & 2 ? 1.f : -1.f) * hy));
            p[i] = Vector3Add(p[i], Vector3Scale(az, (i & 4 ? 1.f : -1.f) * hz));
        }
        static const int F[6][4] = { {1,3,7,5},{0,4,6,2},{2,6,7,3},{0,1,5,4},{4,5,7,6},{0,2,3,1} };
        Vector3 nr[6] = { ax, Vector3Negate(ax), ay, Vector3Negate(ay), az, Vector3Negate(az) };
        float sh[6] = { 1.0f, 0.9f, 1.05f, 0.82f, 0.98f, 0.94f };
        for (int f = 0; f < 6; f++) {
            Vector3 q[4] = { p[F[f][0]], p[F[f][1]], p[F[f][2]], p[F[f][3]] };
            poly(q, 4, nr[f], Mul(col, sh[f]), mat, flags);
        }
    }
    // tapered 6-sided limb segment from a to b
    void limb(Vector3 a, Vector3 b, float ra, float rb, Col col, MatId mat, int sides = 6) {
        Vector3 d = Vector3Subtract(b, a); float len = Vector3Length(d); if (len < 1e-4f) return;
        d = Vector3Scale(d, 1.0f / len);
        Vector3 up = fabsf(d.y) > 0.9f ? Vector3{ 1, 0, 0 } : Vector3{ 0, 1, 0 };
        Vector3 u = Vector3Normalize(Vector3CrossProduct(d, up));
        Vector3 v = Vector3CrossProduct(d, u);
        for (int i = 0; i < sides; i++) {
            float a0 = (float)i / sides * 2 * PI, a1 = (float)(i + 1) / sides * 2 * PI;
            Vector3 n0 = Vector3Add(Vector3Scale(u, cosf(a0)), Vector3Scale(v, sinf(a0)));
            Vector3 n1 = Vector3Add(Vector3Scale(u, cosf(a1)), Vector3Scale(v, sinf(a1)));
            Vector3 p00 = Vector3Add(a, Vector3Scale(n0, ra)), p01 = Vector3Add(a, Vector3Scale(n1, ra));
            Vector3 p10 = Vector3Add(b, Vector3Scale(n0, rb)), p11 = Vector3Add(b, Vector3Scale(n1, rb));
            Vector3 q[4] = { p00, p01, p11, p10 };
            poly(q, 4, Vector3Normalize(Vector3Add(n0, n1)), col, mat, 0);
        }
    }
};
}

// ---------------------------------------------------------------- bob-authored gauntlet viewmodel
namespace {
struct GaugeMesh { std::vector<Vert> v; std::vector<uint32_t> idx; bool ok = false; };
static GaugeMesh gGm; static bool gGmTried = false;
static void gmLoad() {
    if (gGmTried) return; gGmTried = true;
    int sz = 0;
    unsigned char* d = LoadFileData("assets/models/gauntlet.pzmesh", &sz);
    if (!d) return;
    if (sz < 12 || memcmp(d, "PZM1", 4) != 0) { UnloadFileData(d); return; }
    uint32_t nv = 0, ni = 0; memcpy(&nv, d + 4, 4); memcpy(&ni, d + 8, 4);
    if (nv && ni && (size_t)sz >= 12 + (size_t)nv * 32 + (size_t)ni * 4) {
        gGm.v.resize(nv); memcpy(gGm.v.data(), d + 12, (size_t)nv * 32);
        gGm.idx.resize(ni); memcpy(gGm.idx.data(), d + 12 + (size_t)nv * 32, (size_t)ni * 4);
        gGm.ok = true;
    }
    UnloadFileData(d);
}

// emits the gauntlet mesh into camera space: fist lands at handPos, rotated by (pitch, yaw, roll) degrees
static void gmEmit(std::vector<Vert>& outV, std::vector<uint32_t>& outI, float side, Vector3 handPos, float rollDeg, float yawDeg, float pitchDeg, float scale) {
    if (!gGm.ok) return;
    const float pivotY = -0.09f, pivotZ = -0.09f;      // fist centre after the (x, y, -z) mapping
    float r = rollDeg * DEG2RAD, yw = yawDeg * DEG2RAD, pt = pitchDeg * DEG2RAD;
    float cr = cosf(r), sr = sinf(r), cy = cosf(yw), sy = sinf(yw), cp = cosf(pt), sp = sinf(pt);
    uint32_t base = (uint32_t)outV.size();
    float sx = side > 0 ? -1.0f : 1.0f;                 // right arm uses the flipped mesh (thumb inward)
    for (const Vert& in : gGm.v) {
        // 1) gltf local -> camera aligned: (x*sx, y, -z)  (arm now points to -Z)
        float x = in.x * sx, y = in.y, z = -in.z;
        float nx = in.nx / 127.0f * sx, ny = in.ny / 127.0f, nz = -in.nz / 127.0f;
        // rotate about the fist pivot: roll(Z) -> pitch(X) -> yaw(Y)
        y -= pivotY; z -= pivotZ;
        float x1 = x * cr - y * sr, y1 = x * sr + y * cr, z1 = z;
        float y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp, x2 = x1;
        float x3 = x2 * cy + z2 * sy, z3 = -x2 * sy + z2 * cy, y3 = y2;
        x3 *= scale; y3 *= scale; z3 *= scale;
        x3 += handPos.x; y3 += handPos.y + pivotY * scale; z3 += handPos.z + pivotZ * scale;
        // normals (rotate only)
        float mx1 = nx * cr - ny * sr, my1 = nx * sr + ny * cr;
        float my2 = my1 * cp - nz * sp, mz2 = my1 * sp + nz * cp;
        float mx3 = mx1 * cy + mz2 * sy, mz3 = -mx1 * sy + mz2 * cy;
        Vert o = in;
        o.x = x3; o.y = y3; o.z = z3;
        Vector3 nn = Vector3Normalize(Vector3{ mx3, my2, mz3 });
        o.nx = (int8_t)lroundf(clampf(nn.x, -1, 1) * 127.0f);
        o.ny = (int8_t)lroundf(clampf(nn.y, -1, 1) * 127.0f);
        o.nz = (int8_t)lroundf(clampf(nn.z, -1, 1) * 127.0f);
        outV.push_back(o);
    }
    for (uint32_t i : gGm.idx) outI.push_back(base + i);
}
} // namespace

void player::buildViewModel(const Player& p, std::vector<Vert>& verts, std::vector<uint32_t>& idx, float time, float aspect) {
    verts.clear(); idx.clear();
    VB b{ verts, idx };
    Col sleeve = Hex(0x1A2230), sleeve2 = Hex(0x263344), glove = Hex(0xE4ECF4), gloveDark = Hex(0x121821), palm = Hex(0x2E3B4D), neon = Hex(0x2AD8F5);
    float t = time;
    float bobX = cosf(p.bobPhase) * 0.018f * p.bobAmt;
    float bobY = sinf(p.bobPhase * 2.0f) * 0.022f * p.bobAmt;
    float pump = sinf(p.bobPhase) * 0.035f * p.bobAmt;
    float breath = sinf(t * 1.6f) * 0.006f;
    float airLift = p.onGround ? 0.0f : (clampf(-p.vel.y * 0.01f, -0.03f, 0.03f) + 0.015f);
    float slide = (p.state == PState::Slide) ? 1.0f : 0.0f;
    float wall = (p.state == PState::WallRun) ? 1.0f : 0.0f;
    float mantle = (p.state == PState::Mantle) ? 1.0f : 0.0f;
    float sw = clampf(p.slideTimer * 9.0f, 0, 1) * slide;
    float ww = clampf(p.wallTimer * 9.0f, 0, 1) * wall;
    float mw = clampf(p.mantleTimer / 0.10f, 0, 1) * mantle;

    gmLoad();
    if (gGm.ok) {
        auto pose = [&](float side) {
            Vector3 hp;
            float roll, yawd, pitch;
            if (side > 0) { hp = { 0.290f + bobX * 1.5f, -0.180f + bobY * 0.9f + breath * 1.2f + airLift, -0.50f + pump * 1.7f }; roll = 18.0f; yawd = -10.0f; pitch = 4.0f; }
            else { hp = { -0.305f + bobX * 1.5f, -0.210f + bobY * 0.9f - breath * 1.2f + airLift, -0.47f - pump * 1.5f }; roll = -18.0f; yawd = 10.0f; pitch = 4.0f; }
            hp = Vector3Add(hp, Vector3Scale(Vector3{ 0.025f * side, -0.055f, 0.11f }, sw));
            roll += 22.0f * sw * side; yawd -= 10.0f * sw * side;
            if (ww > 0.01f) {
                bool onSide = (side * p.wallSide) > 0.0f;
                if (onSide) { hp = Vector3Add(hp, Vector3Scale(Vector3{ 0.15f * side, 0.15f, -0.07f }, ww)); roll += 18.0f * ww * side; yawd -= 8.0f * ww * side; }
                else { hp = Vector3Add(hp, Vector3Scale(Vector3{ -0.05f * side, 0.08f, 0.01f }, ww)); roll -= 8.0f * ww * side; }
            }
            if (mw > 0.01f) { hp = Vector3Add(hp, Vector3Scale(Vector3{ -0.03f * side, 0.16f, -0.07f }, mw)); roll -= 8.0f * mw * side; pitch += 10.0f * mw; }
            gmEmit(verts, idx, side, hp, roll, yawd, pitch, 1.06f);
        };
        pose(+1.0f); pose(-1.0f);
        (void)aspect;
        return;
    }

    auto arm = [&](float side, Vector3 shoulder, Vector3 elbow, Vector3 hand, float sway) {
        // pose offsets: sway, slide, wallrun, mantle
        Vector3 off{ bobX * 1.4f, bobY * 1.6f + sway * breath + airLift, sway * pump };
        elbow = Vector3Add(elbow, off); hand = Vector3Add(hand, off);
        hand = Vector3Add(hand, Vector3Scale(Vector3{ 0.03f, -0.11f, 0.12f }, sw));
        elbow = Vector3Add(elbow, Vector3Scale(Vector3{ 0.02f, -0.07f, 0.06f }, sw));
        if (wall > 0.01f) {
            bool wallOnThisSide = (side * p.wallSide) > 0.0f;
            if (wallOnThisSide) { hand = Vector3Add(hand, Vector3Scale(Vector3{ 0.22f * side, 0.24f, -0.16f }, ww)); elbow = Vector3Add(elbow, Vector3Scale(Vector3{ 0.08f * side, 0.12f, -0.05f }, ww)); }
            else { hand = Vector3Add(hand, Vector3Scale(Vector3{ -0.10f * side, 0.14f, 0.02f }, ww)); elbow = Vector3Add(elbow, Vector3Scale(Vector3{ -0.05f * side, 0.07f, 0.0f }, ww)); }
        }
        if (mantle > 0.01f) { hand = Vector3Add(hand, Vector3Scale(Vector3{ -0.06f * side, 0.30f, -0.14f }, mw)); elbow = Vector3Add(elbow, Vector3Scale(Vector3{ -0.02f * side, 0.13f, -0.05f }, mw)); }
        Vector3 fdir = Vector3Subtract(hand, elbow);
        float flen = Vector3Length(fdir);
        if (flen < 1e-4f) return;
        fdir = Vector3Scale(fdir, 1.0f / flen);
        Vector3 up = { 0, 1, 0 };
        Vector3 ax = Vector3Normalize(Vector3CrossProduct(up, fdir));   // horizontal side axis
        if (Vector3Length(ax) < 0.2f) ax = Vector3{ 1, 0, 0 };
        Vector3 ay = Vector3CrossProduct(fdir, ax);
        // upper sleeve (elbow -> wrist): thick forearm
        Vector3 mid = Vector3Add(elbow, Vector3Scale(fdir, flen * 0.50f));
        b.box(mid, fdir, ay, ax, flen * 0.50f, 0.062f, 0.058f, sleeve, M_CLOTH, 0);
        // tapered forearm segment in suit white near the wrist
        Vector3 mid2 = Vector3Add(elbow, Vector3Scale(fdir, flen * 0.80f));
        b.box(mid2, fdir, ay, ax, flen * 0.20f, 0.052f, 0.048f, glove, M_SUIT, 0);
        // neon cuff ring
        Vector3 cuff = Vector3Add(elbow, Vector3Scale(fdir, flen * 0.66f));
        b.box(cuff, fdir, ay, ax, 0.020f, 0.068f, 0.064f, neon, M_NEON, VF_PULSE);
        // shoulder pad accent
        Vector3 padc = Vector3Add(elbow, Vector3Scale(fdir, -0.04f));
        b.box(padc, fdir, ay, ax, 0.07f, 0.070f, 0.066f, sleeve2, M_CLOTH, 0);
        // hand (glove): palm box slightly longer along fdir
        Vector3 handC = Vector3Add(hand, Vector3Scale(fdir, 0.03f));
        b.box(handC, fdir, ay, ax, 0.085f, 0.040f, 0.060f, glove, M_SUIT, 0);
        // dark palm underside
        Vector3 palmC = Vector3Add(handC, Vector3Scale(ay, -0.030f));
        b.box(palmC, fdir, ay, ax, 0.070f, 0.016f, 0.050f, palm, M_RUBBER, 0);
        // knuckle guard (dark strip at the fingertips)
        Vector3 knuck = Vector3Add(handC, Vector3Add(Vector3Scale(fdir, 0.075f), Vector3Scale(ay, 0.010f)));
        b.box(knuck, fdir, ay, ax, 0.020f, 0.036f, 0.056f, gloveDark, M_RUBBER, 0);
        // thumb on the inner side (toward screen center)
        Vector3 th = Vector3Add(handC, Vector3Add(Vector3Scale(ax, -side * 0.072f), Vector3Scale(fdir, -0.010f)));
        b.box(th, fdir, ay, ax, 0.052f, 0.026f, 0.026f, glove, M_SUIT, 0);
        (void)shoulder;
    };
    // right arm (dominant) and left arm (lower, slightly behind)
    arm(+1.0f, { 0.46f, -0.56f, 0.10f }, { 0.375f + bobX, -0.345f + bobY * 1.2f - slide * 0.06f, -0.17f + pump }, { 0.235f, -0.205f + airLift + breath, -0.47f + pump * 1.5f }, 1.0f);
    arm(-1.0f, { -0.46f, -0.58f, 0.10f }, { -0.385f + bobX, -0.375f + bobY * 1.2f - slide * 0.07f, -0.15f - pump }, { -0.255f, -0.255f + airLift - breath, -0.44f - pump * 1.3f }, -1.0f);
    (void)aspect;
}

// ---------------------------------------------------------------- physics
namespace {
std::vector<int> gList;
}

void player::update(Player& p, World& w, const InputState& in, float dt) {
    dt = clampf(dt, 0.0f, 0.033f);
    p.evN = 0;
    p.time += dt; p.sinceJump += dt; p.sinceWall += dt; p.sinceSlide += dt;
    float wdt = dt;

    // ---- respawn handling
    if (p.dead) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0.0f) {
            p.pos = p.checkpointPos; p.vel = { 0, 0, 0 }; p.yaw = p.checkpointYaw; p.pitch = 0;
            p.state = PState::Normal; p.height = HEIGHT; p.onGround = false; p.dead = false;
            p.curEye = EYE; p.landKick = 0; p.roll = 0; p.airJumps = 1; p.slideTimer = 0; p.wallTimer = 0;
            p.flash = 0.55f; p.flashCol = { 1.0f, 0.55f, 0.45f };
            p.evPush(PEv::Respawn);
        }
        return;
    }
    if (p.finished) return;

    p.yaw = wrapPi(p.yaw - in.lookX);
    p.pitch = clampf(p.pitch + in.lookY, -1.45f, 1.45f);

    Vector3 fwd = { sinf(p.yaw), 0, cosf(p.yaw) };
    Vector3 right = { -cosf(p.yaw), 0, sinf(p.yaw) };
    float wx = right.x * in.moveX + fwd.x * in.moveZ;
    float wz = right.z * in.moveX + fwd.z * in.moveZ;
    float wl = sqrtf(wx * wx + wz * wz);
    if (wl > 1.0f) { wx /= wl; wz /= wl; wl = 1.0f; }

    if (in.jump) p.jumpBuf = 0.13f;
    p.jumpBuf -= dt; p.coyote -= dt;

    float h = p.height;
    float horiz = sqrtf(p.vel.x * p.vel.x + p.vel.z * p.vel.z);

    // ---- state logic (velocity targets)
    if (p.state == PState::Normal) {
        if (p.onGround) {
            if (wl > 0.01f) {
                p.vel.x = approach(p.vel.x, wx * RUN_SPEED, GROUND_ACCEL * dt);
                p.vel.z = approach(p.vel.z, wz * RUN_SPEED, GROUND_ACCEL * dt);
            } else if (horiz > 0.01f) {
                float ns = pzmax(0.0f, horiz - (FRICTION * horiz + 2.0f) * dt);
                p.vel.x *= ns / horiz; p.vel.z *= ns / horiz;
            } else { p.vel.x = 0; p.vel.z = 0; }
            p.vel.y -= GRAV * dt;
            if (p.jumpBuf > 0.0f) {
                p.vel.y = JUMP_V; p.onGround = false; p.jumpBuf = 0.0f; p.airJumps = 1; p.coyote = 0.0f; p.sinceJump = 0.0f;
                p.landKick = pzmin(p.landKick, -0.02f);
                p.evPush(PEv::Jump);
            } else if (in.slideHeld && horiz > 5.0f) {
                p.state = PState::Slide; p.slideTimer = 0.0f; p.sinceSlide = 0.0f;
                float nx = p.vel.x / horiz, nz = p.vel.z / horiz;
                float ns = pzmin(horiz + SLIDE_BOOST, SLIDE_MAX);
                p.vel.x = nx * ns; p.vel.z = nz * ns;
                p.evPush(PEv::SlideStart);
            }
        } else {
            p.vel.y -= GRAV * dt; if (p.vel.y < -34.0f) p.vel.y = -34.0f;
            if (wl > 0.01f) {
                p.vel.x = approach(p.vel.x, wx * RUN_SPEED, AIR_ACCEL * dt);
                p.vel.z = approach(p.vel.z, wz * RUN_SPEED, AIR_ACCEL * dt);
            }
            if (p.jumpBuf > 0.0f) {
                if (p.coyote > 0.0f) {
                    p.vel.y = JUMP_V; p.jumpBuf = 0.0f; p.coyote = 0.0f; p.airJumps = 1; p.sinceJump = 0.0f;
                    p.evPush(PEv::Jump);
                } else if (p.airJumps > 0) {
                    p.vel.y = DJUMP_V; p.airJumps--; p.jumpBuf = 0.0f; p.sinceJump = 0.0f;
                    // steer double jump toward input a little
                    if (wl > 0.01f) { p.vel.x = p.vel.x * 0.75f + wx * RUN_SPEED * 0.25f; p.vel.z = p.vel.z * 0.75f + wz * RUN_SPEED * 0.25f; }
                    p.evPush(PEv::DoubleJump);
                }
            }
        }
    } else if (p.state == PState::Slide) {
        p.slideTimer += dt;
        p.vel.y -= GRAV * dt;
        // low friction glide, slight steer
        float sp = sqrtf(p.vel.x * p.vel.x + p.vel.z * p.vel.z);
        if (sp > 0.01f) {
            float ns = pzmax(0.0f, sp - (1.35f * dt));
            if (wl > 0.01f) { p.vel.x += wx * 5.0f * dt; p.vel.z += wz * 5.0f * dt; sp = sqrtf(p.vel.x * p.vel.x + p.vel.z * p.vel.z); }
            float cap = pzmax(SLIDE_MAX * 0.62f, ns); // allow decay
            if (sp > cap && sp > 0.01f) { p.vel.x *= cap / sp; p.vel.z *= cap / sp; }
        }
        if (p.jumpBuf > 0.0f && p.onGround) {
            p.vel.y = JUMP_V * 0.96f; p.state = PState::Normal; p.height = HEIGHT; p.onGround = false; p.jumpBuf = 0.0f;
            p.airJumps = 1; p.sinceJump = 0.0f; p.evPush(PEv::Jump);
        } else if (p.slideTimer > 1.20f || !in.slideHeld || sp < SLIDE_MIN) {
            if (p.onGround) { p.state = PState::Normal; p.height = HEIGHT; }
            else { p.state = PState::Normal; }
        }
    } else if (p.state == PState::WallRun) {
        p.wallTimer += dt;
        p.vel.y -= GRAV * 0.13f * dt; if (p.vel.y < -2.4f) p.vel.y = -2.4f;
        // accelerate along wall tangent
        float along = p.vel.x * p.wallT.x + p.vel.z * p.wallT.z;
        float add = pzmin(1.0f, 7.0f * dt) * (WALLRUN_SPEED - along);
        p.vel.x += p.wallT.x * add; p.vel.z += p.wallT.z * add;
        // stick to the wall
        float outw = p.vel.x * p.wallN.x + p.vel.z * p.wallN.z;
        if (outw < 0.0f) { p.vel.x -= p.wallN.x * outw; p.vel.z -= p.wallN.z * outw; }
        // input pushing away from wall ends the run
        float away = wx * p.wallN.x + wz * p.wallN.z;
        if (p.jumpBuf > 0.0f) {
            p.vel.x = p.wallT.x * WALLRUN_SPEED * 0.94f + p.wallN.x * 5.9f;
            p.vel.z = p.wallT.z * WALLRUN_SPEED * 0.94f + p.wallN.z * 5.9f;
            p.vel.y = JUMP_V * 0.97f;
            p.state = PState::Normal; p.height = HEIGHT; p.onGround = false; p.jumpBuf = 0.0f; p.airJumps = 1;
            p.sinceWall = 0.0f; p.sinceJump = 0.0f; p.wallTimer = 0.0f;
            p.evPush(PEv::WallJump);
        } else if (p.wallTimer > WALLRUN_TIME || p.onGround || along < 4.0f || away > 0.6f) {
            p.state = PState::Normal; p.height = HEIGHT; p.wallTimer = 0.0f;
            p.airJumps = pzmax(p.airJumps, 1); // refund double jump after wall-run
        }
    } else if (p.state == PState::Mantle) {
        p.mantleTimer += dt;
        float tt = clampf(p.mantleTimer / p.mantleDur, 0.0f, 1.0f);
        float e = smooth01(tt);
        p.pos.x = lerpf(p.mantleFrom.x, p.mantleTo.x, e);
        p.pos.z = lerpf(p.mantleFrom.z, p.mantleTo.z, e);
        p.pos.y = lerpf(p.mantleFrom.y, p.mantleTo.y, e) + 0.24f * sinf(tt * PI) * (1.0f - tt * 0.4f);
        p.vel = { 0, 0, 0 };
        if (tt >= 1.0f) {
            p.pos = p.mantleTo; p.state = PState::Normal; p.onGround = true; p.height = HEIGHT;
            p.vel.x = p.mantleDir.x * 4.6f; p.vel.z = p.mantleDir.z * 4.6f; p.airJumps = 1; p.mantleTimer = 0.0f;
            p.evPush(PEv::Mantle);
        }
        return;
    }

    // ---- integrate with collision
    bool grounded = false;
    int groundSolid = -1;
    float hitNx = 0, hitNz = 0; bool hitWall = false;

    // X axis
    {
        float dx = p.vel.x * dt;
        if (dx != 0.0f) {
            p.pos.x += dx;
            Box pb = BoxOf(Vector3{ p.pos.x, p.pos.y + h * 0.5f, p.pos.z }, RADIUS * 2, h, RADIUS * 2);
            w.querySolids(BoxGrow(pb, 0.6f), gList);
            for (int si : gList) {
                const Solid& s = w.solids[si]; if (s.kind == 1) continue;
                if (!BoxOverlap(pb, s.b)) continue;
                // step-up onto low boxes
                if (p.onGround && s.b.mx.y <= p.pos.y + STEP_UP + 0.02f && s.b.mx.y > p.pos.y - 0.05f) {
                    p.pos.y = s.b.mx.y + 0.002f; pb = BoxOf(Vector3{ p.pos.x, p.pos.y + h * 0.5f, p.pos.z }, RADIUS * 2, h, RADIUS * 2);
                    if (!BoxOverlap(pb, s.b)) continue;
                }
                if (dx > 0) { p.pos.x = s.b.mn.x - RADIUS - 0.001f; hitNx = -1; } else { p.pos.x = s.b.mx.x + RADIUS + 0.001f; hitNx = 1; }
                p.vel.x = 0; hitWall = true;
                pb = BoxOf(Vector3{ p.pos.x, p.pos.y + h * 0.5f, p.pos.z }, RADIUS * 2, h, RADIUS * 2);
            }
        }
    }
    // Z axis
    {
        float dz = p.vel.z * dt;
        if (dz != 0.0f) {
            p.pos.z += dz;
            Box pb = BoxOf(Vector3{ p.pos.x, p.pos.y + h * 0.5f, p.pos.z }, RADIUS * 2, h, RADIUS * 2);
            w.querySolids(BoxGrow(pb, 0.6f), gList);
            for (int si : gList) {
                const Solid& s = w.solids[si]; if (s.kind == 1) continue;
                if (!BoxOverlap(pb, s.b)) continue;
                if (p.onGround && s.b.mx.y <= p.pos.y + STEP_UP + 0.02f && s.b.mx.y > p.pos.y - 0.05f) {
                    p.pos.y = s.b.mx.y + 0.002f; pb = BoxOf(Vector3{ p.pos.x, p.pos.y + h * 0.5f, p.pos.z }, RADIUS * 2, h, RADIUS * 2);
                    if (!BoxOverlap(pb, s.b)) continue;
                }
                if (dz > 0) { p.pos.z = s.b.mn.z - RADIUS - 0.001f; hitNz = -1; } else { p.pos.z = s.b.mx.z + RADIUS + 0.001f; hitNz = 1; }
                p.vel.z = 0; hitWall = true;
                pb = BoxOf(Vector3{ p.pos.x, p.pos.y + h * 0.5f, p.pos.z }, RADIUS * 2, h, RADIUS * 2);
            }
        }
    }
    // Y axis
    {
        p.pos.y += p.vel.y * dt;
        float stepAllow = p.onGround ? STEP_UP : 0.06f;
        const Solid* hs = nullptr;
        float fl = w.floorAt(p.pos.x, p.pos.z, p.pos.y + stepAllow, RADIUS, &hs);
        if (fl > -1e8f && p.vel.y <= 0.001f && p.pos.y <= fl + 0.001f) {
            float impact = -p.vel.y;
            if (!p.onGround && impact > 5.0f) {
                p.landKick = pzmin(0.42f, p.landKick + impact * 0.022f);
                p.evPush(impact > 13.0f ? PEv::HardLand : PEv::Land);
            }
            p.pos.y = fl; p.vel.y = 0.0f; grounded = true;
            if (hs) groundSolid = (int)(hs - &w.solids[0]);
        }
        // ceiling
        float ce = w.ceilAt(p.pos.x, p.pos.z, p.pos.y + h - 0.04f, RADIUS);
        if (p.pos.y + h > ce) { p.pos.y = ce - h; if (p.vel.y > 0) p.vel.y = 0; }
    }
    // landing/ground transitions
    if (grounded && !p.onGround) {
        if (p.state == PState::WallRun) { p.state = PState::Normal; p.wallTimer = 0; }
        p.coyote = 0.12f;
    }
    if (!grounded && p.onGround) p.coyote = 0.12f;
    p.onGround = grounded;

    // ride moving platform
    p.groundMover = -1;
    if (grounded && groundSolid >= 0) {
        const Solid& s = w.solids[groundSolid];
        if (s.kind == 2 && s.mover >= 0) {
            Vector3 mv = w.moverVel(s.mover, w.timeNow);
            p.pos.x += mv.x * dt; p.pos.z += mv.z * dt;
            p.groundMover = s.mover;
        }
    }

    // ---- wall-run attach (airborne)
    if (p.state == PState::Normal && !p.onGround && p.vel.y < 6.5f && p.sinceWall > 0.22f) {
        float sp = sqrtf(p.vel.x * p.vel.x + p.vel.z * p.vel.z);
        for (auto& ws : w.wallruns) {
            if (p.pos.x + RADIUS < ws.trigger.mn.x || p.pos.x - RADIUS > ws.trigger.mx.x) continue;
            if (p.pos.z + RADIUS < ws.trigger.mn.z || p.pos.z - RADIUS > ws.trigger.mx.z) continue;
            if (p.pos.y + h < ws.trigger.mn.y || p.pos.y > ws.trigger.mx.y) continue;
            // must be pressing somewhat into the wall or moving along it
            float alongT = p.vel.x * ws.t.x + p.vel.z * ws.t.z;
            float into = -(wx * ws.n.x + wz * ws.n.z);
            if (sp < 4.5f) continue;
            if (into < -0.25f && fabsf(alongT) < 6.0f) continue;
            float sgn = alongT >= 0.0f ? 1.0f : -1.0f;
            p.wallN = ws.n; p.wallT = Vector3Scale(ws.t, sgn);
            p.state = PState::WallRun; p.wallTimer = 0.0f; p.airJumps = 1; p.height = HEIGHT;
            float along = p.vel.x * p.wallT.x + p.vel.z * p.wallT.z;
            if (along < 5.5f) {
                // give a small kick along the wall if entering slow-ish
                float addk = pzmin(1.0f, 0.6f) * (WALLRUN_SPEED * 0.86f - along);
                p.vel.x += p.wallT.x * addk; p.vel.z += p.wallT.z * addk;
            }
            float outw = p.vel.x * p.wallN.x + p.vel.z * p.wallN.z;
            if (outw > 0.0f) { p.vel.x -= p.wallN.x * outw; p.vel.z -= p.wallN.z * outw; }
            p.vel.y = pzmax(p.vel.y * 0.35f, -1.0f);
            // which side is the wall on?
            Vector3 rgt = { -cosf(p.yaw), 0, sinf(p.yaw) };
            float sideDot = p.wallN.x * rgt.x + p.wallN.z * rgt.z;
            p.wallSide = sideDot > 0 ? 1.0f : -1.0f;
            p.evPush(PEv::WallRunStart);
            break;
        }
    }

    // ---- mantle (airborne, blocked at waist, ledge above)
    if (p.state == PState::Normal && !p.onGround && hitWall && p.vel.y < 3.5f) {
        Vector3 dir = { -hitNx, 0, -hitNz };
        float dl = sqrtf(dir.x * dir.x + dir.z * dir.z);
        if (dl > 0.5f) {
            dir.x /= dl; dir.z /= dl;
            float px = p.pos.x + dir.x * (RADIUS + 0.28f), pz = p.pos.z + dir.z * (RADIUS + 0.28f);
            const Solid* hs = nullptr;
            float top = w.floorAt(px, pz, p.pos.y + 1.05f, 0.02f, &hs);
            if (top > p.pos.y + 0.42f && top < p.pos.y + 1.38f) {
                // headroom check at destination
                float ce = w.ceilAt(px, pz, top + 0.1f, RADIUS * 0.8f);
                if (ce > top + HEIGHT * 0.85f) {
                    p.state = PState::Mantle; p.mantleTimer = 0.0f; p.mantleDur = 0.28f;
                    p.mantleFrom = p.pos; p.mantleTo = { px, top + 0.02f, pz };
                    p.mantleDir = dir; p.vel = { 0, 0, 0 }; p.height = HEIGHT;
                }
            }
        }
    }

    // ---- world triggers
    // exceed fall limit
    if (p.pos.y < w.start.y - 24.0f) {
        p.dead = true; p.respawnTimer = 0.30f; p.evPush(PEv::Fall); p.vel = { 0, 0, 0 };
        return;
    }
    // pads
    for (auto& pad : w.pads) {
        float dx = p.pos.x - pad.pos.x, dz = p.pos.z - pad.pos.z, dy = p.pos.y - pad.pos.y;
        if (fabsf(dx) < 1.05f && fabsf(dz) < 1.05f && dy > -0.3f && dy < 0.9f) {
            float hsp = sqrtf(p.vel.x * p.vel.x + p.vel.z * p.vel.z);
            if (pad.type == 0) {
                // boost: set speed along dir (horizontal) to power, keep y
                float dl = sqrtf(pad.dir.x * pad.dir.x + pad.dir.z * pad.dir.z);
                float nx = pad.dir.x / pzmax(dl, 1e-4f), nz = pad.dir.z / pzmax(dl, 1e-4f);
                float cur = p.vel.x * nx + p.vel.z * nz;
                if (cur < pad.power) {
                    p.vel.x += nx * (pad.power - cur); p.vel.z += nz * (pad.power - cur);
                    p.vel.y = pzmax(p.vel.y, 1.2f);
                    p.evPush(PEv::Boost);
                }
            } else if (pad.type == 1) {
                if (p.sinceJump > 0.15f || !p.onGround) {
                    p.vel.x = p.vel.x * 0.35f + pad.dir.x * pad.power;
                    p.vel.z = p.vel.z * 0.35f + pad.dir.z * pad.power;
                    p.vel.y = pzmax(pad.dir.y * pad.power, 6.0f);
                    p.onGround = false; p.airJumps = 1; p.sinceJump = 0.0f; p.state = PState::Normal;
                    p.evPush(PEv::Pad);
                }
            }
        }
    }
    // orbs
    for (auto& o : w.orbs) {
        if (o.taken) continue;
        float dx = p.pos.x - o.pos.x, dy = (p.pos.y + 1.0f) - o.pos.y, dz = p.pos.z - o.pos.z;
        if (dx * dx + dy * dy + dz * dz < 1.55f) {
            o.taken = true; p.orbs++; p.evPush(PEv::Orb);
            p.flash = pzmax(p.flash, 0.10f); p.flashCol = { 1.0f, 0.9f, 0.45f };
        }
    }
    // checkpoints
    for (int i = 0; i < (int)w.checks.size(); i++) {
        auto& c = w.checks[i];
        float dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, dy = p.pos.y - c.pos.y;
        if (fabsf(dx) < 2.2f && fabsf(dz) < 2.2f && dy > -1.0f && dy < 2.6f) {
            if (!c.hit) { c.hit = true; p.evPush(PEv::Checkpoint); p.flash = pzmax(p.flash, 0.12f); p.flashCol = { 0.55f, 0.95f, 1.0f }; }
            if (i > p.checkpointIdx) { p.checkpointIdx = i; p.checkpointPos = c.pos; p.checkpointYaw = c.yaw; }
        }
    }
    // lasers
    for (auto& l : w.lasers) {
        float ph = l.period > 0.01f ? fmodf(p.time / l.period + l.phase, 1.0f) : 0.0f;
        if (ph < 0.0f) ph += 1.0f;
        bool on = ph < l.duty;
        if (!on) continue;
        Vector3 ab = Vector3Subtract(l.b, l.a);
        float len2 = Vector3DotProduct(ab, ab);
        Vector3 pc = { p.pos.x, p.pos.y + h * 0.55f, p.pos.z };
        float tt = clampf(Vector3DotProduct(Vector3Subtract(pc, l.a), ab) / pzmax(len2, 1e-4f), 0.0f, 1.0f);
        Vector3 cp = Vector3Add(l.a, Vector3Scale(ab, tt));
        float d = Vector3Distance(pc, cp);
        if (d < 0.62f && pc.y > l.a.y - 0.3f && pc.y < l.a.y + 2.4f) {
            p.dead = true; p.respawnTimer = 0.32f; p.evPush(PEv::Laser); p.vel = { 0, 0, 0 };
            return;
        }
    }
    // finish
    {
        float dx = p.pos.x - w.finishPos.x, dz = p.pos.z - w.finishPos.z, dy = p.pos.y - w.finishPos.y;
        if (fabsf(dx) < 2.4f && fabsf(dz) < 2.4f && dy > -1.0f && dy < 3.0f) {
            p.finished = true; p.evPush(PEv::Finish);
            p.flash = 0.5f; p.flashCol = { 1.0f, 0.92f, 0.8f };
        }
    }
    // flash decay
    p.flash = pzmax(0.0f, p.flash - dt * 2.2f);
}

// ---------------------------------------------------------------- camera
void player::computeView(Player& p, ViewInfo& v, float dt, float time, bool menuMode) {
    float targetEye = EYE;
    if (p.state == PState::Slide) targetEye = EYE_SLIDE;
    else if (p.state == PState::WallRun) targetEye = EYE - 0.05f;
    else if (p.state == PState::Mantle) targetEye = EYE - 0.12f;
    p.curEye = dampf(p.curEye, targetEye, 13.0f, dt);
    p.horizSpeed = sqrtf(p.vel.x * p.vel.x + p.vel.z * p.vel.z);
    p.speed01 = clampf((p.horizSpeed - 8.2f) / 6.2f, 0.0f, 1.0f);

    float bobSpd = p.onGround ? p.horizSpeed : 0.0f;
    p.bobPhase += bobSpd * dt * 1.18f;
    float bt = clampf(p.horizSpeed / RUN_SPEED, 0.0f, 1.25f) * (p.onGround ? 1.0f : 0.15f);
    p.bobAmt = dampf(p.bobAmt, bt, 9.0f, dt);
    float bobY = sinf(p.bobPhase * 2.0f) * 0.026f * p.bobAmt;
    float bobX = cosf(p.bobPhase) * 0.020f * p.bobAmt;
    p.landKick = dampf(p.landKick, 0.0f, 8.5f, dt);

    Vector3 right = { -cosf(p.yaw), 0, sinf(p.yaw) };
    float strafe = (p.vel.x * right.x + p.vel.z * right.z) / RUN_SPEED;
    float targetRoll = -strafe * 0.045f;
    if (p.state == PState::WallRun) targetRoll += p.wallSide * 0.24f;
    else if (p.state == PState::Slide) targetRoll += 0.028f;
    p.roll = dampf(p.roll, targetRoll, 9.0f, dt);

    float targetFov = 88.0f + p.speed01 * 8.0f + (p.state == PState::WallRun ? 3.5f : 0.0f) + (p.state == PState::Slide ? 2.5f : 0.0f);
    p.fovKick = dampf(p.fovKick, targetFov, 5.5f, dt);

    v.pos = { p.pos.x + right.x * bobX, p.pos.y + p.curEye + bobY - p.landKick, p.pos.z + right.z * bobX };
    v.yaw = p.yaw; v.pitch = p.pitch; v.roll = p.roll; v.fov = p.fovKick;
    v.time = time; v.dt = dt;
    v.speed01 = menuMode ? 0.0f : p.speed01;
    v.flash = p.flash; v.flashCol = p.flashCol;
    v.caBoost = p.state == PState::Slide ? 0.25f : 0.0f;
}
