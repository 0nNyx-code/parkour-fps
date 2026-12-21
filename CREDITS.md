# Credits — Third-Party Assets

PARKOUR//ZERO uses third-party assets under the licenses below. CC0 assets
require no attribution; they are listed here as thanks. CC-BY assets require
the attribution shown, so it is included both here and in the in-game help
screen.

## Engine & tooling

- **three.js** r187 — MIT — https://threejs.org
- **Vite** — MIT — https://vite.dev
- **TypeScript** — Apache-2.0 / MIT — https://www.typescriptlang.org
- **Capacitor** — MIT — https://capacitorjs.com

## CC0 1.0 — no attribution required (listed as thanks)

- Buildings, roads, industrial & suburban kits (`public/decor-kenney/`) —
  **Kenney** (https://kenney.nl) — CC0 1.0.
- Roof antenna and small antenna (`public/decor-pp/roof-antenna-quaternius.glb`,
  `antenna-quaternius.glb`) — **Quaternius** via Poly Pizza — CC0 1.0.
- HDRI environment maps (`public/hdri/dawn.hdr`, `day.hdr`, `night.hdr`,
  `aurora.hdr`) — **Poly Haven** (https://polyhaven.com) — CC0.
- Sculta-built decor GLBs (`public/decor-sculta/`: crane, watertower, radar,
  observatory) — made in-house with Sculta.
- Level thumbnails (`public/thumbs/levelN.svg`) and app icons
  (`public/icon-192.png`, `icon-512.png`) — generated/made in-house for v2.

## CC-BY 3.0 — attribution required

- "Air conditioner" by **Poly by Google**,
  https://poly.pizza/m/4m3lja-ZCkA — CC-BY 3.0.
  Used as `public/decor-pp/ac-google.glb`.
- "Roof Exit" by **J-Toastie**, https://poly.pizza/m/GEB4pWBI8l — CC-BY 3.0.
  Used as `public/decor-pp/roof-exit.glb`.

## Fonts — SIL Open Font License 1.1

- **Anton** — Copyright 2020 The Anton Project Authors.
- **Barlow Condensed** — Copyright 2017 The Barlow Project Authors.
- **JetBrains Mono** — Copyright 2020 The JetBrains Mono Project Authors.

Full license text: `src/assets/fonts/OFL.txt`. Fonts are from the Google Fonts
collections (https://fonts.google.com).

## Notes

- The previous freegameui.net decor set (17 MB, 148–225 draw calls/level) was
  replaced by the CC0 Kenney/Quaternius/Sculta set above; the old files are
  archived outside `public/` and no longer shipped.
- All other geometry, textures, shaders, effects, UI, and level logic in this
  game are made in-house (Sculta level parts, procedural canvas textures,
  code-built props, custom sky/post-processing GLSL).
- HDRIs are used as environment reflections only; the sky itself is a custom
  procedural shader.