import Sprite from "../../drawables/Sprite";
import type { SkinComponent, SkinContext, SliderBallInput } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { clamp01, outQuint } from "../argon/Animation";
import { evaluateKeyframes } from "../../internal/KeyframeTrack";

/** Construction options for {@link SpriteSliderBall}. */
export interface SpriteSliderBallOptions {
    /**
     * Multiplicatively tint the slider ball with the slider's combo colour (osu! `AllowSliderBallTint`).
     * @default false
     */
    readonly tint?: boolean;

    /**
     * Mirror vertically when travelling leftward (osu! `SliderBallFlip`).
     * @default true
     */
    readonly flip?: boolean;

    /** Optional additive specular highlight sprite (`sliderb-spec`). */
    readonly specular?: SpriteSource;
}

/**
 * Sprite-based slider ball supporting static or animated frames, optional combo tinting,
 * directional vertical flip, and an additive specular overlay.
 */
export default class SpriteSliderBall implements SkinComponent<SliderBallInput> {
    private readonly ball: Sprite;
    private readonly tint: boolean;
    private readonly flip: boolean;
    private readonly specular?: Sprite;

    /**
     * @param source - Static sprite or animated frame sequence (`sliderb`).
     * @param options - Optional tint, flip, and specular overlay configuration.
     * @throws {RangeError} If `source` or `options.specular` has invalid dimensions or sequence parameters.
     */
    constructor(source: SpriteSource, options: SpriteSliderBallOptions = {}) {
        this.ball = new Sprite(source);
        this.tint = options.tint ?? false;
        this.flip = options.flip ?? true;
        this.specular = options.specular ? new Sprite(options.specular, { blending: "lighter" }) : undefined;
    }

    public draw(ctx: SkinContext, input: SliderBallInput, time: number): void {
        if (!Number.isFinite(time) || time < input.startTime || time > input.endTime + 50 || !(input.radius > 0)) return;

        const enterEnd = Math.min(input.startTime + 50, input.endTime);
        const peakOpacity = outQuint(clamp01((enterEnd - input.startTime) / 50));
        const opacity =
            input.opacity ??
            evaluateKeyframes(
                [
                    { time: input.startTime, value: 0 },
                    { time: enterEnd, value: peakOpacity, easing: "outQuint" },
                    { time: input.endTime, value: peakOpacity },
                    { time: input.endTime + 50, value: 0, easing: "outQuint" },
                ],
                time
            );
        if (!(opacity > 0.001)) return;

        const elapsed = time - input.startTime;
        const scale = input.radius / 64;
        const flipY = this.flip && Math.cos(input.rotation) < 0;

        this.ball.setPosition(input.position).setScale(scale, flipY);
        this.ball.rotation = input.rotation;
        this.ball.alpha = opacity;
        this.ball.colour = this.tint ? input.colour : undefined;
        this.ball.draw(ctx, elapsed);

        if (this.specular) {
            this.specular.setPosition(input.position).setScale(scale);
            this.specular.alpha = opacity * 0.85;
            this.specular.draw(ctx, elapsed);
        }
    }
}
