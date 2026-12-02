import type { Slider, SliderTail } from "osu-standard-stable";
import type { Color4 } from "osu-classes";
import { DrawableStandardHitObject } from "./DrawableStandardHitObject";
import type { CircleInput, SkinComponent } from "../../skinning/SkinComponent";
import { hitObjectInput } from "../../internal/SkinInputs";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";

export class DrawableSliderTail extends DrawableStandardHitObject<SliderTail> {
    constructor(
        hitObject: SliderTail,
        private readonly slider: Slider,
        private readonly color: Color4,
        hidden = false,
        private readonly component: SkinComponent<CircleInput> | null = null
    ) {
        super(hitObject, hidden);
    }

    private get input(): CircleInput {
        return {
            ...hitObjectInput(this.slider, this.color, this.hidden),
            position: this.hitObject.stackedStartPosition,
            radius: this.hitObject.radius,
            hitTime: this.slider.endTime,
        };
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        if (!this.component) return;
        drawSkinComponent(ctx, this.component, this.input, time);
    }
}
