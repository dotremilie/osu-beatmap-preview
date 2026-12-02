import { drawSkinComponent } from "../../internal/DrawSkinComponent";
import { SliderTick } from "osu-standard-stable";
import type { Slider } from "osu-standard-stable";
import type { Color4 } from "osu-classes";
import MathUtils from "../../utils/MathUtils";
import ArgonSliderBall from "../../skinning/argon/ArgonSliderBall";
import ArgonSliderFollowCircle from "../../skinning/argon/ArgonSliderFollowCircle";
import type { SkinComponent, SliderBallInput } from "../../skinning/SkinComponent";
import { hitObjectInput } from "../../internal/SkinInputs";

export class DrawableSliderBall {
    private readonly tickTimes: readonly number[];
    constructor(
        private readonly slider: Slider,
        private readonly color: Color4,
        private readonly ball: SkinComponent<SliderBallInput> | null = new ArgonSliderBall(),
        private readonly follow: SkinComponent<SliderBallInput> | null = new ArgonSliderFollowCircle(),
        private readonly hidden = false
    ) {
        this.tickTimes =
            !ball && !follow
                ? []
                : slider.nestedHitObjects
                      .filter((object): object is SliderTick => object instanceof SliderTick)
                      .map((tick) => tick.startTime);
    }

    private input(time: number): SliderBallInput {
        const { x, y, completion } = this.positionAt(time);

        return {
            ...hitObjectInput(this.slider, this.color, this.hidden),
            position: { x, y },
            rotation: this.rotationAt(completion),
            tickTimes: this.tickTimes,
        };
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        if (!this.ball && !this.follow) return;
        const input = this.input(time);
        drawSkinComponent(ctx, this.follow, input, time);
        drawSkinComponent(ctx, this.ball, input, time);
    }

    private positionAt(time: number): { x: number; y: number; completion: number } {
        const { duration, startTime, spans, path, stackedStartPosition } = this.slider;
        let completion: number;

        if (duration > 0) {
            completion = MathUtils.clamp((time - startTime) / duration, 0, 1);
        } else {
            completion = time >= startTime ? 1 : 0;
        }

        const pathProgress = path.progressAt(completion, spans);
        const position = path.positionAt(pathProgress);

        return {
            x: stackedStartPosition.x + position.x,
            y: stackedStartPosition.y + position.y,
            completion,
        };
    }

    private rotationAt(completion: number): number {
        const { path, spans } = this.slider;

        if (!(path.distance > 0)) return 0;

        const checkDistance = 0.1 / path.distance;
        const fromCompletion = Math.max(0, Math.min(1 - checkDistance, completion));
        const toCompletion = Math.min(1, completion + checkDistance);
        const from = path.positionAt(path.progressAt(fromCompletion, spans));
        const to = path.positionAt(path.progressAt(toCompletion, spans));
        const x = to.x - from.x;
        const y = to.y - from.y;

        if (Math.hypot(x, y) < 0.01) return 0;

        return Math.atan2(y, x);
    }
}
