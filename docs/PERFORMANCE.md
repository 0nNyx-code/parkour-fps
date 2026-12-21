# Performa & Optimasi PARKOUR//ZERO

Data di bawah dari pengujian Chrome headless pada repo ini: desktop
1280×720 DPR1 dan mobile emulation 390×844 DPR2. `emaMs` adalah estimasi frame
time dari quality controller; 16.7 ms ≈ 60 fps. Ini **bukan** hasil perangkat
fisik — HP nyata bergantung GPU/RAM/driver, tapi tier adaptif akan menyesuaikan.

## Angka

| Kondisi | Draw call | Triangle | Frame | Tier / pixel ratio |
|---|---:|---:|---:|---|
| Desktop level 1, sebelum optimasi | ~208 | ~44k | 16.7 ms | ultra / 1 |
| Desktop level 1, sesudah optimasi | **165** | **40.7k** | 16.7 ms | ultra / 1 |
| Desktop level 8 | ~168 | ~37.5k | 16.7 ms | ultra / 1 |
| Desktop level 16 | ~168 | ~37.5k | 16.7 ms | ultra / 1 |
| Mobile menu (DPR2) | 96–99 | ~22.7k | 16.7 ms | high / 1.5 |
| Mobile bermain (DPR2) | 144–153 | ~33–36k | 16.7 ms | high / 1.5 |
| Mobile sebelum optimasi | ~196 | ~40k | — | high / 1.5 |

Perubahan utama: draw call level 1 desktop 208 → 165; casters shadow level 28
→ 9; objek latar (32 mesh) kehilangan shadow. Triangle tetap rendah (~40k), jadi
beban utama adalah draw call/CPU overhead, bukan vertex count.

Target rekomendasi mobile dari panduan engine: <100 draw call. v2 di atas itu
untuk desktop/ukuran besar; mobile 144–153 masih di atas target ideal, tetapi
60 fps di emulation dan beban tri rendah. Backlog untuk menembus <100 ada di
bagian bawah.

## Teknik yang dipakai

1. **Frustum culling** — Three.js membuat back-face/frustum culling per objek.
   Mesh statis yang digabung tidak ikut digambar bila di luar frustum.
2. **Merge statis** — `src/world/merge.ts` menggabungkan geometri statis per
   bahan/kotak (cell 200), memanggil `mergeStatic` untuk level dan dekor.
3. **Instancing kota jauh** — `src/world/city.ts` memakai `InstancedMesh` per
   sektor (240 instance) dan `farCity` terpisah; banyak bangunan jadi satu draw
   call.
4. **Pembatasan shadow** — `src/game/perf.ts` mematikan `castShadow` untuk:
   objek latar (kota/farCity/sky/partikel) dan mesh level kecil/dekor
   (<250 tri atau nama orb/crystal/glow/beam/etc). Struktur besar tetap
   menyumbang bayangan. Hasil: casters level 28 → 9.
5. **Adaptive quality** — `src/render/quality.ts` memakai EMA frame time dan
   tier (ultra/high/balanced/battery). Tier mengubah pixel ratio, bloom/FXAA,
   shadow map, glow, dan direct lighting. Auto turun jika frame >26 ms dan naik
   kembali setelah stabil >14 s (dengan batas ceiling saat boot).
6. **Post-processing** — `src/render/postfx.ts` pakai composer/render target;
   tier matikan bloom/FXAA atau pakai mode direct hemat. Pixel ratio dibatasi
   per tier (1×/1.25×/1.5×/2×).
7. **Pause saat hidden** — `visibilitychange` mem pause game, menghemat baterai.
8. **Renderer** — `antialias: false` + FXAA di tier non-battery,
   `powerPreference: 'high-performance'`, shadow PCFSoft, shadow map 512–2048.
9. **Texture** — anisotropy 4, wrap repeat, peta normal/rough terpisah; masih
   JPEG/PNG di GLB, belum KTX2/ASTC.

Yang **belum** dipakai: occlusion culling (butuh bake/hierarchy), LOD
(distance-based mesh swap), KTX2/Basis/ASTC, dan penggabungan mesh viewmodel/legs.
Alasannya: level procedural, occlusion bake custom baru bernilai jika level besar;
viewmodel/legs punya animasi rig sehingga merge harus per-segment; KTX2 butuh
transcoder/pipeline tambahan. Semua ada di backlog, bukan penghalang playability.

## Cara memprofili

- Di browser: buka game, main, lalu cek
  `window.parkourPerf` → `{tier, emaMs, pr, calls, tris, programs, state}`.
- QA hook lain: `window.parkour.setTier('battery'|'ultra'|...)` untuk membandingkan,
  `window.parkour.setCam(...)` untuk kamera bebas, `window.parkour.pick()` untuk
  raycast.
- Chrome DevTools → Performance: catat 5–10 detik bermain, lihat main thread,
  GPU/raster, dan frame time. DevTools → Rendering: FPS meter / paint flashing.
- Bandingkan tier: `?tier=ultra`, `?tier=high`, `?tier=balanced`, `?tier=battery`
  (boot mengindeks tier), atau lewat Settings → Kualitas Grafis.
- Mobile nyata: pakai remote debugging Chrome DevTools (`chrome://inspect`) dan
  catat FPS/draw call di perangkat target; emulation DPR2 hanya proxy.

## Target & backlog

- Target: 60 fps di HP kelas menengah, <100 draw call, <100k tri, memori tekstur
  wajar. Saat ini 144–165 call / ~33–41k tri / 16.7 ms di ukuran uji.
- Untuk turun draw call:
  1. Merge viewmodel per segment (elbow/wrist/finger) dan legs per rigid body —
     hemat perkiraan 20–30 call, tapi wajib cek animasi.
  2. KTX2/Basis (ASTC/ETC1S) + compres GLB (meshopt/Draco, bukan keduanya) —
     kecilkan memori/bandwidth, bukan hitungan draw call.
  3. Occlusion culling untuk level/bangunan besar (bake atau GPU hierarki);
     baru bernilai jika ada banyak objek yang tersetubuhi.
  4. LOD untuk kota/dekor jauh dan level besar; farCity sudah instanced.
  5. Audit material/program: 30–43 program; ganti material serupa / kurangi
     varian shader bila perlu.
- Jangan menambahkan efek (bloom/SSAO/glow) lagi tanpa ukur dulu: fill rate dan
  pass tambahan bisa lebih mahal di mobile daripada draw call.

## Catatan ukuran

`public/` ~17 MB (level GLB ~8.6 MB, HDRI ~5.8 MB, decor ~1.2 MB, texture/
thumbnail sisanya). APK final perlu diukur dari artifact CI; kompresi gambar/
KTX2 dan pembersihan asset belum dipakai dapat menurunkan ukuran. Untuk
rilis/handoff, sertakan ukuran dist/APK nyata dan target (mis. <60 MB APK) di
`HANDOFF.md`.