#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=2) in vec4 aCol;
uniform mat4 uVP;
uniform mat4 uModel;
void main(){ gl_Position = uVP * uModel * vec4(aPos, 1.0); }
