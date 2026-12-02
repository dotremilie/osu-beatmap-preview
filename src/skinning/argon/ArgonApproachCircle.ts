import type { SkinContext, SkinColour, SkinComponent, SkinPoint, CircleInput } from "../SkinComponent";
import { circleOpacity, clamp01 } from "./Animation";

export default class ArgonApproachCircle implements SkinComponent<CircleInput> {
    opacity(input: CircleInput, time: number): number {
        if (input.static) return input.opacity ?? 1;
        if (input.hidden || time > input.startTime) return 0;

        return circleOpacity(input, time);
    }

    scale(input: CircleInput, time: number): number {
        return input.static || input.timePreempt <= 0 ? 0 : clamp01((input.startTime - time) / input.timePreempt);
    }

    draw(ctx: SkinContext, input: CircleInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        this.paint(ctx, input.position, input.radius, input.colour, opacity, input.radius * (1 + 4 * this.scale(input, time)));
    }

    protected paint(
        ctx: SkinContext,
        position: SkinPoint,
        radius: number,
        color: SkinColour,
        opacity: number,
        projectedRadius: number
    ): void {
        if (!(opacity > 0) || !(radius > 0) || !(projectedRadius > 0)) return;
        ctx.save();

        try {
            ctx.lineWidth = radius * 0.09;
            ctx.strokeStyle = `rgba(${color.red},${color.green},${color.blue},${opacity})`;
            ctx.beginPath();
            ctx.arc(position.x, position.y, projectedRadius, 0, Math.PI * 2);
            ctx.stroke();
        } finally {
            ctx.restore();
        }
    }
}
