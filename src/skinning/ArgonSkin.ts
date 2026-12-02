import Skin, { type ArgonSkinOptions, type SkinComponents } from "./Skin";
import ArgonHitCircle from "./argon/ArgonHitCircle";
import ArgonApproachCircle from "./argon/ArgonApproachCircle";
import ArgonSliderBody from "./argon/ArgonSliderBody";
import ArgonSliderBall from "./argon/ArgonSliderBall";
import ArgonSliderFollowCircle from "./argon/ArgonSliderFollowCircle";
import ArgonSliderTick from "./argon/ArgonSliderTick";
import ArgonReverseArrow from "./argon/ArgonReverseArrow";
import ArgonSpinner from "./argon/ArgonSpinner";
import ArgonFollowPoint from "./argon/ArgonFollowPoint";
import ArgonCursor from "./argon/ArgonCursor";
import ArgonCursorTrail from "./argon/ArgonCursorTrail";

function resolveSlot<T>(override: T | undefined, fallback: () => T): T {
    return override !== undefined ? override : fallback();
}

/**
 * Default procedural osu!lazer Argon skin.
 * Any slot in {@link ArgonSkinOptions.components} may be replaced with a custom or `Sprite*` component,
 * or set to `null` to omit it; unconfigured slots lazily fall back to built-in Argon components.
 */
export default class ArgonSkin extends Skin {
    /**
     * @param options - Optional combo colours and per-slot component overrides.
     */
    constructor(options: ArgonSkinOptions = {}) {
        const overrides = options.components;
        const components: SkinComponents = {
            hitCircle: resolveSlot(overrides?.hitCircle, () => new ArgonHitCircle()),
            sliderHead: resolveSlot(overrides?.sliderHead, () => new ArgonHitCircle()),
            sliderTail: overrides?.sliderTail ?? null,
            approachCircle: resolveSlot(overrides?.approachCircle, () => new ArgonApproachCircle()),
            sliderBody: resolveSlot(overrides?.sliderBody, () => new ArgonSliderBody()),
            sliderBall: resolveSlot(overrides?.sliderBall, () => new ArgonSliderBall()),
            sliderFollowCircle: resolveSlot(overrides?.sliderFollowCircle, () => new ArgonSliderFollowCircle()),
            sliderTick: resolveSlot(overrides?.sliderTick, () => new ArgonSliderTick()),
            reverseArrow: resolveSlot(overrides?.reverseArrow, () => new ArgonReverseArrow()),
            spinner: resolveSlot(overrides?.spinner, () => new ArgonSpinner()),
            followPoint: resolveSlot(overrides?.followPoint, () => new ArgonFollowPoint()),
            cursor: resolveSlot(overrides?.cursor, () => new ArgonCursor()),
            cursorTrail: resolveSlot(overrides?.cursorTrail, () => new ArgonCursorTrail()),
        };
        super(components, options);
    }
}
