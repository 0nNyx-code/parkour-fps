#version 300 es
precision highp float;
in vec2 vUV; out vec4 oCol;
uniform sampler2D uMask;
uniform vec2 uSunUV;
uniform float uAspect, uDensity, uOn, uDecay;
void main(){
    if (uOn < 0.5) { oCol = vec4(0.0, 0.0, 0.0, 1.0); return; }
    vec2 dir = (uSunUV - vUV);
    dir.x *= uAspect;
    float dist = length(dir) / (uAspect * 0.5 + 0.5);
    dir *= uDensity / 22.0;
    vec2 uv = vUV;
    float acc = 0.0, w = 1.0, wsum = 0.0;
    for (int i = 0; i < 22; i++) {
        uv += dir;
        float m = max(texture(uMask, clamp(uv, 0.0, 1.0)).r, 0.0);
        acc += m * w; wsum += w;
        w *= uDecay;
    }
    acc /= max(wsum, 1e-4);
    acc *= clamp(1.0 - dist * 0.85, 0.0, 1.0);
    oCol = vec4(vec3(acc), 1.0);
}
