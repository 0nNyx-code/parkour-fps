#version 300 es
precision highp float;
in vec2 vUV; out vec4 oCol;
uniform sampler2D uLow, uHigh;
uniform vec2 uTexel;   // texel size of uLow
void main(){
    vec3 c = texture(uLow, vUV + uTexel * vec2(-1.0, -1.0)).rgb;
    c += texture(uLow, vUV + uTexel * vec2( 0.0, -1.0)).rgb * 2.0;
    c += texture(uLow, vUV + uTexel * vec2( 1.0, -1.0)).rgb;
    c += texture(uLow, vUV + uTexel * vec2(-1.0,  0.0)).rgb * 2.0;
    c += texture(uLow, vUV).rgb * 4.0;
    c += texture(uLow, vUV + uTexel * vec2( 1.0,  0.0)).rgb * 2.0;
    c += texture(uLow, vUV + uTexel * vec2(-1.0,  1.0)).rgb;
    c += texture(uLow, vUV + uTexel * vec2( 0.0,  1.0)).rgb * 2.0;
    c += texture(uLow, vUV + uTexel * vec2( 1.0,  1.0)).rgb;
    c *= 1.0 / 16.0;
    vec3 hi = texture(uHigh, vUV).rgb;
    oCol = vec4(c + hi, 1.0);
}
