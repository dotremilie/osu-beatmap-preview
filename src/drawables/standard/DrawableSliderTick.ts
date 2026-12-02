import type { SliderTick } from "osu-standard-stable";
import type { Color4 } from "osu-classes";
import { DrawableStandardHitObject } from "./DrawableStandardHitObject";
import ArgonSliderTick from "../../skinning/argon/ArgonSliderTick";
import type { SkinComponent, HitObjectInput } from "../../skinning/SkinComponent";
import { hitObjectInput } from "../../internal/SkinInputs";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";

export class DrawableSliderTick extends DrawableStandardHitObject<SliderTick> {
    constructor(
        hitObject: SliderTick,
        private readonly color: Color4,
        hidden = false,
        private readonly component: SkinComponent<HitObjectInput> | null = new ArgonSliderTick()
    ) {
        super(hitObject, hidden);
    }

    private get input(): HitObjectInput {
        return hitObjectInput(this.hitObject, this.color, this.hidden);
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        if (!this.component) return;
        drawSkinComponent(ctx, this.component, this.input, time);
    }
}
