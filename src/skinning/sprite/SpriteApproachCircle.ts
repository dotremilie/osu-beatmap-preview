import Sprite from "../../drawables/Sprite";
import ArgonApproachCircle from "../argon/ArgonApproachCircle";
import type { CircleInput, SkinContext, SkinColour, SkinPoint } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";

/** Construction options for {@link SpriteApproachCircle}. */
export interface SpriteApproachCircleOptions {
    /**
     * Multiplicatively tint the approach circle with the hitobject's combo colour.
     * @default false
     */
    readonly tint?: boolean;
}

/**
 * Sprite-based approach circle reusing standard preempt fade/shrink timing,
 * with optional multiplicative combo tinting and animated sequences.
 */
export default class SpriteApproachCircle extends ArgonApproachCircle {
    private readonly sprite: Sprite;
    private readonly tint: boolean;

    /**
     * @param source - Static sprite or animated frame sequence (`approachcircle`).
     * @param options - Optional tint configuration.
     * @throws {RangeError} If `source` has invalid frame dimensions or sequence parameters.
     */
    constructor(source: SpriteSource, options: SpriteApproachCircleOptions = {}) {
        super();
        this.sprite = new Sprite(source);
        this.tint = options.tint ?? false;
    }

    public override draw(ctx: SkinContext, input: CircleInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        const elapsed = input.static ? 0 : Math.max(0, time - (input.startTime - input.timePreempt));
        this.paintFrame(ctx, input.position, input.radius, input.colour, opacity, input.radius * (1 + 4 * this.scale(input, time)), elapsed);
    }

    protected override paint(
        ctx: SkinContext,
        position: SkinPoint,
        radius: number,
        colour: SkinColour,
        opacity: number,
        projectedRadius: number
    ): void {
        this.paintFrame(ctx, position, radius, colour, opacity, projectedRadius, 0);
    }

    private paintFrame(
        ctx: SkinContext,
        position: SkinPoint,
        _radius: number,
        colour: SkinColour,
        opacity: number,
        projectedRadius: number,
        elapsedMs: number
    ): void {
        this.sprite.setPosition(position).setScale(projectedRadius / 64);
        this.sprite.alpha = opacity;
        this.sprite.colour = this.tint ? colour : undefined;
        this.sprite.draw(ctx, elapsedMs);
    }
}
