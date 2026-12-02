import { outElasticHalf, outQuad } from "../../internal/autoplay/CursorEasing";
import type { SkinContext, SkinColour, SkinComponent, SkinPoint, HitObjectInput } from "../SkinComponent";
import { clamp01 } from "./Animation";

export default class ArgonSliderTick implements SkinComponent<HitObjectInput> {
    static readonly ANIM_DURATION = 150;
    static readonly APPEAR_SCALE_DURATION = ArgonSliderTick.ANIM_DURATION * 4;
    static readonly ARGON_SIZE = 12;
    static readonly ARGON_BORDER_THICKNESS = 3;

    opacity(input: HitObjectInput, time: number): number {
        const fadeInStart = input.startTime - input.timePreempt;
        const fadeIn = clamp01((time - fadeInStart) / ArgonSliderTick.ANIM_DURATION);

        if (time <= input.startTime) {
            if (!input.hidden) return fadeIn;
            const fadeOutDuration = Math.min(Math.max(0, input.timePreempt - ArgonSliderTick.ANIM_DURATION), 1000);
            const fadeOutStart = input.startTime - fadeOutDuration;
            const hiddenFade = 1 - clamp01((time - fadeOutStart) / Math.max(1, fadeOutDuration));

            return Math.min(fadeIn, hiddenFade);
        }

        if (input.hidden) return 0;

        const hitProgress = clamp01((time - input.startTime) / ArgonSliderTick.ANIM_DURATION);

        return fadeIn * Math.pow(1 - hitProgress, 5);
    }

    scale(input: HitObjectInput, time: number): number {
        const appearanceScale = this.appearanceScaleAt(input, Math.min(time, input.startTime));

        if (time <= input.startTime) return appearanceScale;

        const hitProgress = clamp01((time - input.startTime) / ArgonSliderTick.ANIM_DURATION);

        return appearanceScale + (1.5 - appearanceScale) * outQuad(hitProgress);
    }

    private appearanceScaleAt(input: HitObjectInput, time: number): number {
        const animationStart = input.startTime - input.timePreempt;
        const progress = clamp01((time - animationStart) / ArgonSliderTick.APPEAR_SCALE_DURATION);

        return 0.5 + outElasticHalf(progress) * 0.5;
    }

    draw(ctx: SkinContext, input: HitObjectInput, time: number): void {
        const opacity = this.opacity(input, time);
        if (!(opacity > 0) || !(input.radius > 0)) return;
        const scale = this.scale(input, time);
        const unit = input.radius / 64;
        this.paint(
            ctx,
            input.position,
            ArgonSliderTick.ARGON_SIZE * unit * scale,
            ArgonSliderTick.ARGON_BORDER_THICKNESS * unit * scale,
            input.colour,
            opacity
        );
    }

    protected paint(
        ctx: SkinContext,
        position: SkinPoint,
        diameter: number,
        borderThickness: number,
        color: SkinColour,
        opacity: number
    ): void {
        if (!(opacity > 0) || !(diameter > 0)) return;
        ctx.save();

        try {
            ctx.globalAlpha *= opacity;
            ctx.beginPath();
            ctx.arc(position.x, position.y, Math.max(0, (diameter - borderThickness) / 2), 0, Math.PI * 2);
            ctx.lineWidth = borderThickness;
            ctx.strokeStyle = `rgb(${color.red},${color.green},${color.blue})`;
            ctx.stroke();
        } finally {
            ctx.restore();
        }
    }
}
