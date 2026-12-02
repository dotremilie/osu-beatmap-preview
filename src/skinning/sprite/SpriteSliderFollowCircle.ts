import Sprite from "../../drawables/Sprite";
import type { SkinComponent, SkinContext, SliderBallInput } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { clamp01 } from "../argon/Animation";
import { evaluateKeyframes, type Keyframe } from "../../internal/KeyframeTrack";

/** Construction options for {@link SpriteSliderFollowCircle}. */
export interface SpriteSliderFollowCircleOptions {
    /**
     * Multiplicatively tint the follow circle with the slider's combo colour.
     * @default false
     */
    readonly tint?: boolean;
}

/**
 * Sprite-based slider follow circle with osu! entrance expansion (0.5x to 1.0x over 300 ms),
 * exit fade/shrink (200 ms), and 1.08x tick-pulse transforms.
 */
export default class SpriteSliderFollowCircle implements SkinComponent<SliderBallInput> {
    private readonly sprite: Sprite;
    private readonly tint: boolean;

    /**
     * @param source - Static sprite or animated frame sequence (`sliderfollowcircle`).
     * @param options - Optional tint configuration.
     * @throws {RangeError} If `source` has invalid dimensions or sequence parameters.
     */
    constructor(source: SpriteSource, options: SpriteSliderFollowCircleOptions = {}) {
        this.sprite = new Sprite(source, { maximumSize: 512 });
        this.tint = options.tint ?? false;
    }

    public draw(ctx: SkinContext, input: SliderBallInput, time: number): void {
        if (!Number.isFinite(time) || time < input.startTime || time > input.endTime + 200 || !(input.radius > 0)) return;

        const enterEnd = Math.min(input.startTime + 300, input.endTime);
        const enterRatio = clamp01((enterEnd - input.startTime) / 300);
        const enterEased = 1 - Math.pow(1 - enterRatio, 3);
        const peakScale = 0.5 + 0.5 * enterEased;

        const opacityKeyframes: Keyframe[] = [
            { time: input.startTime, value: 0 },
            { time: enterEnd, value: enterEased, easing: "outCubic" },
            { time: input.endTime, value: enterEased },
            { time: input.endTime + 200, value: 0, easing: "outQuad" },
        ];
        const opacity = (input.opacity ?? 1) * evaluateKeyframes(opacityKeyframes, time);
        if (!(opacity > 0.001)) return;

        const scaleKeyframes: Keyframe[] = [
            { time: input.startTime, value: 0.5 },
            { time: enterEnd, value: peakScale, easing: "outCubic" },
            { time: input.endTime, value: peakScale },
            { time: input.endTime + 200, value: 0.8, easing: "outQuad" },
        ];
        let followScale = evaluateKeyframes(scaleKeyframes, time);

        // Pulse 1.0 -> 1.08 -> 1.0 on slider ticks once expanded.
        if (time <= input.endTime && followScale >= 0.98) {
            for (let index = input.tickTimes.length - 1; index >= 0; index--) {
                const tickTime = input.tickTimes[index];

                if (tickTime <= time) {
                    const elapsed = time - tickTime;

                    if (elapsed < 240) {
                        followScale *= evaluateKeyframes(
                            [
                                { time: 0, value: 1.0 },
                                { time: 40, value: 1.08, easing: "outQuint" },
                                { time: 240, value: 1.0, easing: "outQuint" },
                            ],
                            elapsed
                        );
                    }

                    break;
                }
            }
        }

        this.sprite.setPosition(input.position).setScale((input.radius / 64) * followScale);
        this.sprite.alpha = opacity;
        this.sprite.colour = this.tint ? input.colour : undefined;
        this.sprite.draw(ctx, time - input.startTime);
    }
}
