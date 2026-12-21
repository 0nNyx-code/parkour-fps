#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aNrm;
layout(location=2) in vec4 aCol;
layout(location=3) in vec2 aMat;
layout(location=4) in vec2 aUV;
layout(location=5) in vec4 aExt;
uniform mat4 uVP;
uniform mat4 uModel;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uDebugMode;
out vec3 vWorld; out vec3 vLocal; out vec3 vN; out vec3 vCol; out float vAO; out float vMat; out float vFlags; out vec2 vUV; out vec4 vExt; out float vDist; out vec3 vViewDir;
void main(){
    vec3 p = (uModel * vec4(aPos, 1.0)).xyz;
    vLocal = aPos;
    float flags = floor(aMat.y * 255.0 + 0.5);
    if (mod(flags, 2.0) > 0.5) {
        float amp = 0.022 + aExt.x * 0.095;
        float w = sin(uTime * 1.8 + p.x * 0.75 + p.z * 0.55 + aExt.y * 6.2831);
        p.x += w * amp * 0.75;
        p.z += cos(uTime * 1.35 + p.x * 0.5 + aExt.y * 3.1) * amp * 0.45;
        p.y += sin(uTime * 2.4 + p.z * 0.9) * amp * 0.18;
    }
    vWorld = p;
    vN = normalize(mat3(uModel) * aNrm.xyz);
    vCol = aCol.rgb;
    vAO = aCol.a;
    vMat = floor(aMat.x * 255.0 + 0.5);
    vFlags = flags;
    vUV = aUV;
    vExt = aExt;
    vViewDir = normalize(uCamPos - p);
    vec4 cp = uVP * vec4(p, 1.0);
    vDist = cp.w;
    gl_Position = cp;
}
