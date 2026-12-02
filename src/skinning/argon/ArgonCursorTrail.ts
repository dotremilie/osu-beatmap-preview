import type { SkinContext, SkinComponent, CursorTrailInput, TrailSampleInput } from "../SkinComponent";
import { clamp01 } from "./Animation";
import { argonCursorScale } from "./ArgonCursor";

const TRAIL_RADIUS = 1;
const TRAIL_SPACING = 0.32;
const TRAIL_ALPHA = 0.8;

function sampleScale(sample: TrailSampleInput): number {
    return sample.press && sample.timeMs !== undefined ? argonCursorScale(sample.press, sample.timeMs, sample.clockRate ?? 1) : 1;
}

export default class ArgonCursorTrail implements SkinComponent<CursorTrailInput> {
    draw(ctx: SkinContext, input: CursorTrailInput, _time: number): void {
        this.trail(ctx, input.samples);
    }

    private trail(ctx: SkinContext, samples: readonly TrailSampleInput[]): void {
        if (samples.length < 2) return;
        ctx.save();

        try {
            ctx.globalCompositeOperation = "lighter";
            ctx.shadowBlur = 0;
            let distanceToNextStamp = TRAIL_SPACING;
            let previousScale = sampleScale(samples[0]);

            for (let index = 1; index < samples.length; index++) {
                const previous = samples[index - 1];
                const current = samples[index];
                const currentScale = sampleScale(current);
                const distance = Math.hypot(current.x - previous.x, current.y - previous.y);

                if (!Number.isFinite(distance) || distance <= 0) {
                    previousScale = currentScale;
                    continue;
                }

                // Interpolate spatial stamps between the bounded 120 Hz samples.
                // Interpolate remaining lifetime before applying Argon's fade curve.
                const previousLifetime = previous.opacity;
                const currentLifetime = current.opacity;

                for (; distanceToNextStamp <= distance; distanceToNextStamp += TRAIL_SPACING) {
                    const progress = distanceToNextStamp / distance;
                    const lifetime = clamp01(previousLifetime + (currentLifetime - previousLifetime) * progress);
                    this.trailStamp(
                        ctx,
                        previous.x + (current.x - previous.x) * progress,
                        previous.y + (current.y - previous.y) * progress,
                        previousScale + (currentScale - previousScale) * progress,
                        Math.pow(lifetime, 4)
                    );
                }

                distanceToNextStamp -= distance;
                previousScale = currentScale;
            }
        } finally {
            ctx.restore();
        }
    }

    private trailStamp(ctx: SkinContext, x: number, y: number, scale: number, opacity: number): void {
        if (!(opacity > 0) || !Number.isFinite(scale) || scale <= 0) return;
        const radius = TRAIL_RADIUS * scale;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        // Approximate the upstream texture's soft white alpha profile procedurally.
        const alpha = opacity * TRAIL_ALPHA;
        gradient.addColorStop(0, `rgba(255,255,255,${alpha * 0.65})`);
        gradient.addColorStop(0.25, `rgba(255,255,255,${alpha * 0.58})`);
        gradient.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.35})`);
        gradient.addColorStop(0.75, `rgba(255,255,255,${alpha * 0.1})`);
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
    }
}
