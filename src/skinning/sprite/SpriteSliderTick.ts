import Sprite from "../../drawables/Sprite";
import type { HitObjectInput, SkinComponent, SkinContext } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { clamp01 } from "../argon/Animation";
import { evaluateKeyframes } from "../../internal/KeyframeTrack";

/** Construction options for {@link SpriteSliderTick}. */
export interface SpriteSliderTickOptions {
    /**
     * Multiplicatively tint the tick with the slider's combo colour.
     * @default false
     */
    readonly tint?: boolean;
}

/**
 * Sprite-based slider score tick with pop-in scale (`0.5 -> 1.2 -> 1.0`),
 * Hidden fade-out support, and optional animated frames.
 */
export default class SpriteSliderTick implements SkinComponent<HitObjectInput> {
    private static readonly FADE_IN_DURATION = 150;
    private readonly sprite: Sprite;
    private readonly tint: boolean;

    /**
     * @param source - Static sprite or animated frame sequence (`sliderscorepoint`).
     * @param options - Optional tint configuration.
     * @throws {RangeError} If `source` has invalid dimensions or sequence parameters.
     */
    constructor(source: SpriteSource, options: SpriteSliderTickOptions = {}) {
        this.sprite = new Sprite(source);
        this.tint = options.tint ?? false;
    }

    public draw(ctx: SkinContext, input: HitObjectInput, time: number): void {
        const appear = input.startTime - input.timePreempt;
        if (!Number.isFinite(time) || time < appear || time > input.startTime || !(input.radius > 0)) return;

        let opacity =
            input.opacity ??
            evaluateKeyframes(
                [
                    { time: appear, value: 0 },
                    { time: appear + Math.min(SpriteSliderTick.FADE_IN_DURATION, input.timeFadeIn), value: 1, easing: "outQuad" },
                ],
                time
            );

        if (input.hidden && input.opacity === undefined) {
            const fadeOutDuration = Math.min(Math.max(0, input.timePreempt - SpriteSliderTick.FADE_IN_DURATION), 1000);
            const fadeOutStart = input.startTime - fadeOutDuration;
            const hiddenFade = 1 - clamp01((time - fadeOutStart) / Math.max(1, fadeOutDuration));
            opacity = Math.min(opacity, hiddenFade);
        }

        if (!(opacity > 0.001)) return;

        const popScale = evaluateKeyframes(
            [
                { time: appear, value: 0.5 },
                { time: appear + 100, value: 1.2, easing: "outQuad" },
                { time: appear + 180, value: 1.0, easing: "outQuad" },
            ],
            time
        );

        this.sprite.setPosition(input.position).setScale((input.radius / 64) * popScale);
        this.sprite.alpha = opacity;
        this.sprite.colour = this.tint ? input.colour : undefined;
        this.sprite.draw(ctx, time - appear);
    }
}
