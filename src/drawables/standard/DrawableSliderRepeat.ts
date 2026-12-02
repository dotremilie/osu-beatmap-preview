import type { Slider, SliderRepeat } from "osu-standard-stable";
import type { Color4 } from "osu-classes";
import { DrawableStandardHitObject } from "./DrawableStandardHitObject";
import ArgonReverseArrow from "../../skinning/argon/ArgonReverseArrow";
import type { SkinComponent, ReverseArrowInput } from "../../skinning/SkinComponent";
import { hitObjectInput } from "../../internal/SkinInputs";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";

export class DrawableSliderRepeat extends DrawableStandardHitObject<SliderRepeat> {
    private readonly cachedRotation: number;
    constructor(
        hitObject: SliderRepeat,
        private readonly slider: Slider,
        private readonly color: Color4,
        hidden = false,
        private readonly component: SkinComponent<ReverseArrowInput> | null = new ArgonReverseArrow()
    ) {
        super(hitObject, hidden);
        this.cachedRotation = this.computeRotation();
    }

    private get input(): ReverseArrowInput {
        return {
            ...hitObjectInput(this.hitObject, this.color, this.hidden),
            rotation: this.cachedRotation,
            repeatIndex: this.hitObject.repeatIndex,
            spanDuration: this.hitObject.spanDuration,
        };
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        if (!this.component) return;
        drawSkinComponent(ctx, this.component, this.input, time);
    }

    private computeRotation(): number {
        const path = this.slider.path.path;

        if (path.length < 2) return 0;

        const isRepeatAtEnd = this.hitObject.repeatIndex % 2 === 0;
        const start = isRepeatAtEnd ? path.length - 1 : 0;
        const direction = isRepeatAtEnd ? -1 : 1;
        const origin = path[start];

        for (let i = start + direction; i >= 0 && i < path.length; i += direction) {
            const x = path[i].x - origin.x;
            const y = path[i].y - origin.y;

            if (Math.abs(x) > Number.EPSILON || Math.abs(y) > Number.EPSILON) {
                return Math.atan2(y, x);
            }
        }

        return 0;
    }
}
