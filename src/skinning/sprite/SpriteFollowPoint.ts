import Sprite from "../../drawables/Sprite";
import type { FollowPointInput, SkinComponent, SkinContext } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { outQuad } from "../../internal/autoplay/CursorEasing";

const DEFAULT_FOLLOW_POINT_SCALE = 1 / 1.6;

/** Construction options for {@link SpriteFollowPoint}. */
export interface SpriteFollowPointOptions {
    /**
     * Logical-to-playfield scale factor.
     * @default 1 / 1.6
     */
    readonly scale?: number;
}

/**
 * Sprite-based follow point supporting static images or animated frame sequences
 * with osu! eased trajectory interpolation, scale-in (`1.5 -> 1.0`), and fade-out.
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
        const scale = options.scale ?? DEFAULT_FOLLOW_POINT_SCALE;

        if (!Number.isFinite(scale) || scale <= 0) {
            throw new RangeError("Sprite follow point scale must be a positive finite number");
        }

        this.sprite = new Sprite(source, { maximumSize: 512 });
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
