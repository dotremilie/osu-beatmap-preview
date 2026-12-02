import Sprite from "../../drawables/Sprite";
import SpriteText from "../../drawables/SpriteText";
import ArgonHitCircle from "../argon/ArgonHitCircle";
import type { CircleInput, SkinContext, SkinColour, SkinPoint } from "../SkinComponent";
import type { SpriteFont, SpriteSource } from "../SpriteAsset";

/** Construction options for {@link SpriteHitCircle}. */
export interface SpriteHitCircleOptions {
    /** Static base sprite or deterministic animation sequence (`hitcircle`). */
    readonly base: SpriteSource;

    /** Optional static or animated overlay sprite (`hitcircleoverlay`); never combo-tinted. */
    readonly overlay?: SpriteSource;

    /**
     * Draw `overlay` above the combo number instead of below it (osu! `HitCircleOverlayAboveNumber`).
     * @default true
     */
    readonly overlayAboveNumber?: boolean;

    /**
     * Multiplicatively tint the `base` sprite with the hitobject's combo colour.
     * @default false
     */
    readonly tint?: boolean;

    /** Optional sprite-based combo digit font. Falls back to Canvas text when omitted or when any digit is missing. */
    readonly font?: SpriteFont;
}

/**
 * Sprite-based hit circle reusing standard circle fade/scale timing with supplied base and overlay
 * artwork, optional multiplicative combo tinting, animated sequences, and sprite combo digits.
 */
export default class SpriteHitCircle extends ArgonHitCircle {
    private readonly base: Sprite;
    private readonly overlay?: Sprite;
    private readonly overlayAboveNumber: boolean;
    private readonly tint: boolean;
    private readonly numberText: SpriteText;

    /**
     * @param options - Base/overlay artwork, layering order, tinting, and optional combo digit font.
     * @throws {RangeError} If any supplied sprite, sequence, or font has invalid dimensions or parameters.
     */
    constructor(options: SpriteHitCircleOptions) {
        super();
        this.base = new Sprite(options.base);
        this.overlay = options.overlay ? new Sprite(options.overlay) : undefined;
        this.overlayAboveNumber = options.overlayAboveNumber ?? true;
        this.tint = options.tint ?? false;
        this.numberText = new SpriteText({ font: options.font, fallbackFontScale: 40 / 64 });
    }

    public override draw(ctx: SkinContext, input: CircleInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        const elapsed = input.static ? 0 : Math.max(0, time - (input.startTime - input.timePreempt));
        this.paintFrame(ctx, input.position, input.radius * this.scale(input, time), input.colour, opacity, input.comboNumber, elapsed);
    }

    protected override paint(
        ctx: SkinContext,
        position: SkinPoint,
        radius: number,
        colour: SkinColour,
        opacity: number,
        number?: string
    ): void {
        this.paintFrame(ctx, position, radius, colour, opacity, number, 0);
    }

    private paintFrame(
        ctx: SkinContext,
        position: SkinPoint,
        radius: number,
        colour: SkinColour,
        opacity: number,
        number: string | undefined,
        elapsedMs: number
    ): void {
        if (!(opacity > 0) || !(radius > 0)) return;
        const scale = radius / 64;

        this.base.setPosition(position).setScale(scale);
        this.base.alpha = opacity;
        this.base.colour = this.tint ? colour : undefined;
        this.base.draw(ctx, elapsedMs);

        if (!this.overlayAboveNumber && this.overlay) {
            this.overlay.setPosition(position).setScale(scale);
            this.overlay.alpha = opacity;
            this.overlay.draw(ctx, elapsedMs);
        }

        if (number !== undefined) {
            this.numberText.text = number;
            this.numberText.setPosition(position);
            this.numberText.radius = radius;
            this.numberText.alpha = opacity;
            this.numberText.draw(ctx, elapsedMs);
        }

        if (this.overlayAboveNumber && this.overlay) {
            this.overlay.setPosition(position).setScale(scale);
            this.overlay.alpha = opacity;
            this.overlay.draw(ctx, elapsedMs);
        }
    }
}
