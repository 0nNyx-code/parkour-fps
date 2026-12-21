// shared GLSL helpers (spliced into shaders with //#include _common.glsl)
#define PZ_SAT(x) clamp((x), 0.0, 1.0)
float pz_hash12(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 pz_aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
vec3 pz_skyGradient(vec3 dir, vec3 zenith, vec3 horizon){
    float h = PZ_SAT(dir.y);
    return mix(horizon, zenith, pow(h, 0.45));
}
