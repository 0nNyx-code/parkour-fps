#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
uniform vec4 c0, c1, c2, c3;
uniform float uMode; // 0 direct, 1 mat4, 2 vec4 math
void main(){
    if (uMode > 1.5) gl_Position = c0 * aPos.x + c1 * aPos.y + c2 * aPos.z + c3;
    else if (uMode > 0.5) gl_Position = uVP * vec4(aPos, 1.0);
    else gl_Position = vec4(aPos.x * 0.06, aPos.z * 0.03 - 0.1, 0.0, 1.0);
}
