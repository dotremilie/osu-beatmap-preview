import type { CursorInput, CursorPress, SkinComponent, SkinContext } from "../SkinComponent";
import { clamp01, outElasticHalf, outQuad } from "../../internal/autoplay/CursorEasing";

export function argonCursorScale(press: CursorPress, time: number, clockRate: number): number {
    if (!Number.isFinite(time) || !Number.isFinite(clockRate) || clockRate <= 0) {
        return press.pressed ? 1.2 : 1;
    }

    const duration = 400 * clockRate;
    const pressProgress = clamp01(((press.pressed ? time : press.timeMs) - press.pressTimeMs) / duration);
    const fromScale = 1 + 0.2 * outElasticHalf(pressProgress);
    if (press.pressed) return fromScale;
    const progress = clamp01((time - press.timeMs) / duration);

    return fromScale + (1 - fromScale) * outQuad(progress);
}

export default class ArgonCursor implements SkinComponent<CursorInput> {
    scale(input: CursorInput, time: number): number {
        return input.press ? argonCursorScale(input.press, time, input.clockRate ?? 1) : 1;
    }

    draw(ctx: SkinContext, input: CursorInput, time: number): void {
        this.paint(ctx, input, this.scale(input, time));
    }

    protected paint(ctx: SkinContext, cursor: CursorInput, scale: number): void {
        if (!Number.isFinite(scale) || scale <= 0) return;
        const radius = 14 * scale;
        const borderWidth = 6 * scale;
        const gradient = ctx.createLinearGradient(0, cursor.y - radius, 0, cursor.y + radius);
        gradient.addColorStop(0, "#FC618F");
        gradient.addColorStop(1, "#BB1A41");

        ctx.save();

        try {
            ctx.shadowBlur = 0;
            ctx.fillStyle = "rgba(101,39,57,0.4)";
            ctx.beginPath();
            ctx.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = borderWidth;
            ctx.strokeStyle = gradient;
            ctx.beginPath();
            ctx.arc(cursor.x, cursor.y, radius - borderWidth / 2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 2 * scale;
            ctx.strokeStyle = "rgba(255,255,255,0.8)";
            ctx.beginPath();
            ctx.arc(cursor.x, cursor.y, radius - scale, 0, Math.PI * 2);
            ctx.stroke();

            // Argon only expands the outer ring; its centre remains at the base size.
            ctx.shadowColor = "rgba(171,255,255,0.4)";
            const transform = ctx.getTransform();
            ctx.shadowBlur = 20 * Math.hypot(transform.a, transform.b);
            ctx.fillStyle = "white";
            ctx.beginPath();
            ctx.arc(cursor.x, cursor.y, 2.8, 0, Math.PI * 2);
            ctx.fill();
        } finally {
            ctx.restore();
        }
    }
}
