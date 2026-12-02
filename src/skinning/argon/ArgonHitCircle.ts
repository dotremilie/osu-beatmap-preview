import SpriteText from "../../drawables/SpriteText";
import type { SkinContext, SkinColour, SkinComponent, SkinPoint, CircleInput } from "../SkinComponent";
import { circleOpacity, circleScale } from "./Animation";

export default class ArgonHitCircle implements SkinComponent<CircleInput> {
    private readonly comboText = new SpriteText();

    opacity(input: CircleInput, time: number): number {
        return circleOpacity(input, time);
    }

    scale(input: CircleInput, time: number): number {
        return circleScale(input, time);
    }

    draw(ctx: SkinContext, input: CircleInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        this.paint(ctx, input.position, input.radius * this.scale(input, time), input.colour, opacity, input.comboNumber);
    }

    protected paint(
        ctx: SkinContext,
        position: SkinPoint,
        radius: number,
        color: SkinColour,
        opacity: number,
        comboNumber?: string
    ): void {
        if (!(opacity > 0) || !(radius > 0)) return;
        const { x, y } = position;

        const borderThickness = radius * 2 * (2 / 58);
        const gradientThickness = borderThickness * 2.5;
        const outerGradientSize = radius * 2 - borderThickness * 4;
        const innerGradientSize = outerGradientSize - gradientThickness * 2;
        const innerFillSize = innerGradientSize - gradientThickness * 2;

        ctx.save();

        try {
            ctx.lineWidth = borderThickness;
            ctx.strokeStyle = `rgba(255,255,255,${opacity})`;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = `rgba(${color.red},${color.green},${color.blue},${opacity})`;
            ctx.beginPath();
            ctx.arc(x, y, outerGradientSize / 2, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = `rgba(${color.red / 1.5},${color.green / 1.5},${color.blue / 1.5},${opacity})`;
            ctx.beginPath();
            ctx.arc(x, y, innerGradientSize / 2, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = `rgba(${color.red / 4},${color.green / 4},${color.blue / 4},${opacity})`;
            ctx.beginPath();
            ctx.arc(x, y, innerFillSize / 2, 0, Math.PI * 2);
            ctx.fill();

            if (comboNumber !== undefined) {
                this.comboText.text = comboNumber;
                this.comboText.setPosition(position);
                this.comboText.radius = radius;
                this.comboText.alpha = opacity;
                this.comboText.draw(ctx);
            }
        } finally {
            ctx.restore();
        }
    }
}
