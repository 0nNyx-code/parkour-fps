#version 300 es
precision highp float;
in vec2 vUV; out vec4 oCol;
uniform sampler2D uColor, uDepth;
uniform mat4 uPrevVP, uInvVP;
uniform vec2 uRes;
uniform float uStrength, uRadial, uMaxPx;
uniform vec3 uCamPos;
void main(){
    vec3 col = texture(uColor, vUV).rgb;
    float d = texture(uDepth, vUV).r;
    if (d > 0.9999) { oCol = vec4(col, 1.0); return; }
    vec4 clip = vec4(vUV * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 wp = uInvVP * clip; wp.xyz /= wp.w;
    if (length(wp.xyz - uCamPos) < 1.6) { oCol = vec4(col, 1.0); return; } // viewmodel / near: keep crisp
    vec4 pc = uPrevVP * vec4(wp.xyz, 1.0);
    vec2 prev = pc.xy / pc.w * 0.5 + 0.5;
    vec2 vel = (vUV - prev);
    if (dot(vel, vel) > 0.03) vel = vec2(0.0); // cut / teleport guard
    vec2 r = vUV - 0.5;
    vec2 radial = r * (uRadial * dot(r, r) * 2.2);
    vec2 motionPx = (vel * uStrength + radial) * uRes;
    float len = length(motionPx);
    if (len > uMaxPx) { motionPx *= uMaxPx / len; len = uMaxPx; }
    vec3 sum = col; float wsum = 1.0;
    if (len > 0.55) {
        for (int i = 1; i <= 6; i++) {
            float t = float(i) / 6.0 - 0.42;
            vec2 uv = vUV + motionPx * t / uRes;
            sum += texture(uColor, uv).rgb; wsum += 1.0;
        }
        col = sum / wsum;
    }
    oCol = vec4(col, 1.0);
}
