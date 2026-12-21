#version 300 es
precision highp float;
precision highp sampler2DShadow;
//#include _common.glsl
in vec3 vWorld; in vec3 vLocal; in vec3 vN; in vec3 vCol; in float vAO; in float vMat; in float vFlags; in vec2 vUV; in vec4 vExt; in float vDist; in vec3 vViewDir;
out vec4 oCol;
uniform sampler2D uNoise;
uniform sampler2DShadow uShadow;
uniform mat4 uLightVP;
uniform vec3 uCamPos, uSunDir, uSunCol, uAmbSky, uAmbGround, uFogColor, uWindowCol;
uniform float uTime, uFogDensity, uShadowOn, uShadowSoft, uEmissiveScale, uFogHeight, uWindAmt, uDebugFlat, uDebugMode;

float shadowLookup(vec3 wp, vec3 n){
    if (uShadowOn < 0.5) return 1.0;
    vec4 sp = uLightVP * vec4(wp + n * 0.055, 1.0);
    vec3 s = sp.xyz / sp.w * 0.5 + 0.5;
    if (s.x < 0.004 || s.x > 0.996 || s.y < 0.004 || s.y > 0.996 || s.z > 1.0) return 1.0;
    vec2 texel = 1.0 / vec2(textureSize(uShadow, 0));
    float sum = 0.0;
    sum += texture(uShadow, vec3(s.xy + vec2(-0.55, -0.35) * texel, s.z - 0.0006));
    sum += texture(uShadow, vec3(s.xy + vec2( 0.55, -0.35) * texel, s.z - 0.0006));
    sum += texture(uShadow, vec3(s.xy + vec2(-0.35,  0.55) * texel, s.z - 0.0006));
    sum += texture(uShadow, vec3(s.xy + vec2( 0.35, -0.55) * texel, s.z - 0.0006));
    if (uShadowSoft > 0.5) {
        sum += texture(uShadow, vec3(s.xy + vec2(-1.45, -0.95) * texel, s.z - 0.0006));
        sum += texture(uShadow, vec3(s.xy + vec2( 1.45, -0.95) * texel, s.z - 0.0006));
        sum += texture(uShadow, vec3(s.xy + vec2(-0.95,  1.45) * texel, s.z - 0.0006));
        sum += texture(uShadow, vec3(s.xy + vec2( 0.95, -1.45) * texel, s.z - 0.0006));
        sum *= 0.125;
    } else sum *= 0.25;
    return sum;
}

void main(){
    if (uDebugFlat > 1.5) { oCol = vec4(1.0, 0.0, 1.0, 1.0); return; }
    if (uDebugFlat > 0.5) {
        vec3 q = uDebugMode > 0.5 ? vLocal : vWorld;
        vec3 pc = vec3(fract(q.x * 0.0625), fract(q.z * 0.0625), fract(q.y * 0.25));
        oCol = vec4(pc * 0.5 + 0.5, 1.0); return;
    }
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 wp = vWorld;
    vec3 albedo = pow(max(vCol, vec3(0.0)), vec3(2.2)) * 1.0;
    vec3 an = abs(n);
    vec2 puv = an.y > 0.62 ? wp.xz : (an.x > an.z ? wp.zy : wp.xy);
    float rough = 0.55, metal = 0.0, alpha = vAO;
    vec3 emis = vec3(0.0);
    float ao = mix(0.45, 1.0, vAO);
    int mat = int(vMat + 0.5);

    if (mat == 0) { // ceramic panels — THE GOSGILA look: crisp 1.6m white panels, bevel seams, per-panel tint
        vec2 g = puv / 1.6;
        vec2 cell = floor(g);
        vec2 f = fract(g);
        float sd = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        float seam = smoothstep(0.0, 0.030, sd);
        float bevel = smoothstep(0.030, 0.052, sd) * smoothstep(0.105, 0.060, sd);
        float tintv = 0.94 + 0.10 * pz_hash12(cell + floor(wp.y / 3.2));
        albedo *= mix(0.60, 1.0, seam) * tintv + bevel * 0.10;
        albedo *= 0.95 + 0.10 * texture(uNoise, puv * 0.9).b;
        albedo *= vec3(0.86, 0.90, 0.95);
        rough = 0.34; metal = 0.05;
        // subtle panel-normal bevel highlight
        ao *= mix(0.88, 1.0, seam);
    } else if (mat == 1) { // concrete
        float n1 = texture(uNoise, puv * 0.37).r;
        float n2 = texture(uNoise, puv * 1.9).g;
        albedo *= 0.86 + 0.26 * n1 + 0.08 * n2;
        vec2 g = puv / 2.4; vec2 f = fract(g);
        float sd = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        albedo *= mix(0.82, 1.0, smoothstep(0.0, 0.022, sd));
        rough = 0.86; metal = 0.0;
    } else if (mat == 2) { // graphite metal frame
        vec2 g = puv / 0.9; vec2 f = fract(g);
        float sd = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        float line = smoothstep(0.0, 0.05, sd);
        float n1 = texture(uNoise, puv * vec2(0.2, 2.6)).g;
        albedo *= mix(0.62, 1.0, line) * (0.88 + 0.2 * n1);
        rough = 0.38; metal = 0.65;
    } else if (mat == 3) { // brushed metal
        float streak = texture(uNoise, vec2(puv.x * 0.15, puv.y * 3.1)).g;
        albedo *= 0.84 + 0.30 * streak;
        rough = 0.22; metal = 0.9;
    } else if (mat == 4) { // carpet / fabric
        float n1 = texture(uNoise, puv * 5.0).b;
        albedo *= 0.80 + 0.34 * n1;
        rough = 0.97; metal = 0.0;
    } else if (mat == 6) { // water (opaque fallback; real water drawn in glass pass)
        albedo *= 0.9; rough = 0.08; metal = 0.0;
    } else if (mat == 7) { // foliage
        float n1 = texture(uNoise, puv * 1.3).r;
        float n2 = texture(uNoise, puv * 4.1).g;
        albedo *= 0.72 + 0.42 * n1 + 0.2 * n2;
        albedo = mix(albedo, albedo * vec3(1.10, 1.02, 0.72), n2 * 0.7);
        rough = 0.78; metal = 0.0;
        // light translucency toward sun
        emis += albedo * uSunCol * 0.10 * max(dot(-n, uSunDir), 0.0);
    } else if (mat == 8) { // holo (drawn additive in holo pass)
        albedo *= 0.25; rough = 0.5; emis = albedo * 0.2;
    } else if (mat == 9) { // far skyline tower with window grid
        vec2 wg = vec2(puv.x / 3.0, puv.y / 2.6);
        vec2 cell = floor(wg); vec2 f = fract(wg);
        float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.22, f.y) * step(f.y, 0.80);
        float lit = step(0.63, pz_hash12(cell * 1.7 + wp.y * 0.01));
        vec3 base = albedo * (0.78 + 0.22 * fract(f.y * 3.0));
        albedo = mix(base, base * vec3(0.35, 0.5, 0.72), win * 0.8);
        emis += uWindowCol * win * lit * 1.3 * uEmissiveScale;
        rough = 0.42; metal = 0.35;
    } else if (mat == 10) { // pure emissive neon strips
        emis = albedo * 2.4 * uEmissiveScale;
        albedo *= 0.15; rough = 0.4;
    } else if (mat == 11) { // tactile wayfinding floor (dots)
        vec2 g = puv / 0.30; vec2 f = fract(g) - 0.5;
        float d = length(f);
        albedo *= mix(0.74, 1.0, smoothstep(0.16, 0.30, d));
        rough = 0.55; metal = 0.05;
    } else if (mat == 12) { // rubber
        float n1 = texture(uNoise, puv * 6.0).b;
        albedo *= 0.82 + 0.26 * n1;
        rough = 0.92; metal = 0.0;
    } else if (mat == 13) { // runner suit ceramic/white
        albedo *= 0.92 + 0.10 * texture(uNoise, puv * 2.0).b;
        rough = 0.30; metal = 0.0;
    } else if (mat == 14) { // dark cloth
        albedo *= 0.88 + 0.16 * texture(uNoise, puv * 4.0).b;
        rough = 0.80; metal = 0.0;
    } else if (mat == 15) { // neon accent (suit trim / rails)
        emis = albedo * 2.8 * uEmissiveScale;
        albedo *= 0.25; rough = 0.3;
    }

    float ndl = max(dot(n, uSunDir), 0.0);
    float sh = shadowLookup(wp, n);
    float pulse = 1.0;
    if (mod(vFlags, 8.0) >= 4.0) pulse = 0.82 + 0.18 * sin(uTime * 3.6 + wp.x * 0.8 + wp.z * 0.6);
    vec3 direct = uSunCol * ndl * sh * 1.06;
    vec3 ambient = mix(uAmbGround, uAmbSky, n.y * 0.5 + 0.5) * ao;
    vec3 col = albedo * (ambient + direct) + albedo * emis * pulse;

    vec3 V = normalize(uCamPos - wp);
    vec3 H = normalize(V + uSunDir);
    float shin = mix(420.0, 12.0, rough * rough);
    float spec = pow(max(dot(n, H), 0.0), shin) * (1.0 - rough * 0.85);
    vec3 specCol = mix(vec3(1.0), albedo * 3.0, metal);
    col += specCol * uSunCol * spec * sh * ndl * (0.35 + metal * 1.4);

    // fresnel sky reflection (esp. metal/glass-ish)
    float fres = pow(1.0 - max(dot(n, V), 0.0), 5.0);
    vec3 R = reflect(-V, n);
    vec3 skyRef = pz_skyGradient(R, uAmbSky * 2.2, uFogColor) * 0.6;
    col += skyRef * fres * (1.0 - rough) * mix(0.35, 1.0, metal);

    // fog (distance + height)
    float hfog = exp(-max(wp.y - uFogHeight, 0.0) * 0.035);
    float fogF = 1.0 - exp(-vDist * uFogDensity * (0.55 + 0.45 * hfog));
    float sunAmt = pow(max(dot(-V, uSunDir), 0.0), 5.0);
    vec3 fogCol = mix(uFogColor, uSunCol * 1.3, sunAmt * 0.55);
    col = mix(col, fogCol, PZ_SAT(fogF));

    // dither
    col += (pz_hash12(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) * 0.0035;
    oCol = vec4(max(col, 0.0), 1.0);
}
