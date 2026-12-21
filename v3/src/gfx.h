// PARKOUR//ZERO v3 — raw GLES3 helpers on top of raylib window/input/audio
#pragma once
#include "core.h"

namespace gfx {

struct Fbo {
    GLuint fbo = 0, tex = 0, depth = 0;
    int w = 0, h = 0;
    bool hdr = false;
};

void init();
void shutdown();

GLuint compileShader(const char* label, const char* vs, const char* fs);
GLuint compileShaderCs(const char* label, const char* cs);

Fbo makeFbo(int w, int h, bool hdr, bool depthTex, bool repeat = false);
Fbo makeDepthFbo(int w, int h);           // shadow map (depth compare texture)
void delFbo(Fbo& f);

void bindTarget(const Fbo* f, int w, int h);
void bindTex(GLuint tex, int unit);
void bindTexShadow(GLuint tex, int unit);
GLuint fullscreenVao();
void drawFullscreen();
void setViewport(int w, int h);

GLuint makeNoiseTex();                    // 256x256 RGBA tileable noise
GLuint makeTextureRGBA(int w, int h, const uint8_t* pixels, bool repeat, bool linear);

void setBlend(int mode);                  // 0 off, 1 alpha, 2 additive, 3 premultiplied
void setDepth(bool test, bool write);
void setCull(int mode);                   // 0 off, 1 back, 2 front

inline void checkGl(const char* tag) {
#ifndef NDEBUG
    GLenum e = glGetError();
    if (e != GL_NO_ERROR) TraceLog(LOG_WARNING, "GL error 0x%04x at %s", e, tag);
#else
    (void)tag;
#endif
}

} // namespace gfx
