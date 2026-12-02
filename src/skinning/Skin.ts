import { snapshotColour } from "../internal/SkinColour";
import type {
    CircleInput,
    CursorInput,
    CursorTrailInput,
    FollowPointInput,
    HitObjectInput,
    ReverseArrowInput,
    SkinColour,
    SkinComponent,
    SliderBallInput,
    SliderBodyComponent,
    SpinnerInput,
} from "./SkinComponent";

/** Complete set of renderable component slots for an osu!standard {@link Skin}. Setting a slot to `null` hides that element. */
export interface SkinComponents {
    /** Hit circles (`hitcircle` + overlay + combo number). */
    readonly hitCircle: SkinComponent<CircleInput> | null;

    /** Slider head circles; typically shares or customises `hitCircle`. */
    readonly sliderHead: SkinComponent<CircleInput> | null;

    /** Optional slider tail end-cap circles (`sliderendcircle`). */
    readonly sliderTail: SkinComponent<CircleInput> | null;

    /** Approach rings shrinking into hit circles and slider heads. */
    readonly approachCircle: SkinComponent<CircleInput> | null;

    /** Slider path body renderer and radial colour profile provider. */
    readonly sliderBody: SliderBodyComponent | null;

    /** Moving slider ball following the active slider path. */
    readonly sliderBall: SkinComponent<SliderBallInput> | null;

    /** Expanding/pulsing ring around the active slider ball. */
    readonly sliderFollowCircle: SkinComponent<SliderBallInput> | null;

    /** Score ticks placed along the slider body. */
    readonly sliderTick: SkinComponent<HitObjectInput> | null;

    /** Repeat arrows drawn on multi-span slider endpoints. */
    readonly reverseArrow: SkinComponent<ReverseArrowInput> | null;

    /** Spinner layers and approach ring. */
    readonly spinner: SkinComponent<SpinnerInput> | null;

    /** Animated follow points connecting consecutive hitobjects. */
    readonly followPoint: SkinComponent<FollowPointInput> | null;

    /** Autoplay gameplay cursor. */
    readonly cursor: SkinComponent<CursorInput> | null;

    /** Trail rendered behind the autoplay cursor. */
    readonly cursorTrail: SkinComponent<CursorTrailInput> | null;
}

/** Base options shared by all {@link Skin} subclasses. */
export interface SkinOptions {
    /** Optional skin-level combo colour palette overriding the beatmap's `[Colours]` (or Argon defaults). */
    readonly comboColours?: readonly SkinColour[];
}

/** Options for {@link ArgonSkin}, allowing partial slot overrides on top of Argon defaults. */
export interface ArgonSkinOptions extends SkinOptions {
    /** Per-slot component overrides. Passing `null` disables a slot; omitting a slot keeps Argon's default. */
    readonly components?: Partial<SkinComponents>;
}

/**
 * Immutable, consumer-owned skin configuration.
 * Previewers and renderers borrow a `Skin` instance and never dispose its external image assets.
 */
export default abstract class Skin {
    /** Frozen map of resolved component slots for this skin. */
    public readonly components: Readonly<SkinComponents>;

    /** Frozen snapshot of skin-defined combo colours (empty when the beatmap/default palette should be used). */
    public readonly comboColours: readonly SkinColour[];

    protected constructor(components: SkinComponents, options: SkinOptions = {}) {
        this.components = Object.freeze({ ...components });
        this.comboColours = Object.freeze((options.comboColours ?? []).map(snapshotColour));
    }
}
