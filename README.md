# PARKOUR//ZERO — Parkour FPS 3D

Game parkour first-person 3D untuk Android/PWA: **16 level**, lompat, double
jump, wall-run, slide, boost, orb, hazard, mover, dan checkpoint. Suhu utama:
TypeScript + Three.js + Vite, dibungkus Capacitor untuk APK.

This is the v2 branch (`release/v2`): visual overhaul, menu baru, pipeline
post-processing, HDRI/IBL, kota latar instanced, optimasi mobile, dan QA
fungsional. Versi v1 tetap ada di git history.

## Cepat dipakai

```bash
npm ci
npm run dev      # dev server, biasanya http://localhost:5173
npm run build    # tsc --noEmit + vite build -> dist/
npm run preview  # preview build production
```

Untuk APK:

- Cara utama: push ke `main` (atau jalankan manual workflow
  `Build Android APK`), lalu unduh artifact/release `app-debug.apk`.
- Atau lokal: `npm run build`, `npx cap sync android`, lalu build Gradle di
  folder `android/` (butuh JDK 21 + Android SDK 35). Proyek sengaja dipakai
  GitHub Actions karena Gradle tidak muat di RAM HP.

## Fitur

- 16 level dengan gaya/tema berbeda (rooftop, wall city, tower, ferry, boost,
  moon, hazard, spiral, ring, taman, wind, pinball, relai, gauntlet, angin,
  badai).
- Mekanik: lompat, double jump, wall-run/wall-jump, slide, boost pad, jump
  pad, mover, laser/hazard, checkpoint, finish, orb/pip, bintang 1–3.
- Start menu tersusun: CTA utama (MULAI LARI/LANJUT/MAIN LAGI), kartu level
  berikutnya, progress, pengaturan, cara main, pause, complete, reset progres.
  Polanya diambil dari studi menu game (Mario Kart World, Snufkin, Hollow
  Knight, Indiana Jones, INKS/Apple, Hades) — lihat `docs/MENU-DESIGN.md`.
- Mobile: joystick analog, drag-look, tombol jump/slide besar, safe-area,
  responsive, touch UI hanya saat bermain.
- Simpan lokal (`localStorage`): settings, best time, bintang, orb, level
  terakhir, unlock.
- Kualitas otomatis: pixel ratio, bloom/FXAA, ukuran shadow, glow menyesuaikan
  FPS; tier manual Ultra/Tinggi/Seimbang/Hemat.
- Optimasi: merge statis, instancing kota jauh, frustum culling (Three.js),
  pembatasan shadow, adaptif resolusi, pause saat tab hidden.
- Aset: pass smoothing/bevel Blender pada 24 decor dan 16 level, plus runtime
  `toCreasedNormals` 60° saat load level (tri/topologi tetap). Lihat
  `docs/ASSET-UPGRADE.md`. Quality v2.1: high tier pr1.25/shadow 1024/tanpa
  bloom (Ultra tetap bloom) untuk performa mobile.

## Kontrol

| Aktivitas | Keyboard/Mouse | Touch |
|---|---|---|
| Gerak | WASD / panah | Joystick kiri |
| Lihat | Mouse (pointer lock) | Drag area kanan |
| Lompat / double jump | SPACE (tekan 2×) | ▲ / jari 2× |
| Slide / turun dinding | C atau DOWN ▼ | ▼ |
| Respawn | R | — |
| Jeda | ESC | tombol pause |

Tahan **TURUN** saat lari = slide. Di dinding bercahaya oranye = wall-run.
Baca di **CARA MAIN** untuk detail level/hazard.

## Performa terukur (Chrome, headless)

Skala: desktop 1280×720, mobile 390×844 DPR2. Angka sebelum/sesudah optimasi
shadow di level 1:

| Kondisi | Draw call | Triangle | Frame |
|---|---:|---:|---:|
| Desktop, sebelum | ~208 | ~44k | 16.7 ms |
| Desktop, sesudah (Ultra) | 165 | 40.7k | 16.7 ms |
| Mobile menu (Tinggi) | ~98 | ~23k | 16.7 ms |
| Mobile bermain (Tinggi) | 144–153 | ~33–36k | 16.7 ms |
| Level 8/16 desktop | 168 | ~37.5k | 16.7 ms |

Ini pengukuran di Chrome headless dengan viewport mobile, bukan perangkat fisik.
Angka aktual di HP bergantung GPU/RAM, tapi pipeline adaptif akan turun ke
Hemat (pixel ratio 1, tanpa bloom/post, shadow 512) bila FPS turun. Lihat
`docs/PERFORMANCE.md`.

Pass smoothing asset (Blender) menambah 17,474 → 20,962 tri di 24 decor
(+19.9%) dan mempertahankan 252,478 tri di 16 level; ukuran total publik
+2.7% decor / −0.3% level. Build dan semua 16 level sudah dijalankan; lihat
`docs/ASSET-UPGRADE.md` untuk metrik dan batasan. Metrik runtime headless
sering stale/konstan, jadi jangan pakai itu sebagai bukti delta perf; ukur
di tab foreground/perangkat.

## Struktur

```
index.html              semua layar/UI (menu, level, settings, help, pause, complete)
src/main.ts             loop, state, input, save, quality, QA hook window.parkour
src/game/              player, input, viewmodel, legs, perf, progress, levels
src/world/              level loader/merge, materials, sky/GLSL, city, particles
src/render/             pipeline post-processing, quality/adaptive tier
src/ui/                 HUD, menu/screens
public/                 level GLB, HDRI, decor, texture, thumbs, icons, manifest
tools/                  Blender headless GLB smoothing/edge pass
android/                project Capacitor (build via CI)
docs/                   ENGINE-DECISION.md, PERFORMANCE.md, MENU-DESIGN.md,
                       ASSET-UPGRADE.md
```

QA hook dev: `window.parkour.start(i)`, `.menu()`, `.pause()`, `.finish()`,
`.setTier()`, `.setCam()`, `.skipTo()`, `.pick()`, plus getter `state`,
`player`, `level`, `camera`, `scene`, `renderer`, `input`, `inputState`, dan
`window.parkourPerf` (draw call, triangle, pixel ratio, tier, EMA frame time).
Ini untuk debugging/QA, bukan fitur pemain.

## Dokumen

- `HANDOFF.md` — rencana serius untuk handoff: arsitektur, QA, build, batasan,
  keputusan engine, langkah berikutnya.
- `docs/ENGINE-DECISION.md` — riset Three.js vs Bevy/Rust, alasan tetap di
  Three.js untuk v2, dan jalur migrasi jika ingin Bevy.
- `docs/PERFORMANCE.md` — target, teknik, angka, dan cara memprofili.
- `docs/MENU-DESIGN.md` — riset start menu, pola dari game, implementasi, QA.
- `docs/ASSET-UPGRADE.md` — pass smoothing/bevel Blender untuk 24 decor dan
  16 level, metrik tri/ukuran, batasan, dan langkah berikutnya.
- `CREDITS.md` — lisensi aset ketiga pihak (CC0/CC-BY/OFL).

## Catatan

- Aset level 16/16, 48 referensi decor, 4 HDRI, 12 peta tekstur, dan 16
  thumbnail sudah diverifikasi ada. Level 8 dan 16 sudah dijalankan tanpa
  error/404; level 1 dijalankan end-to-end (main, jump, pause, complete, simpan).
  Pass smoothing Blender kini berlaku untuk 24/24 decor dan 16/16 level; semua
  16 level dijalankan ulang setelah pasca-proses, dan 24 decor + 16 level
  tersedia di `dist/` dengan HTTP 200.
- Occlusion culling belum diimplementasikan (butuh bake/occlusion volume);
  frustum culling, merge, instancing, dan pembatasan shadow sudah dipakai.
  Lihat `HANDOFF.md` untuk backlog.
- Bevy/Rust di riset belum dipakai untuk production karena Android-nya masih
  eksperimental/nightly; v2 tetap Three.js/Capacitor agar 16 level dan pipeline
  asset tidak hilang. Jalur migrasi ada di `docs/ENGINE-DECISION.md`.

## Lisensi

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

Repo ini (v2 dan v3) dilisensikan di bawah **MITNC-1.0 — MIT + NO CLAUDE License**: MIT-style untuk semua orang kecuali Anthropic, PBC (lihat [`LICENSE`](LICENSE)). SPDX: `LicenseRef-MITNC-1.0`.
Dependensi pihak ketiga (raylib — zlib, font — SIL OFL 1.1, Three.js/Capacitor di v2 — MIT) tetap dengan lisensinya masing-masing.
