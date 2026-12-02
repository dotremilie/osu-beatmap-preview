import type { SkinColour, SkinContext, SkinPoint } from "../skinning/SkinComponent";

/**
 * Base drawable owning Canvas 2D transform, opacity, tint colour, and blending state.
 *
 * Graphics primitives (such as {@link Sprite} and {@link SpriteText}) override {@link drawInternal},
 * while gameplay hitobjects inherit from this class and override {@link draw} directly.
 */
export default abstract class Drawable {
    /** Horizontal position in canvas/playfield coordinates. */
    public x = 0;

    /** Vertical position in canvas/playfield coordinates. */
    public y = 0;

    /** Horizontal scale factor. Negative values mirror around the Y axis. */
    public scaleX = 1;

    /** Vertical scale factor. Negative values mirror around the X axis. */
    public scaleY = 1;

    /** Clockwise rotation in radians around the drawable's origin. */
    public rotation = 0;

    /** Base opacity multiplier in `[0, 1]`. Values above `1` are clamped during drawing. */
    public alpha = 1;

    /** Optional multiplicative tint colour whose alpha also modulates {@link drawAlpha}. */
    public colour?: SkinColour;

    /** Canvas compositing operation applied while drawing. @default "source-over" */
    public blending: GlobalCompositeOperation = "source-over";

    /**
     * Whether this drawable is visible and has a finite, non-zero transform.
     * Subclasses may override this to skip drawing when content is empty or inactive.
     */
    public get isPresent(): boolean {
        return (
            this.drawAlpha > 0 &&
            Number.isFinite(this.x) &&
            Number.isFinite(this.y) &&
            Number.isFinite(this.scaleX) &&
            Number.isFinite(this.scaleY) &&
            this.scaleX !== 0 &&
            this.scaleY !== 0 &&
            Number.isFinite(this.rotation)
        );
    }

    /**
     * Sets {@link x} and {@link y} from a 2D point.
     *
     * @param position - Target coordinates in canvas/playfield space.
     * @returns `this` for chaining.
     */
    public setPosition(position: SkinPoint): this {
        this.x = position.x;
        this.y = position.y;

        return this;
    }

    /**
     * Sets uniform scale with optional vertical mirroring.
     *
     * @param scale - Uniform scale factor applied to both axes.
     * @param flipY - When `true`, negates {@link scaleY} to mirror vertically. @default false
     * @returns `this` for chaining.
     */
    public setScale(scale: number, flipY = false): this {
        this.scaleX = scale;
        this.scaleY = flipY ? -scale : scale;

        return this;
    }

    /**
     * Renders the drawable if {@link isPresent} is `true`, isolating canvas state with `save()`/`restore()`.
     *
     * @param ctx - Target 2D canvas rendering context.
     * @param time - Beatmap or animation elapsed time in milliseconds. @default 0
     */
    public draw(ctx: SkinContext, time = 0): void {
        if (!this.isPresent) return;

        ctx.save();

        try {
            this.applyState(ctx);
            this.drawInternal(ctx, time);
        } finally {
            ctx.restore();
        }
    }

    /**
     * Effective draw opacity combining clamped {@link alpha} and optional {@link colour} alpha.
     */
    protected get drawAlpha(): number {
        const base = Number.isFinite(this.alpha) ? Math.min(1, this.alpha) : 0;
        const tintAlpha =
            this.colour && Number.isFinite(this.colour.alpha)
                ? Math.max(0, Math.min(1, this.colour.alpha))
                : 1;

        return base * tintAlpha;
    }

    /**
     * Applies blending, translation, rotation, sign-only axis flips, and {@link drawAlpha} to `ctx`.
     * Scale magnitudes are left to subclasses so destination rectangles can be sized directly.
     *
     * @param ctx - Target 2D canvas rendering context (already saved by {@link draw}).
     */
    protected applyState(ctx: SkinContext): void {
        if (this.blending !== "source-over") ctx.globalCompositeOperation = this.blending;
        ctx.translate(this.x, this.y);
        if (this.rotation !== 0) ctx.rotate(this.rotation);

        if (this.scaleX < 0 || this.scaleY < 0) {
            ctx.scale(this.scaleX < 0 ? -1 : 1, this.scaleY < 0 ? -1 : 1);
        }

        ctx.globalAlpha *= this.drawAlpha;
    }

    /**
     * Subclass hook invoked by {@link draw} after {@link applyState} has configured `ctx`.
     *
     * @param _ctx - Configured 2D canvas rendering context.
     * @param _time - Beatmap or animation elapsed time in milliseconds.
     */
    protected drawInternal(_ctx: SkinContext, _time: number): void {}
}
