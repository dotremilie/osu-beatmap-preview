import Sprite from "../../drawables/Sprite";
import type { HitObjectInput, SkinComponent, SkinContext } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";

/** Construction options for {@link SpriteComponent}. */
export interface SpriteComponentOptions {
    /**
     * Multiplicatively tint the sprite with the hitobject's combo colour.
     * @default false
     */
    readonly tint?: boolean;
}

/**
 * Generic sprite-backed {@link SkinComponent} that draws a static sprite or deterministic
 * frame sequence at the supplied hitobject geometry, with optional multiplicative colour tinting.
 */
export default class SpriteComponent implements SkinComponent<HitObjectInput> {
    private readonly sprite: Sprite;
    private readonly tint: boolean;

    /**
     * @param source - Static sprite or animated frame sequence.
     * @param options - Optional tint configuration.
     * @throws {RangeError} If `source` has invalid frame dimensions or sequence parameters.
     */
    constructor(source: SpriteSource, options: SpriteComponentOptions = {}) {
        this.sprite = new Sprite(source);
        this.tint = options.tint ?? false;
    }

    /** Draws the active frame scaled to `input.radius / 64` at `input.position`. */
    draw(ctx: SkinContext, input: HitObjectInput, beatmapTimeMs = 0): void {
        const elapsed = input.static ? 0 : Math.max(0, beatmapTimeMs - (input.startTime - input.timePreempt));
        this.sprite.setPosition(input.position).setScale(input.radius / 64);
        this.sprite.alpha = input.opacity ?? 1;
        this.sprite.colour = this.tint ? input.colour : undefined;
        this.sprite.draw(ctx, elapsed);
    }
}
