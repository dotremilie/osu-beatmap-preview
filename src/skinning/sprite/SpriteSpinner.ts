import Sprite from "../../drawables/Sprite";
import type { SkinComponent, SkinContext, SpinnerInput } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { clamp01 } from "../argon/Animation";
import { evaluateKeyframes } from "../../internal/KeyframeTrack";

/** osu! classic/legacy textures are authored for 1024x768; playfield space is 640x480 (480 / 768 = 0.625). */
const DEFAULT_SPINNER_SCALE = 1 / 1.6;
const MAX_SPINNER_LOGICAL_SIZE = 1024;

/** Construction options for {@link SpriteSpinner}. */
export interface SpriteSpinnerOptions {
    /** New-style top rotating layer (`spinner-top`). */
    readonly top?: SpriteSource;

    /** New-style bottom counter/half-speed rotating layer (`spinner-bottom`). */
    readonly bottom?: SpriteSource;

    /** New-style static centre layer (`spinner-middle`). */
    readonly middle?: SpriteSource;

    /** New-style progress-faded centre overlay (`spinner-middle2`). */
    readonly middle2?: SpriteSource;

    /** New-style additive glow layer (`spinner-glow`). */
    readonly glow?: SpriteSource;

    /** Old-style static background (`spinner-background`). Used when no new-style layers are supplied. */
    readonly background?: SpriteSource;

    /** Old-style rotating disc (`spinner-circle`). Used when no new-style layers are supplied. */
    readonly circle?: SpriteSource;

    /** Old-style bottom-to-top clipped fill meter (`spinner-metre`). Used when no new-style layers are supplied. */
    readonly metre?: SpriteSource;

    /** Optional shrinking approach ring (`spinner-approachcircle`), hidden under Hidden mod. */
    readonly approachCircle?: SpriteSource;

    /**
     * Logical-to-playfield scale factor.
     * @default 1 / 1.6
     */
    readonly scale?: number;
}

/**
 * Sprite-based spinner supporting both osu! new-style (`top`/`bottom`/`middle`/`middle2`/`glow`)
 * and old-style (`background`/`circle`/`metre`) skin layouts, plus optional approach circle.
 */
export default class SpriteSpinner implements SkinComponent<SpinnerInput> {
    private static readonly FADE_OUT_MS = 240;
    private readonly top?: Sprite;
    private readonly bottom?: Sprite;
    private readonly middle?: Sprite;
    private readonly middle2?: Sprite;
    private readonly glow?: Sprite;
    private readonly background?: Sprite;
    private readonly circle?: Sprite;
    private readonly metre?: Sprite;
    private readonly approachCircle?: Sprite;
    private readonly baseScale: number;

    /**
     * @param options - Spinner layer textures and optional playfield scale factor.
     * @throws {RangeError} If `options.scale` is not positive/finite, or any supplied sprite/sequence is invalid.
     */
    constructor(options: SpriteSpinnerOptions) {
        const scale = options.scale ?? DEFAULT_SPINNER_SCALE;

        if (!Number.isFinite(scale) || scale <= 0) {
            throw new RangeError("Sprite spinner scale must be a positive finite number");
        }

        this.baseScale = scale;
        const spriteOptions = { maximumSize: MAX_SPINNER_LOGICAL_SIZE };
        this.top = options.top ? new Sprite(options.top, spriteOptions) : undefined;
        this.bottom = options.bottom ? new Sprite(options.bottom, spriteOptions) : undefined;
        this.middle = options.middle ? new Sprite(options.middle, spriteOptions) : undefined;
        this.middle2 = options.middle2 ? new Sprite(options.middle2, spriteOptions) : undefined;
        this.glow = options.glow ? new Sprite(options.glow, { ...spriteOptions, blending: "lighter" }) : undefined;
        this.background = options.background ? new Sprite(options.background, spriteOptions) : undefined;
        this.circle = options.circle ? new Sprite(options.circle, spriteOptions) : undefined;
        this.metre = options.metre ? new Sprite(options.metre, spriteOptions) : undefined;
        this.approachCircle = options.approachCircle ? new Sprite(options.approachCircle, spriteOptions) : undefined;
    }

    public draw(ctx: SkinContext, input: SpinnerInput, time: number): void {
        const fadeInStart = input.startTime - input.timePreempt / 2;
        if (!Number.isFinite(time) || time < fadeInStart) return;

        const fadeOutDuration = input.hidden ? input.timePreempt * 0.3 : SpriteSpinner.FADE_OUT_MS;
        const opacity = evaluateKeyframes(
            [
                { time: fadeInStart, value: 0 },
                { time: input.startTime, value: 1, easing: "outQuad" },
                { time: input.endTime, value: 1 },
                { time: input.endTime + fadeOutDuration, value: 0, easing: "outQuad" },
            ],
            time
        );
        if (!(opacity > 0.001)) return;

        const duration = Math.max(1, input.endTime - input.startTime);
        const progress = clamp01((time - input.startTime) / duration);
        const spins = Math.max(1, input.spinsRequired);
        const rotation = progress * spins * Math.PI * 2;
        const elapsed = Math.max(0, time - fadeInStart);
        const position = input.position;
        const scale = this.baseScale;
        const hasNewStyle = Boolean(this.top || this.bottom || this.middle || this.middle2);

        ctx.save();

        try {
            ctx.globalAlpha *= opacity;

            if (hasNewStyle) {
                if (this.glow && progress > 0) {
                    this.glow.setPosition(position).setScale(scale * (0.85 + 0.15 * progress));
                    this.glow.alpha = progress * 0.65;
                    this.glow.draw(ctx, elapsed);
                }

                if (this.bottom) {
                    this.bottom.setPosition(position).setScale(scale);
                    this.bottom.rotation = rotation * 0.5;
                    this.bottom.alpha = 1;
                    this.bottom.draw(ctx, elapsed);
                }

                if (this.top) {
                    this.top.setPosition(position).setScale(scale);
                    this.top.rotation = rotation;
                    this.top.alpha = 1;
                    this.top.draw(ctx, elapsed);
                }

                if (this.middle) {
                    this.middle.setPosition(position).setScale(scale);
                    this.middle.alpha = 1;
                    this.middle.draw(ctx, elapsed);
                }

                if (this.middle2 && progress > 0) {
                    this.middle2.setPosition(position).setScale(scale);
                    this.middle2.alpha = progress;
                    this.middle2.draw(ctx, elapsed);
                }
            } else {
                if (this.background) {
                    this.background.setPosition(position).setScale(scale);
                    this.background.alpha = 0.85;
                    this.background.draw(ctx, elapsed);
                }

                if (this.metre && progress > 0) {
                    const frame = this.metre.getFrameAt(elapsed);
                    const mw = Math.min(frame.width, MAX_SPINNER_LOGICAL_SIZE) * scale;
                    const mh = Math.min(frame.height, MAX_SPINNER_LOGICAL_SIZE) * scale;
                    const clipHeight = mh * progress;
                    ctx.save();

                    try {
                        ctx.beginPath();
                        ctx.rect(position.x - mw / 2, position.y + mh / 2 - clipHeight, mw, clipHeight);
                        ctx.clip();
                        this.metre.setPosition(position).setScale(scale);
                        this.metre.alpha = 1;
                        this.metre.draw(ctx, elapsed);
                    } finally {
                        ctx.restore();
                    }
                }

                if (this.circle) {
                    this.circle.setPosition(position).setScale(scale);
                    this.circle.rotation = rotation;
                    this.circle.alpha = 1;
                    this.circle.draw(ctx, elapsed);
                }
            }

            if (this.approachCircle && !input.hidden && time <= input.endTime) {
                const approachScale = scale * (1 - progress);

                if (approachScale > 0.01) {
                    this.approachCircle.setPosition(position).setScale(approachScale);
                    this.approachCircle.alpha = 0.9;
                    this.approachCircle.draw(ctx, elapsed);
                }
            }
        } finally {
            ctx.restore();
        }
    }
}
