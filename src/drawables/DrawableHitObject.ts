import { HitObject } from "osu-classes";
import Drawable from "./Drawable";

/**
 * Abstract class representing a drawable hit object.
 *
 * @template T - The type of the hit object, extending {@link HitObject}.
 */
export default abstract class DrawableHitObject<THitObject extends HitObject> extends Drawable {
    hitObject: THitObject;

    /**
     * Creates a new drawable hit object.
     *
     * @param hitObject - The hit object to draw.
     */
    constructor(hitObject: THitObject) {
        super();
        this.hitObject = hitObject;
    }

    /**
     * Draws the hit object on the canvas.
     *
     * @param ctx - The canvas rendering context.
     * @param time - The current time in milliseconds.
     */
    abstract override draw(ctx: CanvasRenderingContext2D, time: number): void;
}
