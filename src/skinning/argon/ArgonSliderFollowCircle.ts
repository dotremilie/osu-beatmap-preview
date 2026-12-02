import type { SkinContext, SkinColour, SkinComponent, SliderBallInput } from "../SkinComponent";
import SliderBallAnimation from "./SliderBallAnimation";

export default class ArgonSliderFollowCircle implements SkinComponent<SliderBallInput> {
    private readonly animation = new SliderBallAnimation();
    opacity(input: SliderBallInput, time: number): number {
        return this.animation.followOpacity(input, time);
    }

    scale(input: SliderBallInput, time: number): number {
        return this.animation.scale(input, time);
    }

    draw(ctx: SkinContext, input: SliderBallInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        this.paint(ctx, opacity, input.radius, this.scale(input, time), input.colour, input.position.x, input.position.y);
    }

    protected paint(ctx: SkinContext, opacity: number, radius: number, followScale: number, color: SkinColour, x: number, y: number): void {
        if (!(opacity > 0) || !(radius > 0) || !(followScale > 0)) return;

        const followRadius = radius * followScale;
        const borderThickness = 4 * (radius / 64) * followScale;
        const gradient = ctx.createLinearGradient(0, y - followRadius, 0, y + followRadius);

        gradient.addColorStop(0, `rgb(${color.red},${color.green},${color.blue})`);
        gradient.addColorStop(1, `rgb(${color.red / 1.5},${color.green / 1.5},${color.blue / 1.5})`);

        ctx.save();

        try {
            ctx.globalCompositeOperation = "lighter";
            const baseAlpha = ctx.globalAlpha * opacity;

            ctx.beginPath();
            ctx.arc(x, y, Math.max(0, followRadius - borderThickness / 2), 0, Math.PI * 2);
            ctx.fillStyle = gradient;
            ctx.globalAlpha = baseAlpha * 0.3;
            ctx.fill();

            ctx.globalAlpha = baseAlpha;
            ctx.lineWidth = borderThickness;
            ctx.strokeStyle = gradient;
            ctx.stroke();
        } finally {
            ctx.restore();
        }
    }
}
