import type { HitObjectInput } from "../SkinComponent";

import { clamp01 } from "../../internal/autoplay/CursorEasing";

export { clamp01 };
export const outQuint = (value: number): number => 1 - Math.pow(1 - value, 5);

export function fadeIn(input: HitObjectInput, time: number): number {
    if (input.timeFadeIn <= 0) return time >= input.startTime - input.timePreempt ? 1 : 0;

    return clamp01((time - input.startTime + input.timePreempt) / input.timeFadeIn);
}

export function fadeOut(time: number, start: number, duration = 150): number {
    return 1 - clamp01((time - start) / Math.max(1, duration));
}

export function hiddenOpacity(
    input: HitObjectInput,
    time: number,
    start = input.startTime - input.timePreempt + input.timeFadeIn,
    duration = input.timePreempt * 0.3
): number {
    return Math.min(fadeIn(input, time), 1 - clamp01((time - start) / Math.max(1, duration)));
}

export function circleOpacity(input: HitObjectInput, time: number): number {
    if (input.static) return input.opacity ?? 1;
    const hitTime = input.hitTime ?? input.startTime;
    // A supplied tail uses the parent slider's lifetime, including Hidden fade.
    if (input.hidden && hitTime > input.startTime) return sliderOpacity(input, time);
    if (input.hidden) return hiddenOpacity(input, time);

    return time > hitTime ? fadeOut(time, hitTime) : fadeIn(input, time);
}

export function circleScale(input: HitObjectInput, time: number): number {
    const hitTime = input.hitTime ?? input.startTime;
    if (input.static || time <= hitTime) return 1;
    const progress = clamp01((time - hitTime) / 150);

    return 1 + 0.33 * progress;
}

export function sliderOpacity(input: HitObjectInput, time: number): number {
    if (input.static) return input.opacity ?? 1;
    const start = input.startTime - input.timePreempt + input.timeFadeIn;
    if (input.hidden) return hiddenOpacity(input, time, start, input.endTime - start);

    return time > input.endTime ? fadeOut(time, input.endTime) : fadeIn(input, time);
}
