# HANDOFF — PARKOUR//ZERO v2.0

Branch: `release/v2` (selesaikan ke `main` setelah review/CI). Ini versi serius:
16 level, menu/UI lengkap, mobile touch, adaptif kualitas, dan QA fungsional.
Build web dan tsc pass. APK dihasilkan GitHub Actions saat push ke `main`.

## 1. Ringkasan

- Game: parkour FPS first-person, 16 level, lompat/double jump/wall-run/slide/
  boost/orb/hazard/mover/checkpoint.
- Stack: TypeScript + Three.js r187 + Vite, Capacitor 7 untuk Android.
- v2: menu baru, kartu level, HDRI/IBL, kota instanced, partikel, viewmodel/
  kaki animasi, post-processing, kualitas adaptif, optimasi shadow/draw call.
- Save lokal: settings, best time, bintang, orb, level terakhir/unlock.
- Ukuran `public/` ~17 MB; APK final diukur dari artifact CI.

Status build: `npm ci` + `npm run build` pass (tsc + Vite). QA browser: level 1
end-to-end, level 8/16 muat/jalan, mobile controls, settings/save, tanpa error/
404 pada skenario yang diuji.

## 2. Cepat mulai

```bash
npm ci
npm run dev        # development
npm run build      # production di dist/
npm run preview    # preview production
```

APK: push ke `main` (atau `workflow_dispatch` pada
`.github/workflows/build-android.yml`), lalu unduh artifact/release
`app-debug.apk`. CI memakai Node 22, JDK 21, Android SDK 35, dan mengubah
`versionCode` dari run number. Build lokal butuh JDK 21 + SDK 35; sengaja
tidak dipakai di HP karena Gradle berat.

Capacitor config: `appId com.nodal.parkourfps`, `appName PARKOUR//ZERO`,
`webDir dist`. App ID sengaja dipertahankan agar install/update tetap terkait
dengan build v1; app name/logo sudah v2.

## 3. Arsitektur runtime

```
index.html (UI: menu/level/settings/help/pause/complete + HUD + touch controls)
        │
src/main.ts ── loop: input → player → level fx/movers → viewmodel/legs/particles
   │                 │
   │                 └── scene: level root, sky, city, lights, particles
   │                       │
   │                       └── renderer → postfx (bloom/FXAA/direct) → canvas
   │
   ├── save/progress (localStorage) + settings
   ├── quality controller (EMA frame time → tier)
   └── QA hook window.parkour
```

- **Boot**: quality tier → sky/material library → load level (GLB) → city →
  player → apply tier/sky → menu → loop.
- **Level load**: `src/world/level.ts` memuat GLB, klasifikasi static/mover/
  hazard/laser/checkpoint/finish/orb, merge statis, pasang material/UV world-
  scale, tambah dekor/animasi, lalu `optimizeScene` untuk shadow budget.
- **Player**: `src/game/player.ts` — integrasi kontak/dinding, momentum/FLOW,
  coyote/buffer jump, double jump, wall-run/jump, slide, checkpoint/finish.
- **Input**: `src/game/input.ts` — keyboard/pointer lock dan touch joystick/
  drag-look/tombol; analog joystick = kecepatan ground sebagian.
- **Visual**: `src/world/sky.ts` shader prosedural + HDRI PMREM; `materials.ts`
  recipe PBR/UV/procedural canvas; `city.ts` instancing jauh; `particles.ts`
  debu/motes/streak; `viewmodel.ts`/`legs.ts` animasi first-person.
- **UI**: `src/ui/menu.ts` layar/transisi/kartu level/settings; `hud.ts` HUD;
  CSS responsive/touch/safe-area/reduced-motion.
- **Save**: `src/game/progress.ts`, key `parkourfps-save-v1`, migrasi quality
  `low`→`battery`/tanpa quality→auto.

## 4. Modul

| Path | Isi |
|---|---|
| `src/main.ts` | loop, state, level/city/player setup, input/save/quality, QA hook |
| `src/game/player.ts` | fisika/movement/momentum/wall/slide/checkpoint/finish |
| `src/game/input.ts` | keyboard/mouse/touch joystick/buttons |
| `src/game/viewmodel.ts`, `legs.ts` | first-person arms/legs animasi |
| `src/game/perf.ts` | pembatasan shadow/casters |
| `src/game/progress.ts` | save/settings/migrasi |
| `src/game/levels.ts` | 16 level config (par, accent, movers, pads, hazards, decor) |
| `src/world/level.ts` | loader/klasifikasi/merge/interaktif |
| `src/world/merge.ts` | merge geometri statis |
| `src/world/materials.ts` | recipe PBR/UV/procedural texture |
| `src/world/sky.ts` | shader sky + HDRI env + presets |
| `src/world/city.ts` | kota jauh instanced/atmosphere |
| `src/world/particles.ts` | debu/motes/streak |
| `src/render/postfx.ts` | composer/bloom/FXAA/direct |
| `src/render/quality.ts` | tier/adaptive resolution |
| `src/ui/menu.ts`, `hud.ts` | layar/HUD |
| `public/` | level GLB, HDRI, decor, texture, thumbs, icons, manifest |

QA hook dev (produk): `window.parkour.start(i/menu/pause/finish/skipTo/setCam/
setTier/pick)`, getter `state/player/level/camera/scene/renderer/input/
inputState`, `window.parkourPerf` (tier/ema/pr/calls/tris/programs). Dipakai
QA; bisa disembunyikan di build produksi bila diinginkan.

## 5. QA yang dilakukan (2026-12-19)

Lingkungan: Chrome headless via browser harness; desktop 1280×720 dan mobile
emulation 390×844 DPR2 dengan touch emulation. Bukan perangkat fisik.

| Skenario | Hasil |
|---|---|
| Menu/level select | 16 kartu, 1 unlocked awal, 16 thumbnail SVG muat |
| Main level 1 | playing, W → 12 m/s, lompat, pause/resume, complete |
| Complete/save | best/3 pip/orb tersimpan; HUD disembunyikan; menu kembali level berikutnya |
| Unlock | level 2 enabled setelah level 1 selesai |
| Settings | quality/sens/volume disimpan dan dipakai setelah reload |
| Menu v2 | fresh `MULAI LARI/LEVEL 01`; setelah l1 `LANJUT/LEVEL 02 · BARU`; fokus `#btn-play` desktop; glow accent; touch UI `none` di menu; tanpa overflow |
| Asset semua level | 16/16 GLB, 48 URL decor, 4 HDRI, 12 texture ada; level 8/16 dijalankan tanpa error/404 |
| Asset smoothing (Blender) | decor 24/24: 17,474→20,962 tri (+19.9%), 1.230→1.263 MB; level 16/16: 252,478 tri tetap, 8.941→8.911 MB; build pass; semua 16 level start/play; mobile 390×844 tanpa overflow |
| Runtime auto-smooth/quality v2.1 | semua 16 level start/play; mobile touch UI none→block, level 1/8 play, tanpa overflow; build JS `index-TM941YrE.js` 818.55 kB; screenshot `docs/qa/` |
| Performa desktop | level 1 165 call/40.7k tri/16.7 ms; level 8/16 ~168/37.5k |
| Performa mobile | menu ~98/23k; bermain 144–153/33–36k/16.7 ms; tier high/pr1.5 |
| Touch sentuh | touch UI tersembunyi di menu, tampil saat bermain; joystick moveY=1 → 12 m/s; jump vy>0; layout tanpa overflow |
| Error/404 | 0 error dan 0 404 pada skenario di atas |

Catatan: sesi browser headless awal bisa memberi `document.visibilityState=
hidden` sehingga rAF tertahan; itu artifact testing, bukan bug game. Tab harus
di-front/di-visible saat mengukur FPS. Mobile load di emulation bisa ~20–25 s
karena 17 MB asset/software rendering; perangkat nyata biasanya lebih cepat.
Pass smoothing belum di-eye-check karena kuota vision habis; bukti yang ada
adalah metrik mesh/file + QA load/play, bukan review visual manusia.

## 6. Performa

- Desktop level 1: 165 draw call / 40.7k tri / 16.7 ms; level 8/16 ~168/37.5k.
- Mobile bermain: 144–153 call / 33–36k tri / 16.7 ms (tier high, pr1.5).
- Sebelum optimasi: ~208 desktop / ~196 mobile; casters shadow level 28 → 9.
- Teknik: merge statis, instancing kota jauh, frustum culling (Three.js),
  shadow budget (`perf.ts`), adaptive quality/pixel ratio, pause hidden,
  antialias off + FXAA, shadow 512–2048.
- Belum: occlusion culling, LOD, KTX2/ASTC, merge viewmodel/legs. Lihat
  `docs/PERFORMANCE.md` untuk detail dan backlog.
- Target <100 call mobile belum tercapai (144–153), tapi 60 fps di emulation
  dengan tri rendah; prioritas berikutnya merge viewmodel/legs/KTX2.
- Pass smoothing: decor +3,488 tri total (17,474→20,962), level tri tetap;
  shared mesh/primitive tetap terjaga. Metrik runtime headless konstan/stale,
  jadi ukur delta di tab foreground atau perangkat.
- Runtime auto-smooth 60° tidak mengubah tri/topologi; high tier memakai pr1.25,
  shadow 1024, tanpa bloom (Ultra tetap bloom) — trade-off performa vs glow.

## 7. Keputusan engine

Three.js/TS tetap dipakai untuk v2; GLSL dipakai untuk sky/post. Bevy/Rust
riset menunjukkan Android masih eksperimental/nightly dan API churn, sedangkan
bug v1 adalah asset/UI/performa, bukan bahasa. Port penuh 16 level berisiko
regres dan tidak dibenarkan sekarang. Detail + jalur migrasi Bevy:
`docs/ENGINE-DECISION.md`.

## 8. Batasan / backlog

1. Occlusion culling belum ada; frustum culling/merge/instancing sudah. Untuk
   level kota besar, occlusion bake/GPU occlusion bisa menambah keuntungan.
2. LOD belum ada; farCity instanced, level relatif dekat. Tambah LOD untuk dekor/
   kota bila perlu.
3. KTX2/Basis/ASTC dan kompresi GLB belum dipakai; ukuran public ~17 MB.
   Smoothing/bevel sudah dipakai untuk normal/edge; ukur APK final dan targetkan
   compress/compression tekstur.
4. Draw call 144–165 masih di atas target <100; merge viewmodel/legs per
   segment dan audit material/program adalah langkah berikutnya.
5. QA memakai emulation/headless, belum perangkat fisik Android/iOS. Uji di HP
   jaringan buruk/rentan panas, cek thermals/baterai, dan touch target.
6. `window.parkour` ada di build; pertimbangkan gate `?qa`/production build jika
   ingin menyembunyikannya.
7. Debug keystore/CI untuk sideload; rilis produksi butuh signing key release,
   version bump, dan catatan privacy/store.
8. Aset CC-BY (Poly by Google, J-Toastie) tetap butuh attribution; sudah di
   CREDITS.md dan help screen. Simpan atribusi saat redistribusi.
9. Save schema v1; tambah migrasi versi bila ada perubahan progres.
10. Start menu: pola sudah diambil (lihat `docs/MENU-DESIGN.md`); belum
    pre-render 3D last location, timestamp "last played", dan playtest
    controller/perangkat fisik.
11. Level core masih low-poly; smoothing hanya normal/edge. Untuk kesan
    "serius", perlu high-poly source → retopo → bake normal/AO/curvature →
    KTX2/LOD, lalu uji perangkat. Jangan blind-bevel hero mesh.
12. Review visual manusia belum terjadi (kuota vision habis); buka render/
    screenshot di HP/desktop dan bandingkan sebelum menyimpulkan hasil.

## 9. Langkah berikutnya yang disarankan

1. Review `release/v2`, merge ke `main`, jalankan CI APK, unduh/verifikasi
   artifact (ukuran, `apk` signature/zipalign), uji install di HP.
2. Ukur APK final dan `public/`; jalankan KTX2/compression + budget APK.
3. Merge viewmodel/legs per segment; ukur draw call (target turun ~20–30).
4. Uji perangkat fisik berbagai tier; tambah metrik FPS/draw call ke debug overlay
   (opsional, disembunyikan).
5. Occlusion culling/LOD bila profil menunjukkan bottleneck; jangan tambah efek
   tanpa ukur.
6. Rilis signing/store, accessibility (font/contrast/reduced motion), lokal/
   suara, dan matikan QA hook di produksi bila perlu.
7. Jalankan high-poly retopo/bake untuk hero dekor/level, lalu KTX2/LOD dan
   ukur ulang; pertahankan pass smoothing sebagai baseline normal/edge.

## 10. Kredit/lisensi

Lihat `CREDITS.md`. Ringkas: Kenney/Quaternius/Poly Haven CC0; Poly by Google &
J-Toastie CC-BY 3.0; font SIL OFL 1.1; engine/tooling MIT/Apache. Aset lain
in-house (Sculta/procedural/GLSL).

## 11. GitHub handoff (status 2026-12-19)

Commit asset smoothing `f6659fd`; runtime/quality `ab598f6`; docs
`a23976f`. Cek `git log --oneline` (HEAD mungkin sudah di atas itu).
Bundle cadangan: `/opt/data/parkour-v2.bundle` (diperbarui setelah commit ini).

Credential Git yang tersedia di sesi ini hanya membaca (push HTTP 403), jadi
push/PR/CI/APK belum dijalankan. Kalau token/kamu punya akses write:

```bash
cd /workspace/proj/parkour-fps
git push -u origin release/v2
gh pr create --base main --head release/v2 \
  --title "feat(v2): overhaul parkour visuals, menu, mobile perf, and 16-level pipeline" \
  --body "Lihat HANDOFF.md untuk QA/performa dan batasan. Merge ke main untuk memicu CI APK."

# setelah PR/merge, CI build-android.yml menghasilkan:
# artifact parkour-fps-debug-apk -> app-debug.apk
# release tag apk-<timestamp>

# Atau merge lokal:
# git checkout main
# git merge --no-ff release/v2
# git push origin main
```

Build APK hanya lewat GitHub Actions (aturan repo), bukan di HP. CI memakai
JDK 21/SDK 35 dan versionCode dari run number. Rilis produksi butuh signing key
release + version bump, bukan debug keystore.