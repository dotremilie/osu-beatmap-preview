import Drawable from "./Drawable";
import type { SkinColour, SkinContext } from "../skinning/SkinComponent";
import {
    isSpriteSequence,
    resolveSpriteFrame,
    snapshotSpriteSource,
    type ResolvedSpriteSource,
    type SpriteAsset,
    type SpriteSource,
} from "../skinning/SpriteAsset";
import { createOffscreenSurface, releaseOffscreenCanvas, type OffscreenCanvasSurface } from "../internal/OffscreenSurface";
import { fitRasterSize } from "../internal/SliderRasterSize";

/** Anchor point of a {@link Sprite} relative to its `(x, y)` position. */
export type SpriteOrigin = "centre" | "top-left";

/** Construction options for {@link Sprite}. */
export interface SpriteOptions {
    /**
     * Maximum logical dimension per axis before centre-cropping (matching osu! `WithMaximumSize`).
     * Use `Infinity` to disable cropping.
     * @default 256
     */
    readonly maximumSize?: number;

    /**
     * Maximum logical width before centre-cropping, overriding {@link maximumSize} horizontally.
     * @default maximumSize
     */
    readonly maximumWidth?: number;

    /**
     * Maximum logical height before centre-cropping, overriding {@link maximumSize} vertically.
     * @default maximumSize
     */
    readonly maximumHeight?: number;

    /**
     * Drawing anchor relative to `(x, y)`.
     * @default "centre"
     */
    readonly origin?: SpriteOrigin;

    /**
     * Initial canvas compositing mode.
     * @default "source-over"
     */
    readonly blending?: GlobalCompositeOperation;
}

type RgbTuple = readonly [red: number, green: number, blue: number];

/** Source rectangle in decoded image pixel coordinates. */
interface TextureRect {
    readonly sx: number;
    readonly sy: number;
    readonly sw: number;
    readonly sh: number;
    readonly cropped: boolean;
}

const DEFAULT_MAXIMUM_SIZE = 256;
const TINT_CACHE_MAX_ENTRIES = 32;
const TINT_MAX_PIXELS = 4 * 1024 * 1024;
const tintCache = new WeakMap<CanvasImageSource, Map<string, OffscreenCanvasSurface>>();

/**
 * Drawable rendering a static {@link SpriteAsset} or deterministic {@link SpriteSequence}
 * with optional centre-cropping ({@link maximumSize}), multiplicative colour tinting, and
 * bounded per-image LRU tint caching.
 */
export default class Sprite extends Drawable {
    /** Immutable validated snapshot of the sprite or animation sequence. */
    public readonly source: ResolvedSpriteSource;

    /** Maximum logical width/height before centre-cropping is applied. */
    public maximumSize: number;

    /** Maximum logical width before centre-cropping; {@link maximumSize} applies when `undefined`. */
    public maximumWidth?: number;

    /** Maximum logical height before centre-cropping; {@link maximumSize} applies when `undefined`. */
    public maximumHeight?: number;

    /** Drawing anchor relative to `(x, y)`. */
    public origin: SpriteOrigin;

    /**
     * Creates a new sprite drawable and validates the supplied source dimensions/frames.
     *
     * @param source - Static sprite asset or animated frame sequence.
     * @param options - Optional cropping, origin, and blending configuration.
     * @throws {RangeError} If any frame has non-positive or non-finite dimensions, or an empty/invalid sequence.
     */
    constructor(source: SpriteSource, options: SpriteOptions = {}) {
        super();
        this.source = snapshotSpriteSource(source);
        this.maximumSize = options.maximumSize ?? DEFAULT_MAXIMUM_SIZE;
        this.maximumWidth = options.maximumWidth;
        this.maximumHeight = options.maximumHeight;
        this.origin = options.origin ?? "centre";
        if (options.blending) this.blending = options.blending;
    }

    /** First frame of a sequence, or the static asset itself. */
    public get defaultFrame(): Readonly<SpriteAsset> {
        return isSpriteSequence(this.source) ? this.source.frames[0] : this.source;
    }

    /**
     * Resolves the frame active at `elapsedMs` for this sprite's source.
     *
     * @param elapsedMs - Non-negative elapsed animation time in milliseconds.
     * @returns The active {@link SpriteAsset} frame.
     */
    public getFrameAt(elapsedMs: number): SpriteAsset {
        return resolveSpriteFrame(this.source, elapsedMs);
    }

    protected override drawInternal(ctx: SkinContext, elapsedMs: number): void {
        const asset = resolveSpriteFrame(this.source, elapsedMs);
        const width = Math.min(asset.width, this.maximumWidth ?? this.maximumSize);
        const height = Math.min(asset.height, this.maximumHeight ?? this.maximumSize);
        const cropped = width !== asset.width || height !== asset.height;
        const rgb = this.colour ? resolveTintColour(this.colour) : undefined;
        const destWidth = width * Math.abs(this.scaleX);
        const destHeight = height * Math.abs(this.scaleY);
        const destX = this.origin === "centre" ? -destWidth / 2 : 0;
        const destY = this.origin === "centre" ? -destHeight / 2 : 0;

        if (rgb) {
            const tinted = getTintedTexture(ctx, asset, width, height, cropped, rgb);
            ctx.drawImage(tinted, destX, destY, destWidth, destHeight);
        } else if (cropped) {
            const rect = getTextureRect(asset, width, height, true);
            ctx.drawImage(asset.image, rect.sx, rect.sy, rect.sw, rect.sh, destX, destY, destWidth, destHeight);
        } else {
            ctx.drawImage(asset.image, destX, destY, destWidth, destHeight);
        }
    }
}

/**
 * Computes the centre-cropped source rectangle in decoded image pixel coordinates.
 *
 * @param asset - Sprite asset whose logical size maps onto the decoded image dimensions.
 * @param logicalWidth - Clamped logical width to extract.
 * @param logicalHeight - Clamped logical height to extract.
 * @param cropped - Whether logical dimensions are smaller than the full sprite.
 * @returns Source crop coordinates in decoded image pixels.
 * @throws {RangeError} If the underlying `CanvasImageSource` has non-positive or non-finite pixel dimensions.
 */
export function getTextureRect(asset: SpriteAsset, logicalWidth: number, logicalHeight: number, cropped: boolean): TextureRect {
    // The decoded image's pixel dimensions are independent of logical density.
    const { width: pixelWidth, height: pixelHeight } = getTextureSize(asset.image);
    if (!cropped) return { sx: 0, sy: 0, sw: pixelWidth, sh: pixelHeight, cropped: false };
    const sw = (pixelWidth * logicalWidth) / asset.width;
    const sh = (pixelHeight * logicalHeight) / asset.height;

    return { sx: (pixelWidth - sw) / 2, sy: (pixelHeight - sh) / 2, sw, sh, cropped: true };
}

function clampByte(value: number): number {
    if (!Number.isFinite(value)) return 255;

    return Math.max(0, Math.min(255, Math.round(value)));
}

function resolveTintColour(colour: SkinColour): RgbTuple | undefined {
    const red = clampByte(colour.red);
    const green = clampByte(colour.green);
    const blue = clampByte(colour.blue);

    return red === 255 && green === 255 && blue === 255 ? undefined : [red, green, blue];
}

function getTintedTexture(
    ctx: SkinContext,
    asset: SpriteAsset,
    logicalWidth: number,
    logicalHeight: number,
    cropped: boolean,
    rgb: RgbTuple
): OffscreenCanvasSurface {
    const rect = getTextureRect(asset, logicalWidth, logicalHeight, cropped);
    const key = rect.cropped
        ? `${rgb[0]},${rgb[1]},${rgb[2]}:${rect.sx},${rect.sy},${rect.sw},${rect.sh}`
        : `${rgb[0]},${rgb[1]},${rgb[2]}`;

    const cached = getCachedTint(asset.image, key);
    if (cached) return cached;

    const { pixelWidth: targetWidth, pixelHeight: targetHeight } = fitRasterSize(
        Math.max(1, Math.round(rect.sw)),
        Math.max(1, Math.round(rect.sh)),
        TINT_MAX_PIXELS
    );
    const surface = createOffscreenSurface(ctx, targetWidth, targetHeight);
    if (!surface) throw new Error("Sprite tinting requires an offscreen 2D canvas");

    try {
        tintTexture(surface.context, asset.image, rect, targetWidth, targetHeight, rgb);
    } catch (error) {
        releaseOffscreenCanvas(surface.canvas);

        throw error;
    }

    storeCachedTint(asset.image, key, surface.canvas);

    return surface.canvas;
}

function tintTexture(
    tintCtx: SkinContext,
    image: CanvasImageSource,
    rect: TextureRect,
    width: number,
    height: number,
    rgb: RgbTuple
): void {
    const drawSource = () => {
        if (rect.cropped) tintCtx.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, width, height);
        else tintCtx.drawImage(image, 0, 0, width, height);
    };

    drawSource();
    const imageData = tryReadImageData(tintCtx, width, height);

    if (imageData) {
        applyPixelTint(imageData.data, rgb);
        tintCtx.putImageData(imageData, 0, 0);

        return;
    }

    // Fallback for cross-origin tainted or minimal contexts without getImageData.
    tintCtx.globalCompositeOperation = "multiply";
    tintCtx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    tintCtx.fillRect(0, 0, width, height);
    tintCtx.globalCompositeOperation = "destination-in";
    drawSource();
    tintCtx.globalCompositeOperation = "source-over";
}

function tryReadImageData(ctx: SkinContext, width: number, height: number): ImageData | null {
    if (typeof ctx.getImageData !== "function" || typeof ctx.putImageData !== "function") return null;

    try {
        return ctx.getImageData(0, 0, width, height);
    } catch {
        return null;
    }
}

function applyPixelTint(data: Uint8ClampedArray, [red, green, blue]: RgbTuple): void {
    for (let index = 0; index < data.length; index += 4) {
        if (data[index + 3] === 0) continue;
        data[index] = ((data[index] * red + 127) / 255) | 0;
        data[index + 1] = ((data[index + 1] * green + 127) / 255) | 0;
        data[index + 2] = ((data[index + 2] * blue + 127) / 255) | 0;
    }
}

function getCachedTint(image: CanvasImageSource, key: string): OffscreenCanvasSurface | undefined {
    const entries = tintCache.get(image);
    const cached = entries?.get(key);
    if (!cached || !entries) return undefined;
    entries.delete(key);
    entries.set(key, cached);

    return cached;
}

function storeCachedTint(image: CanvasImageSource, key: string, canvas: OffscreenCanvasSurface): void {
    let entries = tintCache.get(image);

    if (!entries) {
        entries = new Map();
        tintCache.set(image, entries);
    }

    if (entries.size >= TINT_CACHE_MAX_ENTRIES) {
        const oldestKey = entries.keys().next().value;

        if (oldestKey !== undefined) {
            const oldest = entries.get(oldestKey);
            entries.delete(oldestKey);
            if (oldest) releaseOffscreenCanvas(oldest);
        }
    }

    entries.set(key, canvas);
}

function getTextureSize(image: CanvasImageSource): { width: number; height: number } {
    let width: number;
    let height: number;

    if ("naturalWidth" in image) {
        width = image.naturalWidth;
        height = image.naturalHeight;
    } else if ("videoWidth" in image) {
        width = image.videoWidth;
        height = image.videoHeight;
    } else if ("displayWidth" in image) {
        width = image.displayWidth;
        height = image.displayHeight;
    } else {
        const { width: sourceWidth, height: sourceHeight } = image;
        width = typeof sourceWidth === "number" ? sourceWidth : sourceWidth.baseVal.value;
        height = typeof sourceHeight === "number" ? sourceHeight : sourceHeight.baseVal.value;
    }

    if (![width, height].every((value) => Number.isFinite(value) && value > 0)) {
        throw new RangeError("A cropped or tinted sprite must have positive image dimensions; supply a ready-to-draw image");
    }

    return { width, height };
}
