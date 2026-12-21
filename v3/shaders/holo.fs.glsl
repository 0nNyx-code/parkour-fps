#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vN; in vec3 vCol; in float vAO; in float vMat; in float vFlags; in vec2 vUV; in vec4 vExt; in float vDist; in vec3 vViewDir;
out vec4 oCol;
uniform sampler2D uSignTex;
uniform float uTime;
void main(){
    vec2 uv = vUV;
    vec4 t = texture(uSignTex, uv);
    float scan = 0.86 + 0.14 * sin(uv.y * 420.0 + uTime * 7.0);
    float flick = 0.92 + 0.08 * sin(uTime * 31.0 + vExt.x * 20.0);
    vec2 ed = abs(uv - 0.5) * 2.0;
    float edge = smoothstep(1.0, 0.82, max(ed.x, ed.y));
    float pulse = 0.86 + 0.14 * sin(uTime * 2.4 + vExt.y * 6.28);
    vec3 c = t.rgb * vCol * (1.0 + 2.2 * scan * flick) * edge * pulse * mix(0.55, 1.0, vAO);
    oCol = vec4(c, 1.0);
}
