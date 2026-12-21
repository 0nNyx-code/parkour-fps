#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aCol;
layout(location=2) in vec3 aUVS;
uniform mat4 uVP;
out vec4 vCol; out vec3 vUVS;
void main(){
    vCol = aCol; vUVS = aUVS;
    gl_Position = uVP * vec4(aPos, 1.0);
}
