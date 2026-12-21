#version 300 es
precision highp float;
in vec2 vUV; out vec4 oCol;
uniform sampler2D uTex;
uniform vec2 uTexel;
void main(){
    vec3 c = texture(uTex, vUV + uTexel * vec2(-0.5, -0.5)).rgb;
    c += texture(uTex, vUV + uTexel * vec2( 0.5, -0.5)).rgb;
    c += texture(uTex, vUV + uTexel * vec2(-0.5,  0.5)).rgb;
    c += texture(uTex, vUV + uTexel * vec2( 0.5,  0.5)).rgb;
    oCol = vec4(c * 0.25, 1.0);
}
