# Development

## Prerequisites

- Node.js 20.19 or newer (Node.js 22.12+ is also supported).
- npm.

## Setup

```bash
git clone https://github.com/dotremilie/osu-beatmap-preview.git
cd osu-beatmap-preview
npm install
```

## Build

```bash
npm run build
```

## Lint

```bash
npm run lint
npm run lint:fix
```

## Typecheck

```bash
npm run typecheck
```

## Interactive demo

Start the local renderer demo:

```bash
npm run demo
```

Open the URL printed by Vite (normally `http://localhost:5173`). The interactive M3 dark-theme demo includes:

- Curated showcase beatmaps (`Renatus`, `Aspire`, `Net0`), live difficulty/BPM telemetry, and clickable beatmap bookmarks.
- Unified **Open `.osu` / `.osz`** loading (plus drag-and-drop onto the stage). Opening an `.osz` archive lists its difficulties, syncs its bundled beatmap audio with `clockRate` / offset / pitch controls, and renders its beatmap background behind the playfield with adjustable background dim.
- Live Mod toggles (`EZ`, `HR`, `HD`, `DT`, `HT`), Autoplay cursor & trail switches, and synthesized Web Audio hit/beat feedback.
- Synchronized hitobject timeline with beat-snap subdivisions (`1/1`–`1/16`), object size, zoom (`Ctrl/⌘ + scroll` or buttons), drag/wheel seeking, and keyboard navigation (`Space` play/pause, `F` fullscreen, `R` restart, `M` mute, arrows / `Home` / `End` / `+` / `−` on the focused timeline).
- **Skins** tab with live zero-reload skin presets (`Argon`, `Sprites`, `Classic`, `Default`), slider style customization, appearance switches, fallback combo palettes, and `.osk` skin package import (file picker or drag-and-drop, parsing `skin.ini` colours and `@2x`/`1×` sprites, while preserving `?skin=argon|sprites|classic|default` URL startup support for browser checks).

To create a production build of the demo:

```bash
npm run demo:build
```

The static output is written to `demo-dist/`.

Use `?skin=argon`, `?skin=sprites`, `?skin=classic`, or `?skin=default` on the demo URL to select an initial preset (skin changes in the Skins tab recreate the views with the new skin while reusing the prepared beatmap). Demo image loading is consumer code in `demo/skins.ts`.

With the dev server running, Chrome-based checks are available:

```bash
node scripts/check-skinning-browser.mjs http://127.0.0.1:5173 skinning.local/current
node scripts/check-skinning-browser.mjs http://127.0.0.1:5173 skinning.local/classic . classic
node scripts/benchmark-browser.mjs http://127.0.0.1:5173 --body=classic --dpr=2
```

Set `CHROME_PATH` if Chrome is installed elsewhere. Captures use fixed playback times, loaded fonts, and DPR 1/2; the browser check also validates shaded profile pixels and retraced paths. `--body` accepts `argon`, `classic`, or `default`. Benchmark timings measure JavaScript/Canvas command submission and CPU rasterization, not completed GPU frames.
