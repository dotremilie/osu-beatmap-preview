/** Canvas types used by both a view and its offscreen slider buffers. */
export type SkinContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface SkinPoint {
    readonly x: number;
    readonly y: number;
}

/** sRGB channels in [0, 255], alpha in [0, 1], matching osu-classes colours. */
export interface SkinColour {
    readonly red: number;
    readonly green: number;
    readonly blue: number;
    readonly alpha: number;
}

export interface HitObjectInput {
    readonly position: SkinPoint;
    readonly radius: number;
    readonly colour: SkinColour;
    readonly startTime: number;
    readonly endTime: number;
    readonly timePreempt: number;
    readonly timeFadeIn: number;
    readonly hidden: boolean;

    /** Visual hit time; a tail uses its parent slider's end and Hidden lifetime. */
    readonly hitTime?: number;

    /** A static projected representation, used by the timeline. */
    readonly static?: boolean;
    readonly opacity?: number;
}
export interface CircleInput extends HitObjectInput {
    readonly comboNumber?: string;
}
export interface SliderBallInput extends HitObjectInput {
    readonly rotation: number;
    readonly tickTimes: readonly number[];
}
export interface ReverseArrowInput extends HitObjectInput {
    readonly rotation: number;
    readonly repeatIndex: number;
    readonly spanDuration: number;
}
export interface SpinnerInput extends HitObjectInput {
    readonly spinsRequired: number;
}
export interface FollowPointInput {
    readonly startX: number;
    readonly startY: number;
    readonly endX: number;
    readonly endY: number;
    readonly rotationRadians: number;
    readonly scale: number;
    readonly fadeInTimeMs: number;
    readonly fadeOutTimeMs: number;
}
export interface CursorPress {
    readonly timeMs: number;

    /** Most recent button-down time, retained on the matching release. */
    readonly pressTimeMs: number;
    readonly pressed: boolean;
}
export interface CursorInput extends SkinPoint {
    readonly actions: number;
    readonly press?: CursorPress;
    readonly clockRate?: number;
}
export interface TrailSampleInput extends CursorInput {
    /** Remaining normalized lifetime, before the selected component's fade curve. */
    readonly opacity: number;
    readonly timeMs?: number;
}
export interface CursorTrailInput {
    readonly samples: readonly TrailSampleInput[];
}

/** Pure presentation: implementations must not retain an object's playback state. */
export interface SkinComponent<TInput> {
    draw(ctx: SkinContext, input: TInput, beatmapTimeMs: number): void;
}
export interface SliderBodyColourStop {
    readonly position: number;
    readonly colour: SkinColour;
}
export interface SliderBodyStyle {
    readonly radius: number;
    readonly padding: number;
    readonly profile: readonly SliderBodyColourStop[];
    readonly maxRasterPixels?: number;
}
export interface SliderBodyOverrides {
    readonly bodyColour?: SkinColour;
    readonly bodyAlpha?: number;
}
export interface SliderPathInput {
    readonly points: readonly SkinPoint[];
    readonly position: SkinPoint;
    readonly style: SliderBodyStyle;

    /** Intrinsic body opacity multiplier; independent of the object's playback fade. */
    readonly bodyAlpha: number;

    /** Only supplied for painters whose individual layers must fade before compositing. */
    readonly opacity?: number;
}

/** Static body painting is cached; playback animation is evaluated separately by bodyOpacity. */
export interface SliderBodyComponent {
    draw(ctx: SkinContext, input: SliderPathInput): void;

    /** Preserve per-layer opacity, e.g. Argon's border/cutout/fill compositing. */
    readonly rasterizeOpacity?: boolean;
    getStyle(radius: number, colour: SkinColour, overrides?: SliderBodyOverrides): SliderBodyStyle;

    /** Defaults to the shared slider entrance/Hidden/exit behaviour. */
    bodyOpacity?(input: HitObjectInput, beatmapTimeMs: number): number;
}
