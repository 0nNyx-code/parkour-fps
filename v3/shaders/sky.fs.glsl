#version 300 es
precision highp float;
//#include _common.glsl
in vec2 vUV;
out vec4 oCol;
uniform mat4 uInvVP;
uniform vec3 uCamPos, uSunDir, uZenith, uHorizon, uGround, uSunCol, uCloudLit, uCloudShade;
uniform float uTime, uCloudH, uCover, uCloudScale, uSunScale;
uniform sampler2D uNoise;

float cloudFbm(vec2 p){
    float a = texture(uNoise, p * 0.25).r;
    float b = texture(uNoise, p * 0.61 + vec2(0.37, 0.19)).g;
    float c = texture(uNoise, p * 1.43 + vec2(0.11, 0.73)).a;
    return a * 0.58 + b * 0.30 + c * 0.18;
}

void main(){
    vec4 nh = uInvVP * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
    vec3 dir = normalize(nh.xyz / nh.w - uCamPos);
    float sd = max(dot(dir, uSunDir), 0.0);
    float h = PZ_SAT(dir.y);
    vec3 col = pz_skyGradient(dir, uZenith, uHorizon);
    // sun bloom in sky
    col += uSunCol * (pow(sd, 4.0) * 0.09 + pow(sd, 36.0) * 0.22) * (1.0 - h * 0.55) * uSunScale;
    col += uSunCol * (pow(sd, 1600.0) * 42.0 * uSunScale + pow(sd, 220.0) * 1.6);
    // cloud deck
    if (dir.y > 0.004) {
        float t = (uCloudH - uCamPos.y) / dir.y;
        if (t > 0.0) {
            vec2 cp = (uCamPos.xz + dir.xz * t) * uCloudScale + vec2(uTime * 0.0045, uTime * 0.0022);
            float d = cloudFbm(cp);
            float fade = PZ_SAT(exp(-t * 0.00042)) * smoothstep(0.008, 0.14, dir.y);
            float dens = smoothstep(uCover - 0.10, uCover + 0.13, d + 0.025);
            vec2 sunOff = normalize(uSunDir.xz + vec2(1e-4, 0.0)) * 0.055;
            float dl = cloudFbm(cp + sunOff);
            float lit = PZ_SAT(0.52 + (d - dl) * 3.6);
            vec3 cc = mix(uCloudShade, uCloudLit, lit);
            cc += uSunCol * pow(sd, 5.0) * 0.30 * lit * uSunScale;
            cc = mix(uHorizon * 1.02, cc, PZ_SAT(0.30 + 0.70 * exp(-t * 0.00022)));
            col = mix(col, cc, dens * fade * 0.95);
        }
    }
    if (dir.y < 0.0) col = mix(uHorizon, uGround, PZ_SAT(-dir.y * 9.0));
    col += uSunCol * 0.085 * exp(-abs(dir.y) * 13.0) * (0.35 + 0.65 * sd) * uSunScale;
    oCol = vec4(max(col, 0.0), 1.0);
}
