import Sprite from "../../drawables/Sprite";
import type { ReverseArrowInput, SkinComponent, SkinContext } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { clamp01 } from "../argon/Animation";
import { outQuad } from "../../internal/autoplay/CursorEasing";
import { evaluateKeyframes } from "../../internal/KeyframeTrack";

/** Construction options for {@link SpriteReverseArrow}. */
export interface SpriteReverseArrowOptions {
    /**
     * Multiplicatively tint the reverse arrow with the slider's combo colour.
     * @default false
     */
    readonly tint?: boolean;
}

/**
 * Sprite-based slider reverse arrow with osu! 300 ms pulse (`1.3 -> 1.0`),
 * rotation alignment to the slider tangent, and post-hit burst fade.
 */
export default class SpriteReverseArrow implements SkinComponent<ReverseArrowInput> {
    private readonly sprite: Sprite;
    private readonly tint: boolean;

    /**
     * @param source - Static sprite or animated frame sequence (`reversearrow`).
     * @param options - Optional tint configuration.
     * @throws {RangeError} If `source` has invalid dimensions or sequence parameters.
     */
    constructor(source: SpriteSource, options: SpriteReverseArrowOptions = {}) {
        this.sprite = new Sprite(source);
        this.tint = options.tint ?? false;
    }

    public draw(ctx: SkinContext, input: ReverseArrowInput, time: number): void {
        const appear = input.startTime - input.timePreempt;
        const hitTime = input.hitTime ?? input.endTime;
        if (!Number.isFinite(time) || time < appear || time > hitTime + 150 || !(input.radius > 0)) return;
        if (input.hidden && time > hitTime) return;

        const fadeInEnd = Math.min(appear + 150, hitTime);
        const peakOpacity = outQuad(clamp01((fadeInEnd - appear) / 150));
        const opacity =
            input.opacity ??
            evaluateKeyframes(
                [
                    { time: appear, value: 0 },
                    { time: fadeInEnd, value: peakOpacity, easing: "outQuad" },
                    { time: hitTime, value: peakOpacity },
                    { time: hitTime + 150, value: 0, easing: "outQuad" },
                ],
                time
            );
        if (!(opacity > 0.001)) return;

        let animScale = 1;

        if (time <= hitTime) {
            const cycle = (((time - appear) % 300) + 300) % 300;
            animScale = evaluateKeyframes(
                [
                    { time: 0, value: 1.3 },
                    { time: 300, value: 1.0, easing: "outQuad" },
                ],
                cycle
            );
        } else {
            animScale = evaluateKeyframes(
                [
                    { time: hitTime, value: 1.0 },
                    { time: hitTime + 150, value: 1.4, easing: "outQuad" },
                ],
                time
            );
        }

        this.sprite.setPosition(input.position).setScale((input.radius / 64) * animScale);
        this.sprite.rotation = input.rotation;
        this.sprite.alpha = opacity;
        this.sprite.colour = this.tint ? input.colour : undefined;
        this.sprite.draw(ctx, time - appear);
    }
}
