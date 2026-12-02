import ArgonSliderBody from "../../skinning/argon/ArgonSliderBody";
import type { SliderBodyComponent } from "../../skinning/SkinComponent";
import { hitObjectInput } from "../../internal/SkinInputs";
import { sliderOpacity } from "../../skinning/argon/Animation";
import { Slider } from "osu-standard-stable";
import { Color4, Vector2 } from "osu-classes";
import { DrawableStandardHitObject } from "./DrawableStandardHitObject";
import SliderPathBuffer from "./SliderPathBuffer";
import { DrawableSliderPath } from "./DrawableSliderPath";
import type { PathGeometry } from "./DrawableSliderPath";

export class DrawableSliderBody extends DrawableStandardHitObject<Slider> {
    readonly sliderPath: DrawableSliderPath;

    get accentColor(): Color4 | undefined {
        return this.sliderPath.accentColor;
    }

    set accentColor(color: Color4 | undefined) {
        this.sliderPath.accentColor = color;
    }

    get borderColor(): Color4 {
        return this.sliderPath.borderColor;
    }

    set borderColor(color: Color4) {
        this.sliderPath.borderColor = color;
    }

    get bodyAlpha(): number {
        return this.sliderPath.bodyAlpha;
    }

    set bodyAlpha(alpha: number) {
        this.sliderPath.bodyAlpha = alpha;
    }

    constructor(
        hitObject: Slider,
        accentColor: Color4 | undefined = undefined,
        borderColor: Color4 = new Color4(255, 255, 255),
        hidden = false,
        bodyAlpha = DrawableSliderPath.ARGON_PRO_BODY_ALPHA,
        pathBuffer = new SliderPathBuffer(),
        private readonly component: SliderBodyComponent | null = new ArgonSliderBody()
    ) {
        super(hitObject, hidden);
        this.sliderPath = new DrawableSliderPath(hitObject.path, accentColor, borderColor, bodyAlpha, pathBuffer, component);
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        this.drawAt(ctx, this.hitObject.stackedStartPosition, this.hitObject.radius, this.opacity(time));
    }

    /** Draws the body with optional projected geometry without changing the hitobject's path. */
    drawAt(
        ctx: CanvasRenderingContext2D,
        position: Vector2,
        radius: number,
        opacity = 1,
        points?: readonly Vector2[],
        geometry?: PathGeometry
    ): void {
        this.sliderPath.draw(ctx, position, radius, opacity, points, geometry);
    }

    opacity(time: number): number {
        if (!this.component) return 0;
        const input = hitObjectInput(this.hitObject, this.borderColor, this.hidden);

        return this.component.bodyOpacity?.(input, time) ?? sliderOpacity(input, time);
    }
}
