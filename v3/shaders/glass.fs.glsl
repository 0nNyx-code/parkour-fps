#version 300 es
precision highp float;
//#include _common.glsl
in vec3 vWorld; in vec3 vN; in vec3 vCol; in float vAO; in float vMat; in float vFlags; in vec2 vUV; in vec4 vExt; in float vDist; in vec3 vViewDir;
out vec4 oCol;
uniform sampler2D uNoise;
uniform vec3 uCamPos, uSunDir, uSunCol, uAmbSky, uZenith, uHorizon, uFogColor;
uniform float uTime, uFogDensity;

void main(){
    vec3 N = normalize(vN);
    vec3 V = normalize(uCamPos - vWorld);
    vec3 albedo = pow(vCol, vec3(2.2));
    float alpha = vAO;
    vec3 col;
    if (vMat > 6.5) { // water
        vec2 wuv = vWorld.xz * 0.10 + vec2(uTime * 0.020, uTime * 0.013);
        float nx = texture(uNoise, wuv * 1.1).b - 0.5;
        float nz = texture(uNoise, wuv * 2.4 - vec2(uTime * 0.035, 0.0)).b - 0.5;
        vec3 wn = normalize(N + vec3(nx, 0.0, nz) * 0.42);
        float fres = pow(1.0 - max(dot(wn, V), 0.0), 4.0);
        vec3 R = reflect(-V, wn);
        vec3 skyc = pz_skyGradient(R, uZenith * 1.15, uHorizon);
        skyc += uSunCol * pow(max(dot(R, uSunDir), 0.0), 200.0) * 5.0;
        vec3 deep = albedo * (uAmbSky * 0.55);
        col = mix(deep, skyc, fres * 0.82) + albedo * 0.25;
        vec3 H = normalize(V + uSunDir);
        col += uSunCol * pow(max(dot(wn, H), 0.0), 300.0) * 3.5;
        // caustic shimmer bands
        float ca = texture(uNoise, wuv * 3.0 + vec2(0.0, uTime * 0.01)).a;
        col += albedo * uSunCol * 0.22 * smoothstep(0.55, 0.85, ca) * max(dot(N, uSunDir), 0.0);
        alpha = clamp(mix(0.55, 0.94, fres), 0.0, 1.0);
    } else { // glass
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 R = reflect(-V, N);
        vec3 skyc = pz_skyGradient(R, uZenith * 1.1, uHorizon);
        skyc += uSunCol * pow(max(dot(R, uSunDir), 0.0), 300.0) * 6.0;
        col = albedo * (uAmbSky * 0.65) + skyc * (0.20 + fres * 0.60);
        vec3 H = normalize(V + uSunDir);
        col += uSunCol * pow(max(dot(N, H), 0.0), 220.0) * 2.4;
        // glass seam highlight bands at panel joints (world grid)
        vec3 an = abs(N);
        vec2 puv = an.y > 0.6 ? vWorld.xz : (an.x > an.z ? vWorld.zy : vWorld.xy);
        vec2 g = fract(puv / 2.2);
        float sd = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y));
        float mull = smoothstep(0.0, 0.035, sd);
        col *= mix(0.55, 1.0, mull);
        alpha = clamp(alpha * mix(0.55, 1.0, fres), 0.0, 1.0) * mull;
    }
    float fogF = 1.0 - exp(-vDist * uFogDensity);
    col = mix(col, uFogColor, fogF);
    oCol = vec4(col, alpha);
}
