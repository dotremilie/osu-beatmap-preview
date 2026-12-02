import type { SkinContext, SkinComponent, SpinnerInput } from "../SkinComponent";
import MathUtils from "../../utils/MathUtils";
import { clamp01, fadeOut } from "./Animation";
import { DrawableSpinnerDisc } from "./SpinnerDisc";

export default class ArgonSpinner implements SkinComponent<SpinnerInput> {
    private readonly disc = new DrawableSpinnerDisc();
    private static readonly FADE_OUT_DURATION = 240;
    private static readonly END_SCALE_DURATION = 320;

    draw(ctx: SkinContext, input: SpinnerInput, time: number): void {
        const opacity = this.opacity(input, time);
        const discScale = this.scale(input, time);

        if (!(opacity > 0) || !(discScale > 0)) return;

        const { startTime, endTime, position } = input;
        const elapsed = Math.max(0, Math.min(time, endTime) - startTime);
        const tracking = 1 - Math.pow(0.985, elapsed);
        const completion = 1 - Math.pow(0.5, Math.max(0, time - endTime) / 40);

        ctx.save();

        try {
            ctx.translate(position.x, position.y);
            ctx.globalAlpha *= opacity;

            ctx.save();

            try {
                ctx.scale(discScale, discScale);
                this.disc.draw(ctx, this.progress(input, time), this.rotation(input, time), tracking, completion);
            } finally {
                ctx.restore();
            }

            this.paintCentre(ctx, this.entranceScale(input, Math.min(time, endTime), 0.3, 0.8), tracking);
        } finally {
            ctx.restore();
        }
    }

    opacity(input: SpinnerInput, time: number): number {
        if (time < input.startTime - input.timePreempt / 2) return 0;

        // Argon's entrance is driven by scale. Hidden keeps the body visible
        // during the spinner, then uses its own fade duration after the end.
        const duration = input.hidden ? input.timePreempt * 0.3 : ArgonSpinner.FADE_OUT_DURATION;

        return fadeOut(time, input.endTime, duration);
    }

    scale(input: SpinnerInput, time: number): number {
        const { endTime } = input;
        const entranceScale = this.entranceScale(input, Math.min(time, endTime), 0.2, 1);

        if (time <= endTime) return entranceScale;

        const progress = clamp01((time - endTime) / ArgonSpinner.END_SCALE_DURATION);

        return MathUtils.lerp(progress * (2 - progress), entranceScale, 1.2);
    }

    private progress(input: SpinnerInput, time: number): number {
        const { startTime, endTime } = input;

        if (endTime <= startTime) return time >= endTime ? 1 : 0;

        return clamp01((time - startTime) / (endTime - startTime));
    }

    private rotation(input: SpinnerInput, time: number): number {
        const { startTime, endTime, timePreempt } = input;
        const duration = Math.max(0, endTime - startTime);
        const ambientProgress = clamp01((Math.min(time, endTime) - startTime + timePreempt / 2) / Math.max(1, timePreempt + duration));
        const endProgress = clamp01((time - endTime) / ArgonSpinner.END_SCALE_DURATION);
        // One full turn per required spin, plus Argon's slow ambient rotation.
        const spins = Math.max(0, input.spinsRequired);
        const degrees = ((25 * duration) / 2000) * ambientProgress + 360 * spins * this.progress(input, time) + 180 * endProgress;

        return (degrees * Math.PI) / 180;
    }

    private entranceScale(input: SpinnerInput, time: number, initialScale: number, fullScale: number): number {
        const { startTime, timePreempt } = input;

        if (timePreempt <= 0) return time < startTime ? 0 : fullScale;

        if (time < startTime) {
            const progress = clamp01((time - startTime + timePreempt / 2) / (timePreempt / 4));

            return initialScale * (1 - Math.pow(1 - progress, 5));
        }

        const progress = clamp01((time - startTime) / (timePreempt / 2));

        return MathUtils.lerp(1 - Math.pow(1 - progress, 5), initialScale, fullScale);
    }

    protected paintCentre(ctx: SkinContext, scale: number, tracking: number): void {
        const diameter = MathUtils.lerp(tracking, 80, 40);

        ctx.save();

        try {
            ctx.scale(scale, scale);
            ctx.strokeStyle = "white";

            for (const [size, thickness] of [
                [diameter * 0.8, 10],
                [diameter, 3],
            ]) {
                ctx.beginPath();
                ctx.arc(0, 0, Math.max(0, (size - thickness) / 2), 0, Math.PI * 2);
                ctx.lineWidth = thickness;
                ctx.stroke();
            }
        } finally {
            ctx.restore();
        }
    }
}
