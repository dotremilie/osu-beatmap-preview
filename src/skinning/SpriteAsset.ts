/** A decoded 2D image paired with its logical osu! sprite dimensions (1x coordinates). */
export interface SpriteAsset {
    /** Ready-to-draw image source (e.g. `HTMLImageElement`, `ImageBitmap`, or `OffscreenCanvas`). */
    readonly image: CanvasImageSource;

    /** Logical width in 1x sprite pixels (e.g. `128` for a `256x256` `@2x` asset). */
    readonly width: number;

    /** Logical height in 1x sprite pixels (e.g. `128` for a `256x256` `@2x` asset). */
    readonly height: number;
}

/** Deterministic frame sequence played by elapsed time in milliseconds. */
export interface SpriteSequence {
    /** Ordered animation frames; must contain at least one {@link SpriteAsset}. */
    readonly frames: readonly SpriteAsset[];

    /** Duration of each frame in milliseconds; must be a positive finite number. */
    readonly frameDurationMs: number;

    /**
     * Whether the animation wraps back to frame 0 after the final frame, or clamps on the final frame.
     * @default true
     */
    readonly loop?: boolean;
}

/** Either a single static {@link SpriteAsset} or a deterministic {@link SpriteSequence}. */
export type SpriteSource = SpriteAsset | SpriteSequence;

/** Bitmap glyph table used by {@link SpriteHitCircle} to render combo numbers from skin textures. */
export interface SpriteFont {
    /** Glyph sprites keyed by single character, e.g. `"0"` through `"9"`. */
    readonly glyphs: Readonly<Partial<Record<string, SpriteAsset>>>;

    /**
     * Horizontal overlap subtracted between adjacent glyphs in logical sprite pixels (osu! `HitCircleOverlap`).
     * @default 0
     */
    readonly overlap?: number;

    /**
     * Scale multiplier applied on top of `circleRadius / 64`.
     * @default 0.8
     */
    readonly scale?: number;
}

/** Validated, deeply frozen snapshot of a {@link SpriteSequence}. */
export interface ResolvedSpriteSequence {
    readonly frames: readonly Readonly<SpriteAsset>[];
    readonly frameDurationMs: number;
    readonly loop: boolean;
}

/** Validated, deeply frozen snapshot of a {@link SpriteFont}. */
export interface ResolvedSpriteFont {
    readonly glyphs: Readonly<Partial<Record<string, Readonly<SpriteAsset>>>>;
    readonly overlap: number;
    readonly scale: number;
}

/** Validated, immutable snapshot of either a static sprite or a frame sequence. */
export type ResolvedSpriteSource = Readonly<SpriteAsset> | Readonly<ResolvedSpriteSequence>;

/** Type guard distinguishing a {@link SpriteSequence} from a single {@link SpriteAsset}. */
export function isSpriteSequence(source: SpriteSource): source is SpriteSequence {
    return "frames" in source;
}

/**
 * Validates and freezes a single {@link SpriteAsset}.
 *
 * @throws {RangeError} If `width` or `height` is not a positive finite number.
 */
export function snapshotSprite(asset: SpriteAsset): Readonly<SpriteAsset> {
    if (![asset.width, asset.height].every((value) => Number.isFinite(value) && value > 0)) {
        throw new RangeError("Sprite logical dimensions must be positive finite numbers");
    }

    return Object.freeze({ image: asset.image, width: asset.width, height: asset.height });
}

/**
 * Validates and freezes a static {@link SpriteAsset} or {@link SpriteSequence}.
 *
 * @throws {RangeError} If any frame dimensions are invalid, `frames` is empty, or `frameDurationMs` is not positive/finite.
 */
export function snapshotSpriteSource(source: SpriteSource): ResolvedSpriteSource {
    if (!isSpriteSequence(source)) return snapshotSprite(source);

    if (!source.frames.length) {
        throw new RangeError("Sprite sequence must contain at least one frame");
    }

    if (!Number.isFinite(source.frameDurationMs) || source.frameDurationMs <= 0) {
        throw new RangeError("Sprite sequence frameDurationMs must be a positive finite number");
    }

    return Object.freeze({
        frames: Object.freeze(source.frames.map(snapshotSprite)),
        frameDurationMs: source.frameDurationMs,
        loop: source.loop ?? true,
    });
}

/**
 * Validates and freezes a {@link SpriteFont}, resolving default `overlap` (`0`) and `scale` (`0.8`).
 *
 * @throws {RangeError} If `overlap` is non-finite, `scale` is non-positive/non-finite, or any glyph has invalid dimensions.
 */
export function snapshotSpriteFont(font: SpriteFont): Readonly<ResolvedSpriteFont> {
    const overlap = font.overlap ?? 0;
    const scale = font.scale ?? 0.8;

    if (!Number.isFinite(overlap)) {
        throw new RangeError("Sprite font overlap must be a finite number");
    }

    if (!Number.isFinite(scale) || scale <= 0) {
        throw new RangeError("Sprite font scale must be a positive finite number");
    }

    const glyphs: Partial<Record<string, Readonly<SpriteAsset>>> = {};

    for (const [key, glyph] of Object.entries(font.glyphs)) {
        if (glyph !== undefined) glyphs[key] = snapshotSprite(glyph);
    }

    return Object.freeze({
        glyphs: Object.freeze(glyphs),
        overlap,
        scale,
    });
}

/**
 * Deterministically resolves the active frame of a static sprite or {@link SpriteSequence} at `elapsedMs`.
 * Non-positive or non-finite timestamps resolve to frame `0`.
 *
 * @param source - Static sprite or frame sequence.
 * @param elapsedMs - Elapsed animation time in milliseconds.
 * @returns The active {@link SpriteAsset} frame.
 * @throws {RangeError} If `source` is a sequence with zero frames.
 */
export function resolveSpriteFrame(source: SpriteSource, elapsedMs: number): SpriteAsset {
    if (!isSpriteSequence(source)) return source;
    const count = source.frames.length;

    if (count === 0) {
        throw new RangeError("Sprite sequence must contain at least one frame");
    }

    if (count === 1 || !Number.isFinite(elapsedMs) || elapsedMs <= 0 || !Number.isFinite(source.frameDurationMs) || source.frameDurationMs <= 0) {
        return source.frames[0];
    }

    const index = Math.floor(elapsedMs / source.frameDurationMs);

    return (source.loop ?? true) ? source.frames[index % count] : source.frames[Math.min(count - 1, index)];
}
