# PARKOUR//ZERO v3 — GOSGILA Campus Trials

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

Parkour FPS 3D yang di-remake **dari nol** dengan **C++20 + raylib (OpenGL ES 3.0)**, satu kode untuk **Web (WebGL2 / PWA)** dan **Android (arm64 APK)**.
Inspirasi gameplay: *Under The Red Sky* (Dedra Games × Federico) — lari secepat mungkin, wall-run, panjat, lompat di timing yang pas.
Gaya visual: **shader-Minecraft yang cerah** (langit biru, awan prosedural, panel keramik putih GOSGILA, kaca teal, blok hijau, neon cyan) + motion blur, bloom, god rays, FXAA, ACES, dan dynamic resolution — tetap ringan di HP.

> Catatan: file `docs/*.md` lama (v2, TypeScript/Three.js) tidak dipakai lagi. Mulai dari v3.

---

## 1. Fitur

### Gameplay
- **8 trial** (ORIENTASI → ZERO) dengan tema atmosfer berbeda (semua cerah, tanpa filter oranye).
- Mekanik: **double jump, wall-run + wall-jump, slide, mantle otomatis, boost pad, jump pad, platform bergerak, laser berjangka, orb, checkpoint, garis finish**.
- **Peringkat S/A/B/C** berdasarkan par time, rekor terbaik + orb tersimpan lokal (file di Android, `localStorage` di web), layar hasil dengan animasi medali.
- Pause menu, reset cepat (R / tombol ↺), HUD: timer, par, PB, orb, speed meter, toast checkpoint.
- Kontrol: keyboard/mouse (desktop) & **layar sentuh** (joystick kiri + LOMPAT / SLIDE kanan; mode sentuh otomatis di HP).

### Renderer (custom di atas raylib `rlgl`)
| Teknik | Detail |
|---|---|
| **Chunked world** | Mesh level dipecah per sel grid; 1 draw call per material-range per chunk. Rata-rata **20–90 draw call/frame**, 6–9 rb segitiga. |
| **Frustum culling** | AABB chunk diuji terhadap frustum kamera tiap frame (statistik di log: `cullF`). |
| **Occlusion/adjacency culling** | Sel yang tidak terlihat dari sel pemain (garis pandang grid + BFS adjacency) di-skip (`cullO`). |
| **Shadow map** | Depth 512/1024, PCF 4–8 tap, texel-snapped biar tidak bergetar, hanya chunk di frustum cahaya. |
| **Uber shader** | Material prosedural dari vertex (tanpa tekstur berat): keramik panel 1.6 m + bevel/seam, concrete, graphite, metal brushed, foliage + angin, menara jauh dengan grid jendela, lantai tactile, neon emissive, rubber, suit, cloth. |
| **Sky shader** | Gradien zenith/horizon + awan FBM 2 lapis + halo matahari, semua fullscreen 1 tri. |
| **Glass/water & hologram** | Pass transparan sendiri; papan nama 3D = atlas teks yang di-render runtime, additive + scanline. |
| **Post** | Motion blur kamera (reproyeksi depth + prevVP, viewmodel di-skip), bloom 5 level, god rays, ACES tonemap, grading (sat/contrast/tint), vignette, grain, chromatic aberration, speed lines. |
| **Anti-aliasing** | FXAA. |
| **Dynamic resolution** | Skala internal 55–100% menyesuaikan frame time (bisa dipaksa 60/75/100% di Pengaturan). |
| **Kualitas** | 3 tier: HEMAT (0.62x, shadow 512, bloom/mb/fxaa off) · SEIMBANG (0.8x, 1024) · ULTRA (1.0x, god rays on). |
| **Lain-lain** | Partikel GPU (additive, 1500 quad), viewmodel lengan prosedural dengan animasi lari/slide/wall-run/mantle, save/load, cel-shaded tidak dipakai — tetap PBR-ish ringan. |

### Menu & UI
- Menu utama **"GOSGILA CAMPUS OS"**: scene 3D hidup (patung di podium, pohon, menara), orbit kamera sinematik, panel kaca, kartu *Trial Pilihan* dengan data par/rekor/orb, ticker berjalan, jam sesi, scanline halus, animasi pemilihan coral.
- Font: Bebas Neue (display), Space Grotesk (UI), Chakra Petch (mono timer) — semua OFL.
- **Renderer teks sendiri** (atlas RGBA + quad batch via GL mentah) karena jalur font bawaan raylib rusak di GLES3/WebGL2 — lihat `src/ui.cpp`.
- Layar: Menu, Pilih Trial (8 kartu), Pengaturan (kualitas, skala, sensitivitas, volume, invert Y, mode sentuh, FPS), Cara Main (8 kartu mekanik), Loading, HUD, Jeda, Hasil.
- **PWA web**: `manifest.webmanifest` + `sw.js` (offline cache) + ikon; tap pertama di HP → fullscreen + kunci landscape; DPR dibatasi (1.35) demi performa.

### Audio
- **Prosedural 100%** (`tools/make_audio.py`, numpy → WAV → OGG): 20 SFX (jump, double jump, land, slide, wall-run, orb, checkpoint, finish, rank, fall, boost, pad, laser, dst.) + 2 lagu loop (menu 92 BPM ambient-synth, lari 128 BPM drive). Total ±1.1 MB.
- Volume musik/SFX diatur di Pengaturan.

---

## 2. Struktur

```
v3/
  src/
    core.h        tipe dasar, Vert 32 byte, material enum, utils
    gfx.h/.cpp    helper GL (shader compile, FBO, texture, noise, blend/cull/depth)
    world.h/.cpp  builder mesh chunked, solid AABB, mover, ramp, wallrun, pads, orb, laser, sign, culling sel
    render.h/.cpp pipeline render (shadow → sky → opaque → glass → holo → partikel → viewmodel → post)
    levels.cpp    tema atmosfer + 8 trial + menu world (semua geometri prosedural)
    player.h/.cpp controller (kasir fisika AABB, state machine), kamera, viewmodel lengan
    fx.h/.cpp     partikel (additive billboard)
    audio.h/.cpp  wrapper raylib audio (musik stream + sfx)
    ui.h/.cpp     font atlas kustom, semua layar UI, HUD, kontrol sentuh
    app.h         state aplikasi (screen, settings, progress)
    main.cpp      loop utama, state machine layar, transisi fade, input, save/load, kualitas
    test_main.cpp harness lama untuk debugging renderer (tidak ikut build game)
  assets/models/   *.pzmesh (hasil convert bob) + src/*.pipe (sumber model bob) + fonts/ audio/
  shaders/        20 file GLSL ES 3.0 (uber, sky, glass, holo, part, mb, bloom_*, godray, fxaa, composite, …)
  tools/          embed_shaders.py, build_web.sh, build_android.sh, make_audio.py, bob_to_pzmesh.py
  web/            shell.html, manifest, sw.js, icons, output build (index.*)
  assets/         fonts/ + audio/ (di-generate)
  android/        AndroidManifest.xml, res/ (ikon, tema), build.gradle, settings.gradle, cpp/CMakeLists.txt
  README.md
```

---

## 3. Kontrol

| Aksi | Desktop | HP (sentuh) |
|---|---|---|
| Gerak | `WASD` / panah | joystick kiri (muncul di mana saja di kiri) |
| Lihat | mouse (klik dulu untuk kunci kursor) | geser di sisi kanan |
| Lompat / double jump | `Space` | tombol **LOMPAT** |
| Slide (tahan) | `C` / `Ctrl` / `S` | tombol **SLIDE** |
| Reset ke checkpoint | `R` | tombol **↺** (kanan atas) |
| Jeda | `Esc` / `P` | tombol **II** (kanan atas) |
| Wall-run | terbang menempel ke panel biru, otomatis | sama (auto) |
| Wall-jump | `Space` saat wall-run | **LOMPAT** saat wall-run |
| Mantle | otomatis di tepi yang bisa digapai | otomatis |

Tips: di menu, `W/S` + `Enter`, atau klik; `←/→` untuk ganti kartu *Trial Pilihan*.

---

## 4. Build

### Web (Emscripten)
```bash
# butuh emsdk (em++ di PATH) + raylib web static (RAYLIB_LIB / RAYLIB_SRC bisa di-override)
bash v3/tools/build_web.sh v3/web game
# hasil: v3/web/index.html + index.js + index.wasm + index.data  → serve dengan http server apa pun
```
CI: `.github/workflows/v3-build.yml` (job **web**) — install emscripten, build raylib web (commit `0a77048`), build game, upload artifact `parkour-zero-v3-web`.

### Android (arm64-v8a, minSdk 24)
```bash
# butuh NDK (r30 disarankan), JDK 17+, Android SDK 35, Gradle 8.7+
export ANDROID_NDK_HOME=/path/to/ndk
bash v3/tools/build_android.sh          # siapkan raylib android + cek link libmain.so
bash v3/tools/build_android.sh --gradle # build APK debug
# APK: v3/android/build/outputs/apk/debug/*.apk
```
- `tools/build_android.sh` mengunduh & build raylib static (source commit `0a77048`) otomatis kalau belum ada.
- `android/cpp/CMakeLists.txt` meng-compile `src/*.cpp` ke `libmain.so` (NativeActivity, `-u ANativeActivity_onCreate`, `-Wl,--wrap=fopen` untuk asset manager raylib).
- Gradle task `syncAssets` menyalin `v3/assets` ke `assets/assets` (path yang dicari game: `assets/fonts/...`, `assets/audio/...`).
- CI: `.github/workflows/v3-build.yml` (job **android**) — Java 17, NDK 27.0.12077973, CMake 3.22.1, Gradle 8.9 → artifact **parkour-zero-v3-apk**.
- Aturan proyek tetap: **jangan build APK di HP**; pakai GitHub Actions.

### Regenerasi audio/shaders
```bash
python3 v3/tools/make_audio.py        # → v3/assets/audio/*.ogg (butuh numpy + ffmpeg libvorbis)
python3 v3/tools/embed_shaders.py     # shaders/*.glsl → src/shaders_gen.h
```
`build_web.sh` sudah otomatis menjalankan `embed_shaders.py`. Untuk Android, jalankan manual dulu kalau shader berubah.

---

## 5. Status verifikasi (terakhir diuji di sandbox)

- Web build OK; diuji di Chromium headless (WebGL2/SwiftShader): menu, pilih trial, 8 trial termuat, gerak/lompat, orb, pause, HUD, touch UI (emulasi 844×390), audio stream termuat.
- Android: `libmain.so` arm64 **ter-compile & ter-link** dengan NDK r30 (1.77 MB). APK penuh belum di-build di sandbox (Gradle butuh RAM lebih; jalankan CI).
- Statistik frame tipikal (desktop headless, skala 0.8): 20–90 draw call, 6–9 rb segitiga, culling frustum/sel aktif.

## 6. Batasan yang diketahui / ide lanjutan
- Geometri & aset dibuat prosedural di kode (tanpa Blender di sandbox); bisa di-upgrade dengan model GLB/Blender (importer `rmodels` raylib) bila diperlukan.
- Tabrakan memakai AABB + ramp/wallrun volume; belum ada physics engine penuh.
- Musik/SFX disintesis; belum ada mastering stereo.
- Belum ada leaderboard online / cloud save (save lokal).
- Ikon & splash Android memakai ikon persegi (belum adaptive icon).

---

## 7. Aset 3D dari **bob** (bob CAD/pathtracer)

Semua prop hero sekarang di-model dengan [bob](https://github.com/bndrwe/bob) (`bob 0.1.10`, satu binary 1.1 MB) lalu di-convert ke format mesh game.

| Model | File | Tri | Dipakai di |
|---|---|---|---|
| **THE RUNNER** (patung runner, 1.79 m + plinth) | `runner.pzmesh` | 9.0k | menu utama (podium panggung) |
| **GOSGILA beacon** (obelisk 3.4 m + neon fins + lampu merah) | `beacon.pzmesh` | 1.7k | pinggir panggung menu, kiri-kanan tiap finish arch |
| **Z-EYE camera drone** (1.4 m, fan bercahaya) | `drone.pzmesh` | 1.6k | melayang di dekat start tiap trial, di atas finish arch, 4 ekor di menu |
| **Finish arch** (gapura 5.1 m, half-torus + neon rim + keystone emas) | `arch.pzmesh` | 2.0k | menggantikan gate finish prosedural di 8 trial |
| **Runner gauntlet** (lengan first-person: sleeve, armor plate, cuff neon, fist) | `gauntlet.pzmesh` | 2.1k | viewmodel tangan pemain (kiri & kanan) |

Sumber bob: `assets/models/src/*.pipe` (satu file per model, Z-up, meter) — render preview di `docs/shots/bob_*.png`.

### Alur kerja
```bash
# 1) install bob (sekali)
curl -fsSL https://raw.githubusercontent.com/bndrwe/bob/main/tools/install.sh | sh

# 2) dari assets/models/src/*.pipe: cek + render + export GLB (semua part + kamera/lampu)
cd v3/assets/models
bob eval --out out/runner.glb --scene --render out/runner.png --size 640x800 --spp 32 src/runner.pipe
bob eval --out out/beacon.glb --scene src/beacon.pipe      # dst.

# 3) GLB -> .pzmesh (32-byte Vert + index; weld vertex; opsional --flipx / --scale)
cd ../.. && python3 tools/bob_to_pzmesh.py assets/models/out/runner.glb assets/models/runner.pzmesh
python3 tools/bob_to_pzmesh.py assets/models/out/gauntlet.glb assets/models/gauntlet.pzmesh --flipx
```
Catatan pipeline:
- Export bob **harus pakai `--scene`** — tanpa itu bob hanya menulis part terakhir.
- GLB bob sudah Y-up dengan depan model = **+Z** (sama dengan game), jadi tidak perlu rotasi sumbu lagi.
- Warna bob (linear) dikonversi ke byte sRGB; material dipetakan ke MatId game: `neon→M_NEON (15)`, `ceramic→M_CERAMIC (0)`, `rubber→M_RUBBER (12)`, `graphite→M_GRAPHITE (2)`, `steel/brushed_steel→M_METAL (3)`; kaca/air ke pass transparan.
- Runtime: `World::meshFile(path, pos, yawDeg, scale, tint)` (src/world.cpp) memuat `.pzmesh` lewat `LoadFileData` (web: preload MEMFS, Android: AAssetManager), menerapkan yaw+skala+tint lalu menambah segitiga ke chunk culling yang sama dengan geometri prosedural. Viewmodel gauntlet dimuat di `player::buildViewModel` (src/player.cpp) dengan transform camera-space + pose lari/slide/wall-run/mantle.
- Kalau file `.pzmesh` tidak ada, game otomatis balik ke geometri prosedural lama (fallback).

## 8. Lisensi & kredit
- Kode proyek ini (v3, termasuk source bob `assets/models/src/*.pipe`): **MITNC-1.0** (MIT + NO CLAUDE License, lihat `../LICENSE`) — MIT-style untuk semua orang kecuali Anthropic, PBC. Teks lisensi lengkap: `LICENSE` di root repo; SPDX: `LicenseRef-MITNC-1.0`.
- Pihak ketiga tetap memakai lisensinya sendiri dan tidak ikut di-relicense: raylib (zlib), font Bebas Neue / Space Grotesk / Chakra Petch (SIL OFL 1.1), bob (milik Bndrwe — hanya dipakai sebagai tool untuk membuat mesh, output mesh = karya proyek ini).
- raylib © Ramon Santamaria — zlib. Kontribusi ide visual: *Complementary Reimagined*-style shader Minecraft; gameplay terinspirasi *Under The Red Sky* (Dedra Games × Federico) — proyek ini tidak berafiliasi.
- Font: Bebas Neue (Dharma Type, OFL), Space Grotesk (Florian Karsten, OFL), Chakra Petch (Cadson Demak, OFL).
- Audio: hasil sintesis `tools/make_audio.py` (bebas dipakai di proyek ini).
