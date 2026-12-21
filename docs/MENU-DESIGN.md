# Start Menu PARKOUR//ZERO — Riset dan Penerapan v2

Tanggal: 2026-12-19. Pertanyaan: pola start menu game mana yang cocok, apa
yang kita tiru, dan bagaimana menerapkannya tanpa menyalin aset/logo game.

## Riset utama

1. **Chapter 29: UI/UX** merumuskan main menu sebagai first impression: identitas
   game, continuation, entry, dan escape hatch. "Continue" seharusnya option
   default/tertekan jika ada save, dan satu tombol cukup untuk melanjutkan;
   tiga opsi terlalu banyak. Contoh atmosfer: *Hollow Knight* dengan watercolor
   dan piano. Settings/credits/quit tidak perlu dominan. [1]
2. **Hadjoudj Idris** menyarankan Continue pertama setelah ada save; di first
   run, Continue tidak ada dan New Game utama. Maksimal 4–6 item top-level.
   Fokus harus jelas, kontras dibandingkan frame terang, dan animasi fokus/hover
   100–150 ms, transisi 200–300 ms; jangan menganimasikan action utama terus
   atau mengulang entrance setiap kali. [2]
3. **Justinmind** membandingkan contoh game UI: *Snufkin* memakai art storybook
   dengan Continue/New Game/Settings; *Fortnite* menampilkan konten/live update
   di menu; konsistensi tema dan tombol mobile besar. [3]
4. **Pocket Tactics** menjelaskan *Mario Kart World*: tombol **+** di main menu
   langsung masuk Free Roam dengan karakter dan kart terakhir; Free Roam tidak
   ada di daftar menu. [6]
5. **Apple WWDC17** menganjurkan Quick Start: tombol Play besar, hanya dua layar
   sampai bermain, dan pemain langsung masuk ke action; contoh *INKS*. [7]
6. **Yahoo/Indiana Jones and the Great Circle** mencatat main menu
   pre-render game/last location agar transisi ke gameplay terasa seamless. [8]
7. **OriginUX** menekankan menu cepat dan jelas, aksi utama menonjol, progres
   terlihat, dan aksesibilitas/settings mudah dijangkau; *Hades* memakai hub
   yang melacak progres antar run. [9]

## Pola yang dipakai (dan tidak dipakai)

| Game | Pola | Penerapan di v2 |
|---|---|---|
| Mario Kart World | Tombol cepat langsung masuk ke "last place/character" tanpa menu tambahan | CTA `LANJUT` satu klik; tidak ada slot-select; meta langsung level + best/BARU |
| Snufkin | Menu storybook: Continue/New Game/Settings, art kuat | 4 item: main, pilih level, pengaturan, cara main; CTA dominan, sisanya sekunder |
| Hollow Knight | Atmosfer/art title sebagai first impression | Gradien/animasi + accent level di background; tipografi original, bukan salinan |
| Indiana Jones | Menu mem-pre-render world/last location; transisi seamless | Glow accent level berikutnya di background + CTA satu klik; **bukan** pre-render 3D |
| Apple/INKS | Play besar, quick start, dua layar | Tombol utama dominan; touch UI disembunyikan di menu; satu tap/click masuk |
| Hades | Hub melacak progres antar run | Kartu level berikutnya, bintang/best/par/orb, progress bar 0/16 |

Yang **tidak** kita lakukan: tidak menyalin aset, logo, tampilan, atau audio
dari game komersial. Yang dipakai adalah pola UX/arsitektur informasi. Aset visual
v2 sendiri (dekor CC0/CC-BY, HDRI, font OFL, thumbnail, CSS/shader) lihat
`CREDITS.md`.

## Implementasi kode

- `src/ui/menu.ts`:
  - `hasProgress` (unlock > 0, last > 0, atau best ada) → label `LANJUT`;
    fresh → `MULAI LARI`; semua selesai → `MAIN LAGI`.
  - Level berikutnya tanpa best ditandai `· BARU`; best lama ditampilkan.
  - `--menu-glow` diisi accent level berikutnya (hex + alpha) untuk radial glow
    di `.menu-shade`; bukan pre-render 3D.
  - Fokus otomatis ke `#btn-play` untuk desktop/keyboard (`pointer: fine` atau
    tanpa touch), double-rAF agar tidak ter-reset saat layar kembali aktif.
    Perangkat touch sengaja dilewati agar tap pertama tidak terkena focus ring.
  - `aria-label` kartu menjadi "Level berikutnya" (bukan "terakhir").
- `index.html`: 4 item nav; kartu `NEXT DROP`; stats best/par/orb; footer progress.
- `src/style.css`: radial glow `var(--menu-glow)` di shade desktop/mobile;
  touch UI tetap `display:none` kecuali `body.is-playing`.

## QA hasil

- Fresh save: `MULAI LARI | LEVEL 01 — ROOFTOP RUN`; mobile touch UI `none`;
  tidak ada scroll overflow (390×844).
- Selesai level 1: `LANJUT | LEVEL 02 — WALL CITY · BARU`; glow berubah
  `#ff6a1a4d` → `#ffb03a4d`; level 2 bisa langsung dimulai.
- Desktop page focused: `#btn-play` ter-focus di menu awal; tap/click mulai level.
  Sesi headless yang tidak di-focus bisa menyisakan `BODY`; itu keterbatasan
  headless, bukan blokir interaksi.
- Mobile setelah boot: tap `MULAI` → `playing`, touch UI `block`, 390×844 tanpa
  overflow.
- Build `tsc --noEmit` + Vite pass.

## Belum / next

- Belum pre-render 3D last location; cukup glow/accent. Bila mau lebih apa adanya,
  tambahkan thumbnail atau mini-map level berikutnya di kartu.
- Belum ada timestamp "last played"; bisa ditambahkan ke save bila ingin meta
  "Terakhir dulu main".
- Tidak ada tombol Quit di mobile/PWA (OS/back handle); di desktop web bisa
  ditambahkan jika nyaman.
- Navigasi controller/touch gesture belum diuji per perangkat; fokus DOM sudah
  untuk desktop/keyboard.
- Perlu playtest nyata (bukan headless) untuk ukuran klik, jarak tombol, dan
  keterbacaan pada layar kecil/panas.

## Sources

[1] https://datafield.dev/video-game-design/part-07/chapter-29 — Chapter 29: UI/UX, main menu
[2] https://h-idris.com/blog/game-main-menu-design — Main menu design: what every game menu needs
[3] https://www.justinmind.com/ui-design/game — Game UI design: principles and examples
[6] https://www.pockettactics.com/mario-kart-world/free-roam — Mario Kart World free roam
[7] https://developer.apple.com/videos/play/wwdc2017/811 — Design Tips for Great Games (WWDC17)
[8] https://tech.yahoo.com/gaming/articles/11-things-other-games-learn-150017932.html — 11 Things Other Games Can Learn From Indiana Jones and the Great Circle
[9] https://www.originux.com/resources/blog/gaming-ux-design-best-practices-and-examples — Gaming UX Design: Best Practices & Examples
