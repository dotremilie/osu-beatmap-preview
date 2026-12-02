import type { StandardHitObject } from "osu-standard-stable";
import DrawableHitObject from "../DrawableHitObject";

/** Internal hitobject/visibility metadata; presentation belongs to the selected skin. */
export abstract class DrawableStandardHitObject<T extends StandardHitObject> extends DrawableHitObject<T> {
    HIT_DURATION = 150;
    constructor(
        hitObject: T,
        public readonly hidden = false
    ) {
        super(hitObject);
    }
}
