import type { SkinContext, SkinColour, SkinComponent, SliderBallInput } from "../SkinComponent";
import SliderBallAnimation from "./SliderBallAnimation";

export default class ArgonSliderBall implements SkinComponent<SliderBallInput> {
    private readonly animation = new SliderBallAnimation();
    opacity(input: SliderBallInput, time: number): number {
        return this.animation.opacity(input, time);
    }

    draw(ctx: SkinContext, input: SliderBallInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        this.paint(
            ctx,
            opacity,
            input.radius,
            input.colour,
            input.position.x,
            input.position.y,
            this.animation.iconScale(input, time),
            input.rotation
        );
    }

    protected paint(
        ctx: SkinContext,
        opacity: number,
        radius: number,
        color: SkinColour,
        x: number,
        y: number,
        iconScale: number,
        rotation: number
    ): void {
        if (!(opacity > 0) || !(radius > 0)) return;

        const objectScale = radius / 64;
        const baseBorderThickness = 128 * (2 / 58);
        const borderThickness = baseBorderThickness * 2.5 * objectScale;
        const ballRadius = ((128 - baseBorderThickness * 4) / 2) * objectScale;
        const gradient = ctx.createLinearGradient(0, y - ballRadius, 0, y + ballRadius);

        gradient.addColorStop(0, `rgb(${color.red},${color.green},${color.blue})`);
        gradient.addColorStop(1, `rgb(${color.red / 1.5},${color.green / 1.5},${color.blue / 1.5})`);

        ctx.save();

        try {
            ctx.globalAlpha *= opacity;

            ctx.beginPath();
            ctx.arc(x, y, ballRadius, 0, Math.PI * 2);
            ctx.fillStyle = gradient;
            ctx.fill();

            ctx.beginPath();
            ctx.arc(x, y, Math.max(0, ballRadius - borderThickness / 2), 0, Math.PI * 2);
            ctx.lineWidth = borderThickness;
            ctx.strokeStyle = "rgb(255,255,255)";
            ctx.stroke();

            this.sliderBallIcon(ctx, x, y, objectScale, iconScale, rotation);
        } finally {
            ctx.restore();
        }
    }

    private sliderBallIcon(ctx: SkinContext, x: number, y: number, objectScale: number, iconScale: number, rotation: number): void {
        if (iconScale <= 0) return;

        const width = 48 * 0.6 * objectScale * iconScale;
        const height = 48 * 0.8 * objectScale * iconScale;

        ctx.save();

        try {
            ctx.translate(x, y);
            ctx.rotate(rotation);
            ctx.beginPath();
            ctx.moveTo(-width * 0.18, -height * 0.32);
            ctx.lineTo(width * 0.18, 0);
            ctx.lineTo(-width * 0.18, height * 0.32);
            ctx.lineWidth = 8 * objectScale * iconScale;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = "rgb(255,255,255)";
            ctx.stroke();
        } finally {
            ctx.restore();
        }
    }
}
