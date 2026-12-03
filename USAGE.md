# Usage

Load the bundled Torus font CSS before rendering if you want combo numbers to match the default renderer:

```ts
import "osu-beatmap-preview/assets/fonts/torus.css";
```

```ts
import {StandardBeatmapPreviewer} from "osu-beatmap-preview";

const canvas = document.querySelector<HTMLCanvasElement>("canvas")!;
const preview = new StandardBeatmapPreviewer(canvas, {
  width: 640,
  height: 480,
});

const osuText = await fetch("/map.osu").then((response) => response.text());

preview.loadBeatmapText(osuText, {
  mods: 0,
});

preview.render(42_000);
```

## Skins

All standard previewers and direct renderers accept a constructor `skin` option. With no supplied skin, they use the built-in `ArgonSkin`. Selection is fixed for the view's lifetime and persists when loading another beatmap.

```ts
import {
  ArgonSkin, ClassicSliderBody, SpriteHitCircle,
  StandardBeatmapPreviewer, StandardTimelinePreviewer,
} from "osu-beatmap-preview";

// Asset loading belongs to the consumer.
const circleImage = new Image();
circleImage.src = "/skin/hitcircle@2x.png";
await circleImage.decode();

const circle = new SpriteHitCircle({
  base: {image: circleImage, width: 128, height: 128},
});
const skin = new ArgonSkin({
  components: {
    hitCircle: circle,
    sliderHead: circle,
    sliderTail: circle,
    sliderBody: new ClassicSliderBody(),
    cursorTrail: null,
  },
});

const preview = new StandardBeatmapPreviewer(playfieldCanvas, {skin});
const timeline = new StandardTimelinePreviewer(timelineCanvas, {skin});
const prepared = preview.loadBeatmapText(osuText);
timeline.loadPreparedBeatmap(prepared);
preview.render(4200);
timeline.render(4200);
```

Omitted or `undefined` component overrides retain Argon. `null` intentionally hides that component. Argon's slider tail is empty by default; supplying `sliderTail` makes it visible without a combo number. Circle, slider-head, and approach-circle slots are independent.

The component slots are `hitCircle`, `sliderHead`, `sliderTail`, `approachCircle`, `sliderBody`, `sliderBall`, `sliderFollowCircle`, `sliderTick`, `reverseArrow`, `spinner`, `followPoint`, `cursor`, and `cursorTrail`. A custom `Skin` subclass can supply the complete set through its protected constructor. `ArgonSkin` provides convenient defaults for partial overrides.

Components implement the exported `SkinComponent<TInput>` contract: `draw(ctx, input, beatmapTimeMs)`. They own their visual animation and drawing. Inputs contain read-only geometry, timing, colour, and presentation values; they must not be retained as mutable per-object state. Argon component classes are exported for reuse or subclassing. For example, `SpriteHitCircle` reuses `ArgonHitCircle` timing while replacing its painting. There is no separate procedural/sprite hierarchy.

Cursor inputs supply XY, actions, clock rate, and the latest button transition (`press.timeMs`, `press.pressTimeMs`, `press.pressed`). Cursor components derive their visual scale from that timing; replay sampling supplies movement and actions. Concrete Argon classes expose animation helpers for reuse, while the generic component contract requires only `draw()`.

Timeline circle inputs have `static: true` and explicit position/radius/opacity: draw them without playfield entrance or hit animations. Timeline markers, ruler, and compact spinner representation stay part of the timeline view. Each component invocation is isolated with canvas save/restore.

### Images and ownership

Supply decoded, stable `CanvasImageSource` images and positive finite logical dimensions. A 256 x 256 image supplied as 128 x 128 has high-resolution density. Images keep their original colour/alpha and aspect ratio by default. Circle/approach sprites follow lazer's centred sizing; artwork exceeding 256 logical pixels per axis is centre-cropped on that axis. The library does not infer density from filenames.

Built-in sprite components are exported for every playfield visual slot, accepting either a single `SpriteAsset` or a deterministic `SpriteSequence` (`{frames, frameDurationMs, loop?}`):

- `SpriteComponent`: Draws a single image or `SpriteSequence` from supplied hitobject geometry without implicit animation; optional `tint: true`.
- `SpriteHitCircle`: Circle animation with `base`, optional `overlay` (untinted), optional `tint: true`, `overlayAboveNumber` (defaults to `true`), and optional sprite-based `font` (`{glyphs, overlap?, scale?}`, falling back to canvas text when a glyph is missing).
- `SpriteApproachCircle`: Approach-circle animation with optional `tint: true`.
- `SpriteSliderBall`: Slider-ball animation with optional `tint`, `flip` (`SliderBallFlip`, defaults to `true`), and additive `specular` highlight.
- `SpriteSliderFollowCircle`: Follow-circle entrance, exit, and tick-pulse animation with optional `tint`.
- `SpriteSliderTick` & `SpriteReverseArrow`: Slider tick pop-in/Hidden fade and beat-pulsing reverse arrow, each with optional `tint`.
- `SpriteSpinner`: Supports both new-style (`top`/`bottom`/`middle`/`middle2`/`glow`) and old-style (`background`/`circle`/`metre`) spinner layers plus `approachCircle`.
- `SpriteFollowPoint`: Trajectory fade/scale follow points with static or animated frames. As in lazer, logical sprite pixels are multiplied by the object scale and the `1.5 -> 1.0` scale-in (optional extra `scale`, defaults to `1`), and artwork exceeding 128 x 64 logical pixels is centre-cropped per axis. For lazer's timing, give a sequence a `frameDurationMs` of `1000 / AnimationFramerate` when `skin.ini` sets it above `0`, otherwise `1000 / frames.length`.
- `SpriteCursor` & `SpriteCursorTrail`: Classic-scaled cursor (`middle`, `centre`, `expand`, `rotate`) and additive smooth/disjoint trail (`disjoint`, `expand`, `visibleDiameter`), plus `spriteCursorScale`.

`resolveSpriteFrame(source, elapsedMs)` is also exported for custom animated components. Multiplicative tinting uses a bounded per-image cache. Archive import, `skin.ini` parsing, fetching, and audio remain consumer responsibilities.

You can share a skin between views. The library copies component maps and palette entries, borrows image/component references, and owns only renderer caches and scratch resources. Disposing or replacing a view never closes your images, revokes URLs, or disposes the skin. Keep resources valid until every borrowing view has been disposed; close any consumer-created `ImageBitmap`s afterward. Fonts remain consumer-loaded as in the default example above.

There is no skin setter. To select another skin, dispose/recreate the view with the new constructor option and reuse the same prepared beatmap. Direct renderer constructors accept it as follows:

```ts
new StandardBeatmapRenderer(ctx, prepared, {skin});
new StandardTimelineRenderer(ctx, prepared, viewport, {skin});
```

`ArgonSkin` and the `Skin` constructor accept `comboColours`, using `{red, green, blue, alpha}` entries. RGB channels are in `[0, 255]`, alpha in `[0, 1]`. Beatmap combo colours take precedence, followed by the supplied skin palette and then the existing four-colour default.

### Slider body components

`ArgonSliderBody` preserves the existing flat border/body and per-layer fades. `ClassicSliderBody` supplies the shaded centre, border, and outer shadow; `DefaultSliderBody` supplies the edge-to-centre alpha gradient. These are body components, so they can be combined with sprite circles or any other components.

```ts
new ClassicSliderBody({
  borderColour: {red: 255, green: 255, blue: 255, alpha: 1},
  trackColour: {red: 100, green: 160, blue: 200, alpha: 1},
});
new DefaultSliderBody({borderSize: 1}); // Supported border-size range: 0–8.
```

The classic track defaults to the object's combo colour with intrinsic alpha `0.7`; its border defaults to white. The default body also accepts `borderColour`. Shaded bodies sample one profile over the path union, including round caps and overlaps, and cache the result independently of playback fades. Their silhouettes and sharp profile transitions are antialiased at the backing resolution using premultiplied colours, including when cache limits reduce that resolution.

Custom bodies implement `SliderBodyComponent.getStyle(radius, colour, overrides?)`, returning outer radius, padding, and normalized RGBA profile stops from outer edge (`0`) to centre (`1`). Duplicate stop positions describe hard transitions. The optional overrides preserve explicit body colour/alpha used by static projections; a body can retain its own intrinsic profile. Body painting is static: `draw(ctx, input)` receives the clipped buffer-local points/position and style and is cached. It has no playback-time argument. Internal buffer types remain private. A painter requiring per-layer fade can declare `rasterizeOpacity: true` and consume `input.opacity`; otherwise the renderer applies fade once when compositing.

The body-specific optional `bodyOpacity(input, beatmapTimeMs)` controls the playfield body's playback fade; omission uses the existing slider fade. Cached styles snapshot profile values, so a custom body may reuse its profile storage between `getStyle()` calls.

Shaded backing resolution shares the existing per-renderer cache budget across visible paths. Very large/dense maps may therefore use reduced raster resolution. Uncached shaded paths incur CPU rasterization cost; unchanged paths reuse cached pixels.

The shaded body classes composite a bounded temporary raster through Canvas, preserving the supplied context's transform, clip, alpha, and blend mode. That temporary surface is released after each paint. When more paths are visible than the cache can retain, entries already used by the frame stay cached and excess paths use released scratch storage.

## Slider paths

Complex Bézier sliders use osu!'s [path approximation](https://github.com/ppy/osu-framework/blob/master/osu.Framework/Utils/PathApproximator.cs#L79) rather than an exact mathematical curve. This avoids the incorrect shapes and freezes that can occur in the original `osu-preview` implementation. Catmull sliders and Aspire maps are also supported.

## Autoplay cursor

Standard playfield previews and direct renderers accept `autoplay: true` as an opt-in constructor option:

```ts
const preview = new StandardBeatmapPreviewer(canvas, {autoplay: true});
const prepared = preview.loadBeatmapText(osuText);
preview.render(1000);
preview.cursorTrail = false; // Hide the trail while keeping the autoplay cursor.
preview.autoplay = false; // Takes effect on the next render; persists across map loads.

const renderer = new StandardBeatmapRenderer(context, prepared, {autoplay: true});
renderer.render(1000);
renderer.dispose();
```

The `cursorTrail` constructor option and getter/setter are available on both classes. It defaults to `true`; changes take effect on the next render and previewer settings persist across map loads. Use `{autoplay: true, cursorTrail: false}` for a cursor without a trail.

The procedural Argon cursor follows osu! autoplay movement, tracks repeated sliders, and circles spinners. Its trail and press animations support arbitrary seeking, preview offsets, and clock-rate mods. Autoplay supplies visual cursor movement; existing successful-hit animations remain unchanged. No scoring, manual input, audio, or replay import is added. Timeline views have no cursor option. A supplied skin can replace the cursor and trail independently.

## API

- `new StandardBeatmapPreviewer(canvas, options?)`
- `loadBeatmapText(osuText, options?)`
- `loadBeatmap(beatmap, options?)`
- `loadPreparedBeatmap(beatmap, options?)`
- `render(timeMs)`
- `resize(width, height, devicePixelRatio?)`
- `clear()`
- `dispose()`
- `beatmap`

The standard preview fits and centers its 640 × 480 logical playfield within the requested canvas size. `resize` updates the drawing buffer using the device pixel ratio and preserves the playfield's aspect ratio, including in the demo's fullscreen mode.

The renderer accepts an existing `HTMLCanvasElement`. It does not query the DOM, fetch beatmaps, manage playback time, or provide UI controls.

Both renderers select overlapping hitobject intervals before drawing. Slider body rasters use a per-renderer cache limited to 16,777,216 pixels (64 MiB of nominal RGBA storage) and 256 entries. Entries already used by the frame are protected; other entries are evicted in LRU order. One shared scratch surface handles oversized or excess paths and releases its pixels after compositing. Unchanged bodies reuse their pixels; geometry, appearance, clipping, and resolution changes invalidate them. Resizing, replacing a map, or disposing a view releases its cached surfaces. Direct renderer users should also call `dispose()` when finished.

### Sharing a prepared beatmap

Both previewers work independently with `loadBeatmapText()` or `loadBeatmap()`. When using multiple views, prepare the map once with the optional loader and attach the same result to each view:

```ts
import {BeatmapLoader} from "osu-beatmap-preview";
const loader = new BeatmapLoader();
const prepared = loader.loadBeatmapText(osuText, {mods: 0});
preview.loadPreparedBeatmap(prepared);
timeline.loadPreparedBeatmap(prepared);
```

`BeatmapLoader` prepares osu!standard maps without creating a canvas. Its `loadBeatmap(beatmap, {mods})` method accepts a decoded map or a prepared handle. Preparation operates on a clone of the original decoded source so mods cannot mutate another attached map. Replacing mods starts from that source.

`loadPreparedBeatmap()` attaches the exact handle without repeating preparation and accepts only the per-view `useBeatmapPreviewTime` option. Resizing, zooming, playback offsets, appearance, and raster resources belong to each view. Disposing one view does not dispose the shared map or another view, even when direct renderers share a canvas context.

Treat `prepared.beatmap` and its nested data as read-only while attached. To change mods or geometry, prepare and attach a new handle. The dependency populates internal geometry caches lazily, so nested models are not deep-frozen. Handles themselves are frozen and cannot be constructed, copied, or subclassed by consumers.

Externally converted maps must retain an unmodified `base` to replace mods correctly. The loader cannot recover geometry already changed by an external conversion.

### Timeline preview

Use a second canvas to show nearby hitobjects with the current playback time at the center:

```ts
import {StandardTimelinePreviewer} from "osu-beatmap-preview";

const timelineCanvas = document.querySelector<HTMLCanvasElement>("#hitobject-timeline")!;
const timeline = new StandardTimelinePreviewer(timelineCanvas, {
  width: 640,
  height: 46,
  timeRange: 4000,
  beatSnapDivisor: 4, // Show quarter-beat subdivisions.
  objectRadius: 16, // Hitobject radius in logical canvas pixels.
});

timeline.loadBeatmapText(osuText, {mods: 0});
let currentTimeMs = 42_000;
const durationMs = timeline.beatmap!.totalLength;

function render(timeMs: number) {
  preview.render(timeMs);
  timeline.render(timeMs);
}

timeline.zoom(2); // Zoom in around the current time: show 2 seconds.
timeline.beatSnapDivisor = 8; // Switch to eighth-beat subdivisions.
render(currentTimeMs);

// Seek to a clicked position, accounting for CSS scaling of the canvas.
timelineCanvas.addEventListener("click", (event) => {
  const bounds = timelineCanvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width * 640;
  const nextTime = timeline.timeAtPosition(x, currentTimeMs);
  currentTimeMs = Math.max(0, Math.min(nextTime, durationMs));
  render(currentTimeMs);
});
```

`StandardTimelinePreviewer` supports the same loading, rendering, resizing, and lifecycle methods as `StandardBeatmapPreviewer`. Pass the same load options and playback time to both views. An existing decoded beatmap can also be passed to `loadBeatmap(beatmap, options?)`.

- `timeRange`: visible duration in playback milliseconds, default `4000`, clamped to `250`–`60000`. Assign a positive finite number to change it.
- `beatSnapDivisor`: ruler subdivisions per beat, default `4`. Accepts integers from `1` to `16` in the constructor or as a property; `3` gives triplets and `4` gives quarter beats. This changes the ruler grid; seeking remains continuous.
- `zoom(factor)`: factors above `1` zoom in; factors below `1` zoom out. The factor must be positive and finite.
- `objectRadius`: hitobject radius in logical canvas pixels, default `16`. Accepts positive finite numbers in the constructor or as a property. Heads, bodies, combo numbers, and slider markers scale together. Use `resize` to provide enough canvas height for larger objects.
- `timeAtPosition(x, currentTimeMs)`: converts a logical canvas x coordinate to playback time. The center always returns `currentTimeMs`, including with clock-rate mods or preview-time offsets.

The ruler follows the beatmap's timing points: ticks align to each timing offset and BPM, with stronger marks for beats and measures using the active time signature. BPM and meter changes take effect at their timing points. Clock-rate mods and preview-time offsets keep the ruler aligned with the hitobjects. When zoomed out, subdivisions that would overlap are hidden while the remaining marks stay aligned to beats or measures.

Tick colors and height ratios follow osu!lazer's [beat divisor styles](https://github.com/ppy/osu/blob/master/osu.Game/Screens/Edit/BindableBeatDivisor.cs), scaled to a 10 px maximum height. Bar downbeats are 2 px wide at 100% height; all other ticks are 1 px wide. Beats and halves use 90% height, thirds and quarters 80%, sixths and eighths 70%, and remaining subdivisions 60%. All ticks remain bottom-aligned.

Call `render(timeMs)` after zooming, resizing, or changing `beatSnapDivisor` or `objectRadius`. Scroll by changing the playback time supplied to `render`; wheel, drag, keyboard events, and time bounds remain in the consuming application. Nearby objects remain visible independently of approach rate or Hidden, so the timeline can be used to inspect patterns. Sliders and spinners span their full durations, including when their heads are outside the view.

For direct canvas integration, `StandardTimelineRenderer` and its `TimelineViewport` are also exported. Call `renderer.resize(width, height)` with logical dimensions when the canvas size changes.
