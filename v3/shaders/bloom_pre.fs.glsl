#version 300 es
precision highp float;
in vec2 vUV; out vec4 oCol;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThreshold, uKnee;
void main(){
    vec3 c = texture(uTex, vUV + uTexel * vec2(-0.5, -0.5)).rgb;
    c += texture(uTex, vUV + uTexel * vec2( 0.5, -0.5)).rgb;
    c += texture(uTex, vUV + uTexel * vec2(-0.5,  0.5)).rgb;
    c += texture(uTex, vUV + uTexel * vec2( 0.5,  0.5)).rgb;
    c *= 0.25;
    c = min(c, vec3(24.0));
    float br = max(c.r, max(c.g, c.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
    oCol = vec4(c * contrib, 1.0);
}
