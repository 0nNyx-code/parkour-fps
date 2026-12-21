# Keputusan Engine: Three.js/TypeScript vs Bevy/Rust (dan GLSL)

Tanggal penelusuran: 2026-12-19. Pertanyaan: apakah bahasa/stack v1 (TS +
Three.js) kurang pas untuk game parkour 3D serius, dan apakah perlu versi 2 di
Rust/Bevy (atau GLSL)?

## Kesimpulan singkat

**Untuk game ini, Three.js + TypeScript masih pas. GLSL sudah dipakai untuk
sky/post-processing. Bevy belum layak menggantikan produksi v2 karena maturitas
Android/build-nya masih eksperimental, sedangkan bug terbesar pada v1 adalah
asset/UI/performa — bukan bahasa pemrograman.** Versi 2 mempertahankan stack
ini dan memperbaiki masalah aktual. Bevy disarankan untuk prototipe/native
desktop atau tim yang sudah kuat Rust, bukan untuk port 16 level mobile saat ini.

## Yang diukur di repo ini

- Level 1 desktop 1280×720: **165 draw call**, **40.7k tri**, **16.7 ms/frame**
  (60 fps) di tier Ultra, setelah optimasi shadow.
- Mobile 390×844 DPR2: **144–153 draw call**, **~33–36k tri**, 16.7 ms di tier
  Tinggi; menu ~96–99 draw call / ~23k tri.
- Level 8/16 desktop: **168 draw call**, **~37.5k tri**, tanpa error/404.
- Asset: 16/16 level GLB, 48 referensi decor, 4 HDRI, 12 peta tekstur, 16
  thumbnail semuanya ada; jalankan level 8 dan 16 end-to-end tanpa error.
- Jadi bottleneck bukan "bahasa tidak bisa game 3D", melainkan aset/UI/draw
  call/mobile. Itu yang diperbaiki di v2.

## Riset pendukung

1. **three.js r187** (2026-10-30) punya WebGL2/WebGPU, GLTFLoader, material
   PBR, post-processing, dan praktis menjadi pilihan default untuk 3D web.
   Capacitor/Cordova membungkus hasil web ke Android dengan ekosistem yang
   matang (build APK, update sideload, debugging WebView).
2. **Bevy 0.20.1** (2026-10-28) adalah engine Rust ber-ECS, code-first, pre-1.0.
   Dokumen/berita engine menyebut target Web/desktop/mobile, tapi **Android
   masih nightly/experimental** dan iOS "possible but rough"; rilis Bevy sering
   breaking change tiap ~3 bulan. Untuk tim yang tidak sedang menjalani
   churn itu, risiko produksi mobile tinggi.
3. **GLSL** adalah bahasa shading, bukan bahasa logika game. v2 sudah memakai
   GLSL untuk sky/awan/bintang dan post-processing (bloom/tonemap/FXAA). Berganti
   ke GLSL saja tidak mengubah arsitektur game/fisika/UI.
4. Panduan performa mobile (Android/Unity/Godot) umumnya menyarankan: hilangkan
   draw call lewat merge/instancing, pakai LOD/frustum/occlusion, kompres tekstur
   (ASTC/KTX2 4–8×), dan target <100 draw call per frame di mobile. v2 sudah
   melakukan sebagian: merge statis, instancing kota jauh, frustum culling
   (Three.js default), pembatasan shadow, adaptif resolusi. Occlusion culling
   dan KTX2/ASTC masih backlog karena butuh bake/pipeline tambahan.
5. Satu benchmark publik (Galaxy S23 Ultra, 2026-12-17) membandingkan beberapa
   engine pada Sponza: Three.js WebGPU 16.7 ms/864 draw/753k tri; Bevy WebGPU
   29.2 ms/704/53k; Bevy WebGL2 20.8 ms/192/14.8k. Skene/metode berbeda, jadi
   angka ini **bukan** bukti Bevy lebih buruk/lebih baik untuk game kita; yang
   penting Bevy WebGPU di Android masih didukung per flag/experimental, sementara
   jalur web/Capacitor Three.js sudah dewasa.

Sumber: three.js r187/release, Bevy 0.20.1/Bevy docs, laporan engine comparison
2026 (ultrametric, driftengine, AlterLab), Android/Unity/Godot mobile optimization
docs, dan pengukuran lokal repo ini.

## Perbandingan praktis

| Aspek | Three.js + TS (v2) | Bevy + Rust |
|---|---|---|
| Target utama | Web/PWA + Android via Capacitor | Native desktop/web (WASM)/mobile (eksperimen) |
| Maturasi Android | Tinggi (Capacitor/Gradle/CI sudah ada) | Rendah/nightly; toolchain & export perlu kerja tambahan |
| Ecosystem asset | GLTF/GLB, HDRI, texture map familiar | GLTF loader/asset pipeline, tetapi vite/gltf workflow perlu pindah |
| UI/UX | DOM/CSS matang, aksesibilitas, responsive cepat | Bevy UI/egui, tapi tersendu dan berubah antar versi |
| Fisika | Butuh pipeline/integrasi sendiri (kode sudah ada) | Rapier/rapier3d matang, tapi integrasi sistem besar |
| Performa | 165 call/40k tri/60 fps di ukuran ini | Bisa sangat baik, tetapi bergantung backend/tier; Android belum pasti |
| Biaya pindah | Rendah (perbaiki di tempat) | Tinggi (ulang level, asset, UI, input, audio, build) |
| Risiko | Kunci/state/jaringan web | Churn API/toolchain, Android nightly, waktu port |
| Cocok untuk | Game mobile/web ini, tim frontend/TS | Tim Rust, desktop/native, simulasi ECS berat, prototipe |

## Keputusan

- **v2 tetap Three.js + TypeScript**, dengan GLSL untuk shader custom.
- **Jangan lakukan port penuh ke Bevy sekarang.** Port 16 level + UI + mobile +
  optimasi akan memakan waktu dan memperkenalkan risiko build/Android baru,
  tanpa bukti bahwa bahasa yang menyebabkan game v1 jelek.
- **Bevy cocok sebagai prototipe terpisah** kalau pengguna ingin menilai Rust/Bevy
  untuk proyek berikutnya: mulai dari level mini (1 level), fisika rapier,
  bevy_ui, export web/desktop, lalu evaluasi Android sebelum komitmen.
- Kalau tujuannya native/console atau tim Rust besar, baru lakukan migresi
  bertahap, bukan gagal total di tengah jalan.

## Jalur migrasi ke Bevy kalau benar-benar mau (untuk proyek berikutnya)

1. Tentukan batas: 1 level demonstrasi + menu/lompat/wall-run/slide, bukan 16 level.
2. Siapkan toolchain: Rust, Bevy 0.20.x, target web (WASM) dan desktop; cek
   Android export/toolchain lebih dulu, jangan asumsi matang.
3. Impor GLB glTF, pasang material/light/HDRI, ulangi batch/statis/instancing.
4. ECS: player, movement, momentum, wall-run, slide, hazard, checkpoint; pakai
   rapier3d untuk fisika jika perlu.
5. UI/menu: bevy_ui atau UI native; input, audio, save lokal.
6. Build/CI: WASM/web, desktop, Android (kalau matang), symbol stripping/asset
   budget.
7. Ukur draw call/tri/FPS di perangkat target, bandingkan dengan angka v2
   (165/40k/60 fps desktop; 144–153/33–36k/60 fps mobile emulation). Jangan
   pindah hanya karena tren; pindah jika ada keuntungan nyata.

## Kapan pindah ke Bevy/GLSL?

- Bevy: tim Rust, target desktop/console, simulasi ECS/physik berat, atau prototipe
  yang memang ingin eksperimen engine; dan setelah Android export diuji.
- GLSL/shader: selalu bisa ditambahkan di Three.js untuk efek kaya (sky, post,
  decal, outline) tanpa mengganti engine.
- Ganti total engine hanya jika metrik/fitur menuntut (mis. WebGPU/mobile native
  dengan batas memori ketat) dan biaya pindah < nilai tambahnya.

## Sumber

- three.js r187 / package release notes: https://threejs.org
- Bevy 0.20.1 / docs: https://bevyengine.org
- Engine comparison 2026: https://ultrametric.ai/arena/game-engines/battle/threejs-vs-bevy
- Benchmark 3D engine 2026: https://driftengine.dev/blog/webgpu-engines-measured-results
- Android game optimization: https://developer.android.com/games/optimize/optimization-tips
- Unity mobile optimization: https://unity.com/blog/games/optimize-your-mobile-game-performance-expert-tips-on-graphics-and-assets
- Godot 3D performance: https://docs.godotengine.org/en/latest/tutorials/performance/optimizing_3d_performance.html
- Bevy mobile maturity discussion: https://www.youngju.dev/blog/culture/2026-05-14-bevy-game-engine-rust-hands-on-ecs-paradigm-modern-gamedev-deep-dive-2026.en