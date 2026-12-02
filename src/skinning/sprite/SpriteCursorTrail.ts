import Sprite from "../../drawables/Sprite";
import type { CursorTrailInput, SkinComponent, SkinContext } from "../SkinComponent";
import type { SpriteAsset, SpriteSource } from "../SpriteAsset";
import { clamp01 } from "../argon/Animation";
import { DEFAULT_SPRITE_CURSOR_SCALE, spriteCursorScale } from "./SpriteCursor";

/** osu!lazer CursorTrail.cs default IntervalMultiplier (1 / 2.5). */
const SMOOTH_INTERVAL_MULTIPLIER = 1 / 2.5;
const MAX_TRAIL_STAMPS = 320;

/** Construction options for {@link SpriteCursorTrail}. */
export interface SpriteCursorTrailOptions {
    /**
     * Render 60 Hz 150 ms disjoint stamps (classic skins without `cursormiddle`) instead of
     * spatially interpolated smooth stamps.
     * @default false
     */
    readonly disjoint?: boolean;

    /**
     * Match cursor click expansion (`1.0 <-> 1.3`) on trail stamps.
     * @default true
     */
    readonly expand?: boolean;

    /**
     * Non-transparent diameter of the trail texture in logical pixels.
     * Passing `0` skips rendering (useful for blank placeholder trail textures).
     */
    readonly visibleDiameter?: number;

    /**
     * Logical-to-playfield scale factor.
     * @default 1 / 1.6
     */
    readonly scale?: number;
}

/**
 * Sprite-based cursor trail rendered with additive blending (`"lighter"`), supporting
 * smooth spatial interpolation or disjoint 60 Hz stamps, click expansion, and animated frames.
 */
export default class SpriteCursorTrail implements SkinComponent<CursorTrailInput> {
    private readonly stamp: Sprite;
    private readonly disjoint: boolean;
    private readonly expand: boolean;
    private readonly partScale: number;
    private readonly baseSpacing: number;
    private readonly visibleDiameter: number;

    /**
     * @param source - Static sprite or animated frame sequence (`cursortrail`).
     * @param options - Optional disjoint mode, click expansion, visible diameter, and scale settings.
     * @throws {RangeError} If `options.scale` is not positive/finite, `options.visibleDiameter` is negative/non-finite, or `source` is invalid.
     */
    constructor(source: SpriteSource, options: SpriteCursorTrailOptions = {}) {
        const scale = options.scale ?? DEFAULT_SPRITE_CURSOR_SCALE;

        if (!Number.isFinite(scale) || scale <= 0) {
            throw new RangeError("Sprite cursor trail scale must be a positive finite number");
        }

        if (options.visibleDiameter !== undefined && (!Number.isFinite(options.visibleDiameter) || options.visibleDiameter < 0)) {
            throw new RangeError("Sprite cursor trail visibleDiameter must be a non-negative finite number");
        }

        this.stamp = new Sprite(source, { maximumSize: Number.POSITIVE_INFINITY, blending: "lighter" });
        this.disjoint = options.disjoint ?? false;
        this.expand = options.expand ?? true;
        this.partScale = scale;

        const first = this.stamp.defaultFrame;
        const rawSize = Math.max(first.width, first.height);
        this.visibleDiameter = options.visibleDiameter ?? rawSize;
        const effectiveSize = Math.min(rawSize, Math.max(1, this.visibleDiameter)) * this.partScale;
        this.baseSpacing = Math.max(1.5, effectiveSize * SMOOTH_INTERVAL_MULTIPLIER);
    }

    public draw(ctx: SkinContext, input: CursorTrailInput, timeMs = 0): void {
        const samples = input.samples;
        if (samples.length === 0 || this.visibleDiameter <= 0) return;

        ctx.save();

        try {
            ctx.globalCompositeOperation = this.stamp.blending;
            ctx.shadowBlur = 0;

            if (this.disjoint) {
                this.drawDisjoint(ctx, samples, timeMs);
            } else {
                this.drawSmooth(ctx, samples, timeMs);
            }
        } finally {
            ctx.restore();
        }
    }

    private drawDisjoint(ctx: SkinContext, samples: CursorTrailInput["samples"], timeMs: number): void {
        const lastIndex = samples.length - 1;

        for (let index = 0; index <= lastIndex; index++) {
            if (index !== lastIndex && (lastIndex - index) % 2 !== 0) continue;
            const sample = samples[index];
            if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) continue;
            const lifetime = (sample.opacity - 0.5) * 2;
            if (!(lifetime > 0.001)) continue;
            const stampTime = sample.timeMs ?? timeMs;
            const scale =
                sample.timeMs !== undefined
                    ? spriteCursorScale(sample.press, sample.timeMs, sample.clockRate ?? 1, this.expand)
                    : 1;
            const frame = this.stamp.getFrameAt(stampTime);
            this.drawStamp(ctx, frame, sample.x, sample.y, scale, lifetime);
        }
    }

    private drawSmooth(ctx: SkinContext, samples: CursorTrailInput["samples"], timeMs: number): void {
        if (samples.length < 2) return;

        let totalDistance = 0;

        for (let index = 1; index < samples.length; index++) {
            const distance = Math.hypot(samples[index].x - samples[index - 1].x, samples[index].y - samples[index - 1].y);
            if (Number.isFinite(distance) && distance > 0) totalDistance += distance;
        }

        if (!(totalDistance > 0)) return;

        const spacing = Math.max(this.baseSpacing, totalDistance / MAX_TRAIL_STAMPS);
        let distanceToNextStamp = spacing;
        let previousScale =
            samples[0].timeMs !== undefined
                ? spriteCursorScale(samples[0].press, samples[0].timeMs, samples[0].clockRate ?? 1, this.expand)
                : 1;

        for (let index = 1; index < samples.length; index++) {
            const previous = samples[index - 1];
            const current = samples[index];
            const currentScale =
                current.timeMs !== undefined
                    ? spriteCursorScale(current.press, current.timeMs, current.clockRate ?? 1, this.expand)
                    : 1;
            const distance = Math.hypot(current.x - previous.x, current.y - previous.y);

            if (!Number.isFinite(distance) || distance <= 0) {
                previousScale = currentScale;
                continue;
            }

            const previousTime = previous.timeMs ?? timeMs;
            const currentTime = current.timeMs ?? timeMs;

            for (; distanceToNextStamp <= distance; distanceToNextStamp += spacing) {
                const progress = distanceToNextStamp / distance;
                const lifetime = previous.opacity + (current.opacity - previous.opacity) * progress;

                if (lifetime > 0.001) {
                    const frame = this.stamp.getFrameAt(previousTime + (currentTime - previousTime) * progress);
                    this.drawStamp(
                        ctx,
                        frame,
                        previous.x + (current.x - previous.x) * progress,
                        previous.y + (current.y - previous.y) * progress,
                        previousScale + (currentScale - previousScale) * progress,
                        lifetime
                    );
                }
            }

            distanceToNextStamp -= distance;
            previousScale = currentScale;
        }
    }

    private drawStamp(ctx: SkinContext, asset: Readonly<SpriteAsset>, x: number, y: number, clickScale: number, opacity: number): void {
        const clampedOpacity = clamp01(opacity);
        if (!(clampedOpacity > 0) || !Number.isFinite(clickScale) || clickScale <= 0) return;
        const scale = this.partScale * clickScale;
        const width = asset.width * scale;
        const height = asset.height * scale;
        const previousAlpha = ctx.globalAlpha;
        ctx.globalAlpha = previousAlpha * clampedOpacity;
        ctx.drawImage(asset.image, x - width / 2, y - height / 2, width, height);
        ctx.globalAlpha = previousAlpha;
    }
}
