import { clamp01, outQuint } from "../skinning/argon/Animation";
import { outQuad } from "./autoplay/CursorEasing";

export type KeyframeEasing = "linear" | "outQuad" | "inQuad" | "outCubic" | "outQuint";

export interface Keyframe {
    readonly time: number;
    readonly value: number;
    readonly easing?: KeyframeEasing;
}

function applyEasing(progress: number, easing: KeyframeEasing = "linear"): number {
    const t = clamp01(progress);

    switch (easing) {
        case "outQuad":
            return outQuad(t);
        case "inQuad":
            return t * t;
        case "outCubic":
            return 1 - Math.pow(1 - t, 3);
        case "outQuint":
            return outQuint(t);
        default:
            return t;
    }
}

/** Deterministic keyframe track evaluator (seek-safe, zero mutable state). */
export function evaluateKeyframes(keyframes: readonly Keyframe[], time: number): number {
    if (keyframes.length === 0 || !Number.isFinite(time)) return 0;
    if (time <= keyframes[0].time) return keyframes[0].value;
    const last = keyframes[keyframes.length - 1];
    if (time >= last.time) return last.value;

    for (let index = 1; index < keyframes.length; index++) {
        const previous = keyframes[index - 1];
        const next = keyframes[index];

        if (time <= next.time) {
            const span = next.time - previous.time;
            if (span <= 0) return next.value;
            const eased = applyEasing((time - previous.time) / span, next.easing);

            return previous.value + (next.value - previous.value) * eased;
        }
    }

    return last.value;
}
