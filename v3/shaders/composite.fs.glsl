#version 300 es
precision highp float;
//#include _common.glsl
in vec2 vUV; out vec4 oCol;
uniform sampler2D uScene, uBloom, uRays;
uniform vec2 uRes;
uniform float uTime, uExposure, uSat, uContrast, uVignette, uCA, uSpeed, uFlash, uBloomAmt, uRayAmt, uGrain, uFade;
uniform vec3 uTint, uRayTint, uFlashCol;
void main(){
    vec2 uv = vUV;
    vec2 cc = uv - 0.5;
    float r2 = dot(cc, cc) * 2.0;
    // chromatic aberration on scene
    vec2 ca = cc * r2 * uCA * 0.012;
    vec3 scene;
    scene.r = texture(uScene, uv + ca).r;
    scene.g = texture(uScene, uv).g;
    scene.b = texture(uScene, uv - ca).b;
    vec3 bloom = texture(uBloom, uv).rgb;
    vec3 rays = texture(uRays, uv).rgb;
    vec3 col = scene + bloom * uBloomAmt + rays * uRayAmt * uRayTint;
    col = pz_aces(col * uExposure);
    col = pow(col, vec3(1.0 / 2.2));
    // grade
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, uSat);
    col = (col - 0.5) * uContrast + 0.5;
    col *= uTint;
    col = clamp(col, 0.0, 1.0);
    // speed lines
    if (uSpeed > 0.02) {
        float ang = atan(cc.y, cc.x * (uRes.x / uRes.y));
        float rr = length(cc * vec2(uRes.x / uRes.y, 1.0));
        float seg = floor(ang * 70.0 / 3.14159);
        float ph = floor(uTime * 26.0);
        float h = pz_hash12(vec2(seg, ph + seg * 0.37));
        float line = smoothstep(0.84, 1.0, h) * smoothstep(0.46, 0.80, rr) * smoothstep(0.004, 0.03, abs(fract(ang * 70.0 / 3.14159) - 0.5));
        col += vec3(1.0) * line * uSpeed * 0.24;
    }
    // flash
    col = mix(col, uFlashCol, clamp(uFlash, 0.0, 1.0));
    // fade to black (transitions)
    col *= (1.0 - clamp(uFade, 0.0, 1.0));
    // vignette
    col *= 1.0 - uVignette * smoothstep(0.35, 0.95, r2);
    // grain
    float g = pz_hash12(gl_FragCoord.xy + fract(uTime) * 113.0) - 0.5;
    col += g * uGrain;
    oCol = vec4(clamp(col, 0.0, 1.0), 1.0);
}
