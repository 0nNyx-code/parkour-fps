#version 300 es
precision highp float;
in vec2 vUV; out vec4 oCol;
uniform sampler2D uTex;
uniform vec2 uTexel;
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
    vec3 rgbM = texture(uTex, vUV).rgb;
    float lM = luma(rgbM);
    float lNW = luma(texture(uTex, vUV + uTexel * vec2(-1.0, -1.0)).rgb);
    float lNE = luma(texture(uTex, vUV + uTexel * vec2( 1.0, -1.0)).rgb);
    float lSW = luma(texture(uTex, vUV + uTexel * vec2(-1.0,  1.0)).rgb);
    float lSE = luma(texture(uTex, vUV + uTexel * vec2( 1.0,  1.0)).rgb);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
    float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
    float dirReduce = max((lNW + lNE + lSW + lSE) * 0.25 * 0.03125, 0.0078125);
    float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
    dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;
    vec3 rgbA = 0.5 * (texture(uTex, vUV + dir * (1.0 / 3.0 - 0.5)).rgb + texture(uTex, vUV + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(uTex, vUV + dir * -0.5).rgb + texture(uTex, vUV + dir * 0.5).rgb);
    float lB = luma(rgbB);
    if (lB < lMin || lB > lMax) oCol = vec4(rgbA, 1.0);
    else oCol = vec4(rgbB, 1.0);
}
