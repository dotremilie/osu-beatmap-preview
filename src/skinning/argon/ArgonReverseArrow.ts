import { outQuad } from "../../internal/autoplay/CursorEasing";
import type { SkinContext, SkinColour, SkinComponent, ReverseArrowInput } from "../SkinComponent";
import { clamp01 } from "./Animation";

export default class ArgonReverseArrow implements SkinComponent<ReverseArrowInput> {
    private static readonly LOOP_DURATION = 300;
    private static readonly MOVE_OUT_DURATION = 35;
    private static readonly MOVE_IN_DURATION = 250;
    private static readonly FADE_IN_DURATION = 150;

    opacity(input: ReverseArrowInput, time: number): number {
        const fadeInStart = input.startTime - input.timePreempt;
        const fadeInDuration =
            input.repeatIndex > 0 ? Math.min(input.spanDuration, ArgonReverseArrow.FADE_IN_DURATION) : ArgonReverseArrow.FADE_IN_DURATION;
        const fadeInOpacity = clamp01((time - fadeInStart) / Math.max(1, fadeInDuration));

        if (time <= input.startTime) return fadeInOpacity;
        if (input.hidden) return 0;

        const fadeOutProgress = clamp01((time - input.startTime) / Math.max(1, Math.min(300, input.spanDuration)));

        // Easing.Out in osu!framework is an out-quadratic easing.
        return fadeInOpacity * (1 - outQuad(fadeOutProgress));
    }

    scale(input: ReverseArrowInput, time: number): number {
        if (time <= input.startTime) return 1;

        const progress = clamp01((time - input.startTime) / Math.max(1, Math.min(300, input.spanDuration)));

        return 1 + outQuad(progress) * 0.5;
    }

    private pulseAt(input: ReverseArrowInput, time: number): { mainScale: number; sideOffset: number } {
        const animationStartTime = input.startTime - input.timePreempt;
        const loopTime =
            (((time - animationStartTime) % ArgonReverseArrow.LOOP_DURATION) + ArgonReverseArrow.LOOP_DURATION) %
            ArgonReverseArrow.LOOP_DURATION;

        let progress: number;

        if (loopTime < ArgonReverseArrow.MOVE_OUT_DURATION) {
            progress = outQuad(loopTime / ArgonReverseArrow.MOVE_OUT_DURATION);

            return {
                mainScale: 1 + progress * 0.3,
                sideOffset: progress,
            };
        }

        progress = outQuad(clamp01((loopTime - ArgonReverseArrow.MOVE_OUT_DURATION) / ArgonReverseArrow.MOVE_IN_DURATION));

        return {
            mainScale: 1.3 - progress * 0.3,
            sideOffset: 1 - progress,
        };
    }

    draw(ctx: SkinContext, input: ReverseArrowInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        const pulse = this.pulseAt(input, time);
        ctx.save();

        try {
            ctx.translate(input.position.x, input.position.y);
            ctx.rotate(input.rotation);
            const scale = this.scale(input, time);
            ctx.scale(scale, scale);
            ctx.globalAlpha *= opacity;
            this.paintEdge(ctx, input.radius, pulse.sideOffset);
            this.paintMain(ctx, input.radius, pulse.mainScale, input.colour);
        } finally {
            ctx.restore();
        }
    }

    protected paintEdge(ctx: SkinContext, radius: number, offsetProgress: number): void {
        const borderThickness = (radius * 4) / 58;
        const gradientThickness = borderThickness * 2.5;
        const edgeRadius = (radius * 2 - borderThickness * 4) / 2;
        const sideOffset = ((-radius * 12) / 64) * offsetProgress;

        ctx.save();

        try {
            ctx.translate(sideOffset, 0);

            // The source texture only contains the left side of the circular edge.
            ctx.beginPath();
            ctx.rect(-edgeRadius, -edgeRadius, edgeRadius, edgeRadius * 2);
            ctx.clip();

            ctx.beginPath();
            ctx.arc(0, 0, edgeRadius, 0, Math.PI * 2);
            const fill = ctx.createLinearGradient(-edgeRadius, 0, 0, 0);
            fill.addColorStop(0, "rgba(255,255,255,0.5)");
            fill.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = fill;
            ctx.fill();

            ctx.beginPath();
            ctx.arc(0, 0, edgeRadius - gradientThickness / 2, 0, Math.PI * 2);
            ctx.lineWidth = gradientThickness;
            ctx.strokeStyle = "rgba(255,255,255,1)";
            ctx.stroke();
        } finally {
            ctx.restore();
        }
    }

    protected paintMain(ctx: SkinContext, radius: number, scale: number, color: SkinColour): void {
        const unit = radius / 64;
        const width = 40 * unit * scale;
        const height = 20 * unit * scale;
        const lineHalfWidth = (width - height) / 2;

        ctx.save();

        try {
            // A round-capped line is the canvas equivalent of Argon's 40x20 Circle.
            ctx.beginPath();
            ctx.moveTo(-lineHalfWidth, 0);
            ctx.lineTo(lineHalfWidth, 0);
            ctx.lineCap = "round";
            ctx.lineWidth = height;
            ctx.strokeStyle = "rgba(255,255,255,1)";
            ctx.stroke();

            const iconScale = unit * scale;
            ctx.lineWidth = 2.5 * iconScale;
            ctx.lineCap = "butt";
            ctx.lineJoin = "miter";
            ctx.strokeStyle = `rgb(${color.red / 4},${color.green / 4},${color.blue / 4})`;

            for (const centreX of [-3, 3]) {
                ctx.beginPath();
                ctx.moveTo((centreX - 2.5) * iconScale, -5 * iconScale);
                ctx.lineTo((centreX + 2.5) * iconScale, 0);
                ctx.lineTo((centreX - 2.5) * iconScale, 5 * iconScale);
                ctx.stroke();
            }
        } finally {
            ctx.restore();
        }
    }
}
