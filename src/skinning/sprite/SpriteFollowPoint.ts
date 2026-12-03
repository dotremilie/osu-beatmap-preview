import Sprite from "../../drawables/Sprite";
import type { FollowPointInput, SkinComponent, SkinContext } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { outQuad } from "../../internal/autoplay/CursorEasing";

// lazer crops legacy follow point art to (OBJECT_RADIUS * 2, OBJECT_RADIUS).
const MAXIMUM_WIDTH = 128;
const MAXIMUM_HEIGHT = 64;

/** Construction options for {@link SpriteFollowPoint}. */
export interface SpriteFollowPointOptions {
    /**
     * Extra multiplier on top of the follow point's object scale and `1.5 -> 1.0` scale-in.
     * At `1`, logical sprite pixels match osu! playfield pixels at object scale `1`, as in osu!lazer.
     * @default 1
     */
    readonly scale?: number;
}

/**
 * Sprite-based follow point supporting static images or animated frame sequences
 * with osu! eased trajectory interpolation, scale-in (`1.5 -> 1.0`), and fade-out.
 * Artwork exceeding 128 x 64 logical pixels is centre-cropped per axis, as in osu!lazer.
 */
export default class SpriteFollowPoint implements SkinComponent<FollowPointInput> {
    private readonly sprite: Sprite;
    private readonly baseScale: number;

    /**
     * @param source - Static sprite or animated frame sequence (`followpoint`).
     * @param options - Optional playfield scale factor.
     * @throws {RangeError} If `options.scale` is not positive/finite, or `source` is invalid.
     */
    constructor(source: SpriteSource, options: SpriteFollowPointOptions = {}) {
        const scale = options.scale ?? 1;

        if (!Number.isFinite(scale) || scale <= 0) {
            throw new RangeError("Sprite follow point scale must be a positive finite number");
        }

        this.sprite = new Sprite(source, { maximumWidth: MAXIMUM_WIDTH, maximumHeight: MAXIMUM_HEIGHT });
        this.baseScale = scale;
    }

    public draw(ctx: SkinContext, point: FollowPointInput, beatmapTimeMs: number): void {
        if (!Number.isFinite(beatmapTimeMs) || beatmapTimeMs <= point.fadeInTimeMs || beatmapTimeMs >= point.fadeOutTimeMs + 400) {
            return;
        }

        const entrance = Math.min(1, (beatmapTimeMs - point.fadeInTimeMs) / 400);
        const easedEntrance = outQuad(entrance);
        const fadeOutProgress = Math.max(0, (beatmapTimeMs - point.fadeOutTimeMs) / 400);
        const peakOpacity = Math.min(1, (point.fadeOutTimeMs - point.fadeInTimeMs) / 400);
        const opacity = beatmapTimeMs < point.fadeOutTimeMs ? entrance : peakOpacity * (1 - fadeOutProgress);
        if (!(opacity > 0.001)) return;

        const x = point.startX + (point.endX - point.startX) * easedEntrance;
        const y = point.startY + (point.endY - point.startY) * easedEntrance;
        const scale = point.scale * (1.5 - 0.5 * easedEntrance) * this.baseScale;
        this.sprite.setPosition({ x, y }).setScale(scale);
        this.sprite.rotation = point.rotationRadians;
        this.sprite.alpha = opacity;
        this.sprite.draw(ctx, beatmapTimeMs - point.fadeInTimeMs);
    }
}
