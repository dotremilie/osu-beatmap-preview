import ArgonSkin from "../../skinning/ArgonSkin";
import type { SkinComponents } from "../../skinning/Skin";
import { DrawableSliderTail } from "./DrawableSliderTail";
import { DrawableStandardHitObject } from "./DrawableStandardHitObject";
import { SliderRepeat, SliderTick, SliderTail } from "osu-standard-stable";
import type { Slider } from "osu-standard-stable";
import { Color4 } from "osu-classes";
import SliderPathBuffer from "./SliderPathBuffer";
import { DrawableSliderBody } from "./DrawableSliderBody";
import { DrawableSliderHead } from "./DrawableSliderHead";
import { DrawableSliderBall } from "./DrawableSliderBall";
import { DrawableSliderRepeat } from "./DrawableSliderRepeat";
import { DrawableSliderTick } from "./DrawableSliderTick";

export class DrawableSlider extends DrawableStandardHitObject<Slider> {
    color: Color4;

    readonly sliderTail?: DrawableSliderTail;
    readonly sliderBody: DrawableSliderBody;
    readonly sliderHead: DrawableSliderHead;
    readonly sliderBall: DrawableSliderBall;
    readonly sliderTicks: DrawableSliderTick[];
    readonly sliderRepeats: DrawableSliderRepeat[];

    constructor(
        hitObject: Slider,
        color: Color4,
        hidden = false,
        pathBuffer = new SliderPathBuffer(),
        components: SkinComponents = new ArgonSkin().components
    ) {
        super(hitObject, hidden);
        this.color = color;

        this.sliderBody = new DrawableSliderBody(hitObject, undefined, color, hidden, undefined, pathBuffer, components.sliderBody);
        this.sliderHead = new DrawableSliderHead(hitObject, color, hidden, components.sliderHead, components.approachCircle);
        this.sliderBall = new DrawableSliderBall(hitObject, color, components.sliderBall, components.sliderFollowCircle, hidden);
        this.sliderTicks = components.sliderTick
            ? hitObject.nestedHitObjects
                  .filter((nested): nested is SliderTick => nested instanceof SliderTick)
                  .map((tick) => new DrawableSliderTick(tick, color, hidden, components.sliderTick))
            : [];
        const tail = hitObject.nestedHitObjects.find((object): object is SliderTail => object instanceof SliderTail);
        if (tail && components.sliderTail) this.sliderTail = new DrawableSliderTail(tail, hitObject, color, hidden, components.sliderTail);
        this.sliderRepeats = components.reverseArrow
            ? hitObject.nestedHitObjects
                  .filter((nested): nested is SliderRepeat => nested instanceof SliderRepeat)
                  .map((repeat) => new DrawableSliderRepeat(repeat, hitObject, color, hidden, components.reverseArrow))
            : [];
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        this.sliderBody.draw(ctx, time);
        this.sliderTail?.draw(ctx, time);
        this.sliderTicks.forEach((tick) => tick.draw(ctx, time));
        this.sliderRepeats.forEach((repeat) => repeat.draw(ctx, time));
        this.sliderBall.draw(ctx, time);
        this.sliderHead.draw(ctx, time);
    }
}
