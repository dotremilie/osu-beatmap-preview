# Changelog

## Unreleased

### Fixed

- Argon's trailing follow-point chevron no longer renders near-black when a transparent canvas is composited over a page: its dimming now comes from alpha instead of a dark colour. Opaque canvases look the same apart from rounding.
- Sprite follow points are sized like osu!lazer. The default `SpriteFollowPoint` `scale` option changes from `1 / 1.6` to `1`, so artwork within the new crop limits (below) draws 1.6 times larger than before; pass `{ scale: 1 / 1.6 }` to keep its previous size.
- Sprite follow-point art is centre-cropped to 128 x 64 logical pixels, as in osu!lazer, instead of 512 x 512. `Sprite` gains per-axis `maximumWidth` and `maximumHeight` options for this; other sprites are cropped as before.
- Demo `.osk` import plays follow-point animations at lazer's speed: one loop per second unless `skin.ini` sets `AnimationFramerate`, instead of 60 frames per second.

## 0.5.0 - 2026-12-02

### Added

- Constructor-supplied skins for standard playfield/timeline previewers and direct renderers, with the existing Argon presentation as the default.
- Exported complete Argon and Sprite component sets covering every standard playfield slot (including `SpriteHitCircle`, `SpriteApproachCircle`, `SpriteSliderBall`, `SpriteSliderFollowCircle`, `SpriteSliderTick`, `SpriteReverseArrow`, `SpriteSpinner`, `SpriteFollowPoint`, `SpriteCursor`, `SpriteCursorTrail`, and `SpriteComponent`), with optional combo-colour tinting, animated `SpriteSequence` frames, `SpriteFont` combo digits, palette fallback, and optional visible slider tails.
- Classic shaded and default alpha-gradient slider bodies with bounded raster caches and fade-independent shaded rendering.
- Antialias shaded slider silhouettes and border transitions at the actual backing resolution, including reduced-resolution caches.
- `Drawable` base class with `Sprite` and `SpriteText` graphics primitives owning canvas state, blending, cropping, and cached multiplicative tinting.
- Demo startup skin examples, interactive `.osz`/`.osk` import, browser pixel/benchmark checks, and readability linting (`oxlint` + `@stylistic/eslint-plugin`).

### Changed

- Extracted existing Argon styling and animations from drawable orchestration; preserved the default rendering, timeline projection, and resource ownership.
- Kept generic skin components drawing-only, moved cursor press-scale evaluation entirely into Argon, and shared component invocation and canvas isolation across drawables.
- Split shaded rasterization into profile lookup, segment binning, distance evaluation, and shading functions.

### Fixed

- Match lazer's Argon follow-point glyph sizing, vertical gradient coordinates, and dark trailing-chevron tint while retaining fade alpha.
- Forward Hidden state to supplied slider-ball/follow-circle components and preserve timeline raster resolution when visible circles need no path buffers.
- Snapshot cached slider profiles and handle SVG animated-length dimensions when cropping supplied sprites.
- Clean up browser-check processes/profiles after failed startup and bound debugging requests with timeouts and connection-close handling.
- Keep reusable slider rasters when a frame exceeds the cache entry limit, enforce tiny backing pixel caps, and handle zero-preempt/fade animations without non-finite values.
- Preserve canvas transforms, clipping, alpha, and blend modes when drawing shaded bodies; skip replay/follow-point work for null components.

## 0.4.0 - 2026-11-04

### Added

- Built-in Argon follow points behind standard hitobjects, respecting combo boundaries, stacked slider endpoints, clock-rate mods, and arbitrary seeking.
- Optional `cursorTrail` setting on standard playfield previewers and renderers, with a separate demo toggle.
- Opt-in Argon autoplay cursor and bounded trail for standard playfield views, with runtime toggling and deterministic seeking. Enable with `autoplay: true`; the demo enables it by default.

### Breaking changes

- Standard-specific `BeatmapLoader` no longer accepts an injected ruleset. Loading returns an opaque `PreparedBeatmap` with read-only `beatmap` and `clockRate` properties.
- Prepared-map attachment and direct renderer constructors require authentic library handles. Direct renderer `getBeatmap` is renamed to `beatmap`.
- Canvas resizing rejects non-positive or non-finite dimensions and device pixel ratios.

### Changed

- Cache prepared slider path vertex bounds and use path invalidation IDs for buffered path reuse; release oversized scratch buffers after compositing. Name the path buffer and geometry helpers after their roles in osu!framework's buffered path drawing.
- Let each Argon follow point own its timed drawing and place the autoplay cursor drawable with other standard drawables.
- Separate canvas lifecycle, preparation, projections, animation evaluation, and procedural appearance; construct complete drawable collections without virtual initialization from base constructors.
- Move timeline composition into an internal ruleset-neutral renderer. Extension contracts remain internal.
- Own slider path buffers and appearance independently per renderer; restore nested canvas state on painting errors and preserve resources across identical resizes.
- Coalesce demo updates into one frame scheduler, skip hidden fullscreen timelines, update stable controls on state changes, and lazy-load showcase maps with stale-request protection and explicit teardown.

### Fixed

- Match Argon's cursor trail with small white additive stamps, spatial interpolation, and its skin-specific fade exponent.
- Bound ruler density across timing-point changes and search directly for the first visible timing segment.
- Skip invisible circle and approach-circle drawing work.
- Release failed path buffers and prevent disposed direct renderers from reallocating resources.
- Refresh locked development dependencies to resolve npm audit findings.

See the [migration guide](MIGRATION.md#migrating-from-030) for examples.

## 0.3.0 - 2026-09-05

### Breaking changes

- Renamed the public `StandardBeatmapPreview` export to `StandardBeatmapPreviewer` and `StandardRenderer` to `StandardBeatmapRenderer`.
- Renamed the `PlayfieldOffset` type to `Offset` and the `BeatmapPreviewOptions.playfieldOffset` option to `offset`.
- Removed the renderer's protected `DEFAULT_COLORS` getter. Supply custom combo colors through `beatmap.colors.comboColors` before loading or rendering the map.
- Standard previews now scale and center the 640 × 480 logical playfield to fit the canvas, preserving its aspect ratio. Custom offsets are applied in logical playfield coordinates before scaling.

See the [migration guide](MIGRATION.md#migrating-from-020) for updated imports and options.

### Added

- `StandardTimelinePreviewer`, `StandardTimelineRenderer`, and `TimelineViewport` for a centered hitobject timeline with zoom, configurable object sizes, and a timing-aligned beat ruler.
- Timeline seeking, zoom controls, beat subdivisions, keyboard navigation, and fullscreen playfield resizing in the interactive demo.
- A ruleset-agnostic `BeatmapLoader` and `loadPreparedBeatmap()` on both previewers to share one prepared beatmap across independent views.
- Argon-style spinner disc, rotating ticks, side progress arcs, centre rings, and glow, with deterministic animations for seeking.

### Changed

- Select visible hitobjects through an interval index and reuse slider body rasters through a bounded per-canvas cache.
- Release renderer caches when resizing, replacing a beatmap, or disposing a view. Direct renderer users should call `dispose()` when finished.

### Fixed

- Center combo numbers using measured text bounds.
- Clip slider raster bounds to the visible canvas and account for playfield scaling and device pixel ratio when allocating rendering surfaces.
- Isolate beatmap preparation from its source and restart from the original decoded map when replacing mods, preventing shared geometry mutation and compounded mod effects.
- Use fallback combo colors without mutating the shared beatmap.
- Keep spinners visible for their full fade-out, including the longer Hidden fade.
- Update the locked development dependencies `nanoid` to `3.3.18` and `postcss` to `8.5.28` to resolve dependency audit findings.

## 0.2.0 - 2026-07-22

### Added

- Argon-style slider repeats and score-point ticks based on ppy/osu rendering behavior.
- Argon slider ball and follow circle with directional, entrance, exit, and tick-pulse animations.
- Interactive renderer demo with bundled showcase beatmaps, playback controls, timeline seeking, and local `.osu` file loading.
- Slider renderer tests covering paths, repeats, ticks, and the slider ball.

### Changed

- Separated slider path rendering from the slider body and corrected the end-cap geometry.
- Made the Argon Pro slider body translucent so the playfield remains visible through it.
- Updated `osu-standard-stable`, TypeScript, and Vite to their current releases.
- Raised the development requirement to Node.js 20.19 or newer.
