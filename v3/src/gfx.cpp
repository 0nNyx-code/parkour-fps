#include "gfx.h"
#include <vector>

namespace gfx {

static GLuint sFullVao = 0;

void init() {
    sFullVao = 0;
    glGenVertexArrays(1, &sFullVao);
    glBindVertexArray(sFullVao);
    glBindVertexArray(0);
}

void shutdown() {
    if (sFullVao) { glDeleteVertexArrays(1, &sFullVao); sFullVao = 0; }
}

static GLuint compileStage(const char* label, GLenum type, const char* src) {
    GLuint s = glCreateShader(type);
    glShaderSource(s, 1, &src, nullptr);
    glCompileShader(s);
    GLint ok = 0;
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        GLint len = 0;
        glGetShaderiv(s, GL_INFO_LOG_LENGTH, &len);
        std::vector<char> log((size_t)(len > 1 ? len : 1));
        glGetShaderInfoLog(s, len, nullptr, log.data());
        TraceLog(LOG_ERROR, "SHADER %s (%s) compile failed: %s", label, type == GL_VERTEX_SHADER ? "vs" : "fs", log.data());
        glDeleteShader(s);
        return 0;
    }
    return s;
}

GLuint compileShader(const char* label, const char* vs, const char* fs) {
    GLuint v = compileStage(label, GL_VERTEX_SHADER, vs);
    if (!v) return 0;
    GLuint f = compileStage(label, GL_FRAGMENT_SHADER, fs);
    if (!f) { glDeleteShader(v); return 0; }
    GLuint p = glCreateProgram();
    glAttachShader(p, v);
    glAttachShader(p, f);
    glBindAttribLocation(p, 0, "aPos");
    glLinkProgram(p);
    GLint ok = 0;
    glGetProgramiv(p, GL_LINK_STATUS, &ok);
    if (!ok) {
        GLint len = 0;
        glGetProgramiv(p, GL_INFO_LOG_LENGTH, &len);
        std::vector<char> log((size_t)(len > 1 ? len : 1));
        glGetProgramInfoLog(p, len, nullptr, log.data());
        TraceLog(LOG_ERROR, "SHADER %s link failed: %s", label, log.data());
        glDeleteProgram(p);
        p = 0;
    }
    glDetachShader(p, v);
    glDetachShader(p, f);
    glDeleteShader(v);
    glDeleteShader(f);
    return p;
}

GLuint compileShaderCs(const char* label, const char* cs) { (void)label; (void)cs; return 0; }

Fbo makeFbo(int w, int h, bool hdr, bool depthTex, bool repeat) {
    Fbo f;
    f.w = w; f.h = h; f.hdr = hdr;
    glGenFramebuffers(1, &f.fbo);
    glBindFramebuffer(GL_FRAMEBUFFER, f.fbo);
    glGenTextures(1, &f.tex);
    glBindTexture(GL_TEXTURE_2D, f.tex);
    glTexImage2D(GL_TEXTURE_2D, 0, hdr ? GL_RGBA16F : GL_RGBA8, w, h, 0, GL_RGBA, hdr ? GL_HALF_FLOAT : GL_UNSIGNED_BYTE, nullptr);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, repeat ? GL_REPEAT : GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, repeat ? GL_REPEAT : GL_CLAMP_TO_EDGE);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, f.tex, 0);
    if (depthTex) {
        glGenTextures(1, &f.depth);
        glBindTexture(GL_TEXTURE_2D, f.depth);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_DEPTH_COMPONENT24, w, h, 0, GL_DEPTH_COMPONENT, GL_UNSIGNED_INT, nullptr);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D, f.depth, 0);
    }
    GLenum st = glCheckFramebufferStatus(GL_FRAMEBUFFER);
    if (st != GL_FRAMEBUFFER_COMPLETE) {
        TraceLog(LOG_ERROR, "FBO incomplete (0x%04x) %dx%d hdr=%d -> retry RGBA8", st, w, h, (int)hdr);
        if (hdr && !depthTex) {
            glBindFramebuffer(GL_FRAMEBUFFER, 0);
            glDeleteFramebuffers(1, &f.fbo); glDeleteTextures(1, &f.tex); f.fbo = f.tex = 0;
            return makeFbo(w, h, false, false, repeat);
        }
    }
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    return f;
}

Fbo makeDepthFbo(int w, int h) {
    Fbo f; f.w = w; f.h = h; f.hdr = false;
    glGenFramebuffers(1, &f.fbo);
    glBindFramebuffer(GL_FRAMEBUFFER, f.fbo);
    glGenTextures(1, &f.depth);
    glBindTexture(GL_TEXTURE_2D, f.depth);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_DEPTH_COMPONENT24, w, h, 0, GL_DEPTH_COMPONENT, GL_UNSIGNED_INT, nullptr);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_COMPARE_MODE, GL_COMPARE_REF_TO_TEXTURE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_COMPARE_FUNC, GL_LEQUAL);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D, f.depth, 0);
    { GLenum none = GL_NONE; glDrawBuffers(1, &none); }
    GLenum st = glCheckFramebufferStatus(GL_FRAMEBUFFER);
    if (st != GL_FRAMEBUFFER_COMPLETE) TraceLog(LOG_ERROR, "shadow FBO incomplete 0x%04x", st);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    f.tex = 0;
    return f;
}

void delFbo(Fbo& f) {
    if (f.fbo) glDeleteFramebuffers(1, &f.fbo);
    if (f.tex) glDeleteTextures(1, &f.tex);
    if (f.depth) glDeleteTextures(1, &f.depth);
    f = Fbo();
}

void bindTarget(const Fbo* f, int w, int h) {
    glBindFramebuffer(GL_FRAMEBUFFER, f ? f->fbo : 0);
    if (f) {
        glViewport(0, 0, f->w, f->h);
    } else {
        glViewport(0, 0, w, h);
    }
}

void bindTex(GLuint tex, int unit) {
    glActiveTexture(GL_TEXTURE0 + unit);
    glBindTexture(GL_TEXTURE_2D, tex);
}

void bindTexShadow(GLuint tex, int unit) {
    glActiveTexture(GL_TEXTURE0 + unit);
    glBindTexture(GL_TEXTURE_2D, tex);
}

GLuint fullscreenVao() { return sFullVao; }

void drawFullscreen() {
    glBindVertexArray(sFullVao);
    glDrawArrays(GL_TRIANGLES, 0, 3);
    glBindVertexArray(0);
}

void setViewport(int w, int h) { glViewport(0, 0, w, h); }

GLuint makeTextureRGBA(int w, int h, const uint8_t* pixels, bool repeat, bool linear) {
    GLuint t = 0;
    glGenTextures(1, &t);
    glBindTexture(GL_TEXTURE_2D, t);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, pixels);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, linear ? GL_LINEAR : GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, linear ? GL_LINEAR : GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, repeat ? GL_REPEAT : GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, repeat ? GL_REPEAT : GL_CLAMP_TO_EDGE);
    glBindTexture(GL_TEXTURE_2D, 0);
    return t;
}

// ---------------------------------------------------------------- procedural noise texture (tileable)
static float tileNoise(float x, float y, int period, uint32_t seed) {
    int x0 = (int)floorf(x), y0 = (int)floorf(y);
    float fx = x - x0, fy = y - y0;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    auto h = [&](int ix, int iy) {
        ix = ((ix % period) + period) % period; iy = ((iy % period) + period) % period;
        return hashf((uint32_t)(ix * 73856093) ^ (uint32_t)(iy * 19349663) ^ seed);
    };
    float a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
    return lerpf(lerpf(a, b, fx), lerpf(c, d, fx), fy);
}
static float tileFbm(float u, float v, int basePeriod, int octaves, uint32_t seed) {
    float sum = 0, amp = 0.5f, norm = 0; int p = basePeriod;
    for (int o = 0; o < octaves; o++) {
        sum += amp * tileNoise(u * p, v * p, p, seed + (uint32_t)o * 977u);
        norm += amp; amp *= 0.5f; p *= 2;
    }
    return sum / norm;
}

GLuint makeNoiseTex() {
    const int N = 256;
    static std::vector<uint8_t> px((size_t)N * N * 4);
    for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) {
        float u = (x + 0.5f) / N, v = (y + 0.5f) / N;
        float r = tileFbm(u, v, 4, 4, 11u);
        float g = tileFbm(u, v, 8, 3, 23u);
        float b = hashf((uint32_t)(x * 1973 + y * 9277 + 7));
        float a = tileFbm(u, v, 32, 2, 41u);
        uint8_t* p = &px[(size_t)(y * N + x) * 4];
        p[0] = (uint8_t)(clampf((r - 0.5f) * 1.6f + 0.5f, 0, 1) * 255);
        p[1] = (uint8_t)(clampf((g - 0.5f) * 1.6f + 0.5f, 0, 1) * 255);
        p[2] = (uint8_t)(b * 255);
        p[3] = (uint8_t)(clampf((a - 0.5f) * 1.6f + 0.5f, 0, 1) * 255);
    }
    return makeTextureRGBA(N, N, px.data(), true, true);
}

void setBlend(int mode) {
    if (mode == 0) { glDisable(GL_BLEND); return; }
    glEnable(GL_BLEND);
    if (mode == 1) glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    else if (mode == 2) glBlendFunc(GL_ONE, GL_ONE);
    else glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
}

void setDepth(bool test, bool write) {
    if (test) glEnable(GL_DEPTH_TEST); else glDisable(GL_DEPTH_TEST);
    glDepthMask(write ? GL_TRUE : GL_FALSE);
}

void setCull(int mode) {
    if (mode == 0) { glDisable(GL_CULL_FACE); return; }
    glEnable(GL_CULL_FACE);
    glCullFace(mode == 1 ? GL_BACK : GL_FRONT);
}

} // namespace gfx
