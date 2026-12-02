import ArgonSkin from "../skinning/ArgonSkin";
import type Skin from "../skinning/Skin";
import { validateCanvasSize } from "../internal/CanvasSurface";
import type { StandardHitObject } from "osu-standard-stable";
import { DrawableSpinner } from "../drawables/standard/DrawableSpinner";
import { DrawableCircle } from "../drawables/standard/DrawableCircle";
import { DrawableSlider } from "../drawables/standard/DrawableSlider";
import BeatmapRenderer from "./BeatmapRenderer";
import { DrawableStandardHitObject } from "../drawables/standard/DrawableStandardHitObject";
import TimeIntervalIndex from "../utils/TimeIntervalIndex";
import SliderPathBuffer from "../drawables/standard/SliderPathBuffer";
import { createPlayfieldObjects } from "../internal/StandardAdapter";
import type { PreparedBeatmap } from "../loaders/PreparedBeatmap";
import PlaybackTiming from "../internal/PlaybackTiming";

import StandardCursor from "../internal/autoplay/StandardCursor";
import FollowPointRenderer from "../internal/followpoints/FollowPointRenderer";
import { createFollowPointConnections } from "../internal/followpoints/FollowPoint";

export interface StandardBeatmapRendererOptions {
    autoplay?: boolean;
    cursorTrail?: boolean;
    skin?: Skin;
}

export default class StandardBeatmapRenderer extends BeatmapRenderer<DrawableStandardHitObject<StandardHitObject>> {
    private readonly intervalIndex: TimeIntervalIndex;
    private readonly visibleIndices: number[] = [];

    private readonly pathBuffer: SliderPathBuffer;
    private readonly timing: PlaybackTiming;
    private readonly followPoints?: FollowPointRenderer;

    private readonly cursor?: StandardCursor;
    private autoplayEnabled: boolean;
    private cursorTrailEnabled: boolean;
    public get autoplay(): boolean {
        return this.autoplayEnabled;
    }

    public set autoplay(enabled: boolean) {
        this.autoplayEnabled = enabled;
    }

    public get cursorTrail(): boolean {
        return this.cursorTrailEnabled;
    }

    public set cursorTrail(enabled: boolean) {
        this.cursorTrailEnabled = enabled;
    }

    constructor(ctx: CanvasRenderingContext2D, prepared: PreparedBeatmap, options: StandardBeatmapRendererOptions = {}) {
        const skin = options.skin ?? new ArgonSkin();
        const pathBuffer = new SliderPathBuffer();
        super(ctx, prepared, createPlayfieldObjects(prepared, pathBuffer, skin));
        this.autoplayEnabled = options.autoplay ?? false;
        this.cursorTrailEnabled = options.cursorTrail ?? true;
        this.pathBuffer = pathBuffer;
        this.timing = new PlaybackTiming(prepared.clockRate);

        if (skin.components.followPoint) {
            this.followPoints = new FollowPointRenderer(createFollowPointConnections(prepared), skin.components.followPoint);
        }

        if (skin.components.cursor || skin.components.cursorTrail) this.cursor = new StandardCursor(skin.components);

        this.intervalIndex = new TimeIntervalIndex(
            this.drawableHitObjects.map((object) => ({
                startTime: object.hitObject.startTime - object.hitObject.timePreempt,
                endTime:
                    (object instanceof DrawableSlider || object instanceof DrawableSpinner
                        ? object.hitObject.endTime
                        : object.hitObject.startTime) + object.HIT_DURATION,
            }))
        );
    }

    public resize(width: number, height: number): void {
        validateCanvasSize(width, height);
        this.pathBuffer.release();
    }

    public dispose(): void {
        super.dispose();
        this.pathBuffer.release();
        this.cursor?.dispose();
        this.followPoints?.dispose();
    }

    public render(time: number): void {
        if (this.disposed || !Number.isFinite(time)) return;
        time = this.timing.playbackToBeatmap(time);
        this.intervalIndex.query(time, time, this.visibleIndices);
        this.pathBuffer.beginFrame(
            this.visibleIndices.reduce((count, index) => count + (this.drawableHitObjects[index] instanceof DrawableSlider ? 1 : 0), 0)
        );

        this.ctx.save();

        try {
            this.followPoints?.draw(this.ctx, time);

            for (const index of this.visibleIndices) {
                this.drawableHitObjects[index].draw(this.ctx, time);
            }

            for (const index of this.visibleIndices) {
                const object = this.drawableHitObjects[index];

                if (object instanceof DrawableSlider) {
                    object.sliderHead.approachCircle.draw(this.ctx, time);
                }

                if (object instanceof DrawableCircle) {
                    object.approachCircle.draw(this.ctx, time);
                }
            }

            if (this.autoplayEnabled) this.cursor?.draw(this.ctx, this.prepared, time, this.cursorTrailEnabled);
        } finally {
            this.ctx.restore();
        }
    }
}
