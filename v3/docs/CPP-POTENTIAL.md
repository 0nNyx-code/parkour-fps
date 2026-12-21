# Potensi C++ di PARKOUR//ZERO — riset & peta jalan
_Riset 21 Des 2026 (web search + repo terbuka). Ringkas: apa yang sudah dipakai, peluang yang belum diambil, dan cara menyambungkan C++ dengan bahasa lain._

## 1. Kenapa C++ tetap pilihan terkuat untuk game seperti ini
- **Satu codebase -> dua target**: wasm/WebGL2 (Emscripten) dan Android NDK arm64. Tanpa runtime tambahan.
- **Kontrol penuh memori**: arena/pool, tanpa GC pause -> frame time stabil 60 fps di HP.
- **Akses langsung GLES3**: raw GL (VAO/VBO, program sendiri) — tidak dibatasi engine pihak ketiga.
- **Zero-overhead abstraction**: template, constexpr, std::array, layout data cache-friendly.
- **Toolchain matang** + **C ABI**: bisa dipanggil/dipanggil bahasa apa pun (Lua, Rust, JS, Kotlin).

## 2. Inventaris C++ yang SUDAH dipakai di proyek ini
- C++20, ~7k LOC + 20 shader GLSL ES 3.0 (embed otomatis: tools/embed_shaders.py -> src/shaders_gen.h).
- Renderer sendiri di atas rlgl: chunked world, frustum/occlusion culling, shadow PCF, uber shader prosedural, post-FX (bloom, godray, MB, FXAA, ACES), dynamic resolution, 3 tier kualitas.
- Text engine GPU sendiri (atlas glyph RGBA + quad raw GL) + **kinetik per-karakter** (`textKin`: drop / typewriter / wave / slide / pop).
- Format aset biner `.pzmesh` (32 B/vertex) + pipeline bob (`.pipe` -> GLB -> `.pzmesh`).
- **Bridge C++ <-> JavaScript** lewat `EM_ASM/EM_ASM_INT`:
  - `?play=N` (langsung mulai trial N) — src/main.cpp:334
  - `?nointro=1` (lewati splash+boot) — src/ui.cpp
  - **save JSON ke localStorage** (`pz3save`) — src/main.cpp:57-67
- Android: NDK + CMake + Gradle (android/), toolchain JDK17 / NDK27 tersedia di container.

## 3. Peluang belum diambil (dengan sumber)
### 3.1 Scripting Lua (sol2) — hot-reload gameplay & UI
- Pola industri: **Defold** memakai Lua untuk seluruh game logic (dipakai King, 40k+ dev) — lua.org/showcase; Lightroom & VLC juga embed Lua.
- Rencana: Lua 5.4 (1 file C) + sol2 (header-only), file `assets/scripts/*.lua` untuk event level, kamera, dialog, varian trial, anim teks. Hot reload: cek mtime tiap ~0.5 s saat dev.
- Untung: konten berubah tanpa rebuild wasm/APK.
### 3.2 FFI ke Rust (C ABI)
- Contoh nyata: SpriteStudio — satu core Rust -> library C ABI native **dan** WebAssembly, di-embed lintas engine (dev.to, Nov 2025).
- Kandidat modul: solver pathfinding, audio DSP/mixer, compiler `.pipe`, kompresi.
- Jembatan: `extern "C"` + `cbindgen`; Android: link `.so`; web: `.wasm` modul.
### 3.3 Sandbox WASM mod (konten komunitas)
- Muat `.wasm` via wasm3/wasmtime; tanpa akses fs/jaringan -> mod aman.
### 3.4 Bridge JS lebih dalam (web)
- Sudah: localStorage save. Berikutnya: auto-pause saat `document.hidden`, PWA install prompt, Web Share, Gamepad API, pointer-lock UX.
### 3.5 SIMD + multithreading
- **C++26 `std::simd`** sudah di mainline (cppreference). Emscripten: `-msimd128`; Android: NEON.
- Job system (std::thread) untuk culling, partikel, audio mix. Catatan web: butuh `SharedArrayBuffer` -> header COOP/COEP.
### 3.6 GPU
- Sudah: 20 shader GLSL ES 3.0. Berikutnya: compute GLES 3.1 (Android), transform feedback, bridge WebGPU.

## 4. Peta jalan konkret (urut prioritas)
1. **Cepat**: embed Lua 5.4 + sol2; pindahkan tabel trial (nama/par/orb/teks) & event trigger ke `.lua`; hot reload.
2. **Cepat**: JS bridge — auto-pause `visibilitychange` + setting tersimpan di localStorage.
3. **Menengah**: Rust FFI — tulis ulang konverter bob->pzmesh (atau solver culling) di Rust, expose C ABI, benchmark.
4. **Menengah**: SIMD culling/partikel + job system; ukur di Android.
5. **Lanjut**: WASM mod sandbox + WebGPU.

## 5. Bukti yang sudah jalan di sesi ini
- `EM_ASM_INT` baca URL: `?play=0` (gameplay) & `?nointro=1` (menu) — dipakai QA otomatis.
- `EM_ASM` + `localStorage`: save `pz3save` (main.cpp).
- Fitur baru (splash logo GosGilA fade in/out, textKin, boot typewriter) murni C++20, **tanpa dependensi baru**.
