#version 300 es
precision highp float;
in vec2 vUV;
out vec4 oCol;
uniform sampler2D uTex;
uniform float uMode; // 0 raw, 1 depth (r), 2 heat
void main(){
    if (uMode > 0.5 && uMode < 1.5) { float d = texture(uTex, vUV).r; float v = pow(1.0 - d, 6.0); oCol = vec4(v, v, v, 1.0); }
    else { oCol = vec4(texture(uTex, vUV).rgb, 1.0); }
}
