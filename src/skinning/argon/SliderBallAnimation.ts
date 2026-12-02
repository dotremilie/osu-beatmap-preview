import { clamp01, outQuint } from "./Animation";
import { outElasticHalf } from "../../internal/autoplay/CursorEasing";
import type { SliderBallInput } from "../SkinComponent";
import MathUtils from "../../utils/MathUtils";

export default class SliderBallAnimation {
    static readonly FOLLOW_AREA = 2.4;

    private static readonly BALL_FADE_IN_DURATION = 200;
    private static readonly BALL_FADE_OUT_DURATION = 50;
    private static readonly FOLLOW_FADE_IN_DURATION = 300;
    private static readonly FOLLOW_FADE_OUT_DURATION = 150;
    private static readonly FOLLOW_END_SCALE_DURATION = 300;
    private static readonly TICK_PULSE_OUT_DURATION = 40;
    private static readonly TICK_PULSE_IN_DURATION = 200;

    public opacity(input: SliderBallInput, time: number): number {
        return this.envelopeOpacity(input, time, SliderBallAnimation.BALL_FADE_IN_DURATION, SliderBallAnimation.BALL_FADE_OUT_DURATION);
    }

    public scale(input: SliderBallInput, time: number): number {
        const { endTime } = input;
        if (time <= endTime) return this.followScaleBeforeEnd(input, time);

        const endScale = this.followScaleBeforeEnd(input, endTime);
        const endProgress = outQuint(clamp01((time - endTime) / SliderBallAnimation.FOLLOW_END_SCALE_DURATION));

        return MathUtils.lerp(endProgress, endScale, 1);
    }

    public iconScale(input: SliderBallInput, time: number): number {
        const { startTime, endTime } = input;
        const entranceProgress = clamp01((Math.min(time, endTime) - startTime) / SliderBallAnimation.BALL_FADE_IN_DURATION);
        const entranceScale = outElasticHalf(entranceProgress);

        if (time <= endTime) return entranceScale;

        const exitProgress = outQuint(clamp01((time - endTime) / SliderBallAnimation.BALL_FADE_IN_DURATION));

        return MathUtils.lerp(exitProgress, entranceScale, 0.9);
    }

    public followOpacity(input: SliderBallInput, time: number): number {
        return this.envelopeOpacity(
            input,
            time,
            SliderBallAnimation.FOLLOW_FADE_IN_DURATION,
            SliderBallAnimation.FOLLOW_FADE_OUT_DURATION
        );
    }

    public followScaleBeforeEnd(input: SliderBallInput, time: number): number {
        const { startTime } = input;
        const pressProgress = outQuint(clamp01((time - startTime) / SliderBallAnimation.FOLLOW_FADE_IN_DURATION));
        let scale = MathUtils.lerp(pressProgress, 1, SliderBallAnimation.FOLLOW_AREA);
        const tickTime = this.latestTickAt(input, time);

        if (tickTime === undefined || scale < SliderBallAnimation.FOLLOW_AREA * 0.98) return scale;

        const elapsed = time - tickTime;
        const pulseScale = SliderBallAnimation.FOLLOW_AREA * 1.08;

        if (elapsed <= SliderBallAnimation.TICK_PULSE_OUT_DURATION) {
            const progress = outQuint(elapsed / SliderBallAnimation.TICK_PULSE_OUT_DURATION);
            scale = MathUtils.lerp(progress, SliderBallAnimation.FOLLOW_AREA, pulseScale);
        } else if (elapsed <= SliderBallAnimation.TICK_PULSE_OUT_DURATION + SliderBallAnimation.TICK_PULSE_IN_DURATION) {
            const progress = outQuint((elapsed - SliderBallAnimation.TICK_PULSE_OUT_DURATION) / SliderBallAnimation.TICK_PULSE_IN_DURATION);
            scale = MathUtils.lerp(progress, pulseScale, SliderBallAnimation.FOLLOW_AREA);
        }

        return scale;
    }

    public latestTickAt(input: SliderBallInput, time: number): number | undefined {
        for (let i = input.tickTimes.length - 1; i >= 0; i--) {
            if (input.tickTimes[i] <= time) return input.tickTimes[i];
        }

        return undefined;
    }

    private envelopeOpacity(input: SliderBallInput, time: number, fadeInDuration: number, fadeOutDuration: number): number {
        const { startTime, endTime } = input;
        const fadeIn = outQuint(clamp01((Math.min(time, endTime) - startTime) / fadeInDuration));

        if (time <= endTime) return fadeIn;

        const fadeOutProgress = clamp01((time - endTime) / fadeOutDuration);

        return fadeIn * Math.pow(1 - fadeOutProgress, 5);
    }
}
