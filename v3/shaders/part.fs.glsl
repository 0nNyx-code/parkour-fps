#version 300 es
precision highp float;
in vec4 vCol; in vec3 vUVS;
out vec4 oCol;
void main(){
    vec2 p = vUVS.xy * 2.0 - 1.0;
    float d = length(p);
    float a = 0.0;
    if (vUVS.z < 0.5) a = pow(smoothstep(1.0, 0.0, d), 1.8);
    else if (vUVS.z < 1.5) {
        float y = abs(p.y); float x = abs(p.x);
        a = smoothstep(1.0, 0.0, y) * smoothstep(1.0, 0.1, x);
    } else a = smoothstep(1.0, 0.84, d) * smoothstep(0.62, 0.78, d);
    oCol = vec4(vCol.rgb * a * vCol.a, 1.0);
}
