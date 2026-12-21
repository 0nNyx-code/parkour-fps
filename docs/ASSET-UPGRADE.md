# Asset upgrade: smoothing/bevel pass (decor + levels)

Status: done 2026-12-19 for **24/24 decor GLBs** and **16/16 level GLBs**.
This is a visual shading/edge pass, **not** a high-poly retopo/bake. It does not
add new sculpt detail; the base models are still low-poly/stylized.

## Tool

Blender 4.5.9 LTS, headless. Script:
`tools/blender_smooth_glb.py`.

Per mesh it:

1. groups objects by mesh datablock so shared meshes stay shared (prevents
   duplicate glTF primitives/draw calls);
2. applies **Smooth by Angle 35°** (hard edges stay sharp, curved surfaces smooth);
3. adds a small **Bevel** on angle edges (width `clamp(max_dim * 0.002, 0.004, 0.06)`,
   2 segments, harden normals) for hard-surface props;
4. adds a **Weighted Normal** modifier (area-weighted, keeps sharp);
5. applies modifiers and exports GLB (+Y up, materials/images preserved).

Special cases:

- `decor-pp/ac-google.glb`: **no bevel**. Bevel expanded it 1,462 → 5,161 tris
  and 29.2 → 167.4 KB; the no-bevel pass keeps 1,462 tris and 65.2 KB.
- All level GLBs: **no bevel**. Bevel would increase core geometry; the no-bevel
  pass keeps the exact mesh/primitive/tri count and slightly reduces file size.
- Armature/skinned or shape-key meshes are skipped (none found in these assets).

Container workaround for this machine (Blender needs `libSM.so.6`, `libICE.so.6`,
`libGL.so.1`; the debs are extracted under `/opt/data/libs`):

```bash
export LD_LIBRARY_PATH=/opt/data/libs/usr/lib/x86_64-linux-gnu:/opt/data/blender-4.5.9-linux-x64/lib/mesa
BL=/opt/data/blender-4.5.9-linux-x64/blender
```

On a normal machine, use `blender` directly.

## Commands

```bash
# decor (bevel + smooth + weighted normals)
$BL -b --factory-startup --python tools/blender_smooth_glb.py -- \
  --input public/decor-kenney --output /tmp/decor-out --angle 35 --segments 2

# AC special case: no bevel
$BL -b --factory-startup --python tools/blender_smooth_glb.py -- \
  --input public/decor-pp/ac-google.glb --output /tmp/ac-out --no-bevel

# levels: no bevel (preserve topology/tris)
$BL -b --factory-startup --python tools/blender_smooth_glb.py -- \
  --input public/levels --output /tmp/levels-out --no-bevel --angle 35
```

The script mirrors subdirectories when `--input` is a directory. For a single
file, the output is written directly under `--output`.

## Results

### Decor (24 files)

- Triangles: **17,474 → 20,962** (+19.9%).
- Bytes: **1,230,412 → 1,263,068** (+2.7%).
- Mesh/primitive counts preserved for all shared-mesh assets (crane 11/11,
  watertower 11/11, radar 16/16, observatory 13/13, dumpster 3/3).
- Examples:

| Asset | Tris | Bytes |
|---|---:|---:|
| `building-a` | 1,252 → 1,307 | 108.7 → 104.8 KB |
| `building-skyscraper-b` | 1,592 → 2,486 | 135.2 → 132.4 KB |
| `chimney-medium` | 160 → 236 | 14.7 → 24.2 KB |
| `roof-antenna-quaternius` | 492 → 951 | 28.7 → 42.0 KB |
| `crane` | 380 → 380 | 31.2 → 29.7 KB |
| `watertower` | 1,940 → 1,940 | 76.9 → 76.9 KB |
| `ac-google` (no bevel) | 1,462 → 1,462 | 29.9 → 65.2 KB |

The AC size increase is from custom normals/smooth shading, not extra triangles.

### Levels (16 files)

- Total triangles: **252,478 → 252,478** (unchanged).
- Bytes: **8,940,628 → 8,911,028** (−0.3%).
- Mesh/primitive/material/image counts identical for every level.
- Examples: level 1 16,322 tris (622.9 → 615.7 KB), level 2 15,920
  (557.5 → 549.3 KB), level 8 15,310 (606.0 → 602.6 KB), level 16 18,158
  (644.1 → 641.9 KB).

## Runtime pass (source change)

Separately from the Blender export, `src/world/level.ts` now applies a runtime
normal pass on every level load:

- clone the mesh, delete `normal/uv/uv1/color/tangent`;
- `BufferGeometryUtils.toCreasedNormals` with `SMOOTH_CREASE = 60°`;
- `retextureGeometry` restores world-scale UV and a soft vertex-color AO.

This welds split low-poly vertices and smooths facets under 60° while keeping
90° architecture edges crisp. It does not change topology or triangle count.
It applies to level geometry (and decor embedded in the level); externally
loaded decor uses the Blender 35° pass. If you want a uniform 35° look, change
`SMOOTH_CREASE` in `level.ts` and rerun the 16-level QA.

Related render/quality changes:

- `PCFShadowMap` is explicit (r186 removed `PCFSoftShadowMap`);
  softness comes from `light.shadow.radius`.
- `quality.ts` v2.1: manual tier is a ceiling, not a frozen mode; `high` uses
  pixel ratio 1.25, shadow 1024, no bloom, and a total-pixel budget;
  `effectivePixelRatio` caps `w*h*pr^2`.
  Tradeoff: mobile/high loses bloom for performance; Ultra keeps it.

## Verification

- `npm run build` pass (tsc + Vite); runtime build JS `index-TM941YrE.js`
  (818.55 kB / 217.21 kB gzip) with the runtime normal pass.
- All 24 decor GLBs and all 16 level GLBs return HTTP 200 from `dist/`.
- Browser QA with the runtime pass: fresh menu; `parkour.start(i)` for
  i = 0..15 all reach `playing` with the correct `LEVEL n — ...` HUD and
  non-empty level root; no "Gagal memuat level"; menu returns with last level 16.
- Mobile emulation 390×844 DPR2 with touch: touch UI hidden in menu, visible
  while playing; levels 1/8 play; no horizontal overflow.
- Screenshots: `docs/qa/menu-desktop.png`, `level1-desktop.png`,
  `level8-desktop.png`, `level16-desktop.png`, `menu-mobile.png`,
  `play1-mobile.png`.
- No visual eyeball was possible in this session (image-vision quota exhausted);
  the evidence is mesh/file metrics plus load/play QA and screenshots, not a
  human visual review.

## References

- [Blender glTF 2.0 exporter manual](https://docs.blender.org/manual/en/5.1/addons/import_export/scene_gltf2.html) — apply modifiers/normals and export settings.
- [Blender retopology/sculpt/bake workflow](https://docs.mint.gg/guides/blender-addons-retopology-and-sculpting-workflow) — high-poly-to-low-poly normal/AO bake and cage/margin workflow.
- [Blender for the Web: Three.js](https://threejsresources.com/3d-software/blender-for-web) — web budgets (hero <150k tris/2 MB, textures ≤2048), retopo/bake, draw calls.
- [Optimize GLB for the Web: Draco, Meshopt, KTX2](https://app.cinevva.com/guides/optimize-glb-for-web) — compression, mobile texture VRAM, prop/hero triangle targets.
- [How to Optimize Game Assets for Three.js](https://www.meshy.ai/tutorials/game-asset-optimization) — per-platform prop/hero tri and texture budgets.
- [Lightweight Three.js & WebGL guide](https://goodhandover.co.uk/guides/threejs-webgl-performance-guide/) — mobile/desktop tris, draw calls, texture sizes, compression.

## What this is not / next

- Not photoreal/AAA; low-poly stylized base remains.
- No KTX2/Basis/ASTC texture compression, Draco/Meshopt, LOD, or occlusion culling.
- No texture-resolution upgrade; the smoothing changes normals/edges, not albedo detail.
- Core level geometry remains low-poly. Next phase for a “serious” look:
  high-poly source → retopo → normal/AO/curvature bake → texture compression →
  LOD/perf budget, then device test. Do not apply a blind bevel to every hero
  mesh; tune angle/width per asset.
- Runtime headless `renderer.info` was constant across levels (likely stale/rAF
  throttling), so it was not used as a before/after regression proof. Measure
  draw calls/tris in a foreground tab or on device if you need a perf delta.