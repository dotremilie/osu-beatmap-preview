import {
    ArgonHitCircle,
    ArgonSkin,
    ClassicSliderBody,
    DefaultSliderBody,
    SpriteApproachCircle,
    SpriteCursor,
    SpriteCursorTrail,
    SpriteFollowPoint,
    SpriteHitCircle,
    SpriteReverseArrow,
    SpriteSliderBall,
    SpriteSliderFollowCircle,
    SpriteSliderTick,
    SpriteSpinner,
    type SkinColour,
    type SkinComponents,
    type SliderBodyComponent,
    type SpriteAsset,
    type SpriteFont,
} from "../src";
import type { DemoSkinConfig, PalettePresetKey } from "./DemoState";
import circleUrl from "../assets/metrics-skin/hitcircle@2x.png?url";
import overlayUrl from "../assets/metrics-skin/hitcircleoverlay@2x.png?url";
import headUrl from "../assets/metrics-skin/sliderstartcircle@2x.png?url";
import headOverlayUrl from "../assets/metrics-skin/sliderstartcircleoverlay@2x.png?url";
import tailUrl from "../assets/metrics-skin/sliderendcircle@2x.png?url";
import tailOverlayUrl from "../assets/metrics-skin/sliderendcircleoverlay@2x.png?url";
import approachUrl from "../assets/metrics-skin/approachcircle@2x.png?url";

interface BundledMetricSprites {
    readonly circle: SpriteAsset;
    readonly overlay: SpriteAsset;
    readonly head: SpriteAsset;
    readonly headOverlay: SpriteAsset;
    readonly tail: SpriteAsset;
    readonly tailOverlay: SpriteAsset;
    readonly approach: SpriteAsset;
}

const PALETTES: Record<PalettePresetKey, readonly SkinColour[]> = {
    default: [],
    pastel: [
        { red: 255, green: 158, blue: 199, alpha: 1 },
        { red: 158, green: 197, blue: 255, alpha: 1 },
        { red: 158, green: 240, blue: 209, alpha: 1 },
        { red: 255, green: 226, blue: 158, alpha: 1 },
    ],
    neon: [
        { red: 255, green: 46, blue: 147, alpha: 1 },
        { red: 0, green: 229, blue: 255, alpha: 1 },
        { red: 180, green: 255, blue: 57, alpha: 1 },
    ],
};

const CLASSIC_TRACK_TINTS: Record<"slate" | "rose", SkinColour> = {
    slate: { red: 84, green: 110, blue: 138, alpha: 1 },
    rose: { red: 214, green: 104, blue: 153, alpha: 1 },
};

let cachedBundledSprites: Promise<BundledMetricSprites> | null = null;

async function decodeUrl(url: string): Promise<HTMLImageElement> {
    const image = new Image();
    image.src = url;
    await image.decode();

    return image;
}

function toHalfAsset(image: HTMLImageElement): SpriteAsset {
    return { image, width: image.naturalWidth / 2, height: image.naturalHeight / 2 };
}

function loadBundledMetricSprites(): Promise<BundledMetricSprites> {
    cachedBundledSprites ??= Promise.all([
        decodeUrl(circleUrl),
        decodeUrl(overlayUrl),
        decodeUrl(headUrl),
        decodeUrl(headOverlayUrl),
        decodeUrl(tailUrl),
        decodeUrl(tailOverlayUrl),
        decodeUrl(approachUrl),
    ])
        .then(([circle, overlay, head, headOverlay, tail, tailOverlay, approach]) => ({
            circle: toHalfAsset(circle),
            overlay: toHalfAsset(overlay),
            head: toHalfAsset(head),
            headOverlay: toHalfAsset(headOverlay),
            tail: toHalfAsset(tail),
            tailOverlay: toHalfAsset(tailOverlay),
            approach: toHalfAsset(approach),
        }))
        .catch((error) => {
            cachedBundledSprites = null;

            throw error;
        });

    return cachedBundledSprites;
}

/** Preserved export for browser pixel checks (`scripts/check-skinning-browser.mjs`). */
export async function loadDemoSkin(name: string | null): Promise<ArgonSkin> {
    if (name !== "classic" && name !== "default" && name !== "sprites") return new ArgonSkin();
    const bundled = await loadBundledMetricSprites();

    let sliderBody: SliderBodyComponent | undefined;

    if (name === "classic") {
        sliderBody = new ClassicSliderBody();
    } else if (name === "default") {
        sliderBody = new DefaultSliderBody();
    }

    return new ArgonSkin({
        components: {
            hitCircle: new SpriteHitCircle({ base: bundled.circle, overlay: bundled.overlay }),
            sliderHead: new SpriteHitCircle({ base: bundled.head, overlay: bundled.headOverlay }),
            sliderTail: new SpriteHitCircle({ base: bundled.tail, overlay: bundled.tailOverlay }),
            approachCircle: new SpriteApproachCircle(bundled.approach),
            sliderBody,
        },
    });
}

/** Builds a composable ArgonSkin from presets, appearance toggles, and optional imported .osk skin packages. */
export async function buildDemoSkin(config: DemoSkinConfig): Promise<ArgonSkin> {
    const useBundled = config.circleArtwork === "sprites";
    const bundled = useBundled ? await loadBundledMetricSprites() : null;
    const osk = config.circleArtwork === "osk" ? config.osk : null;
    const s = osk?.sprites;
    const seq = osk?.sequences;
    const overlayAboveNumber = osk?.ini.hitCircleOverlayAboveNumber ?? true;
    const digits = osk?.hitCircleDigits ?? {};
    const digitOverlap = osk?.ini.hitCircleOverlap ?? -2;
    const digitFont: SpriteFont | undefined = Object.keys(digits).length > 0 ? { glyphs: digits, overlap: digitOverlap } : undefined;

    const components: { -readonly [K in keyof SkinComponents]?: SkinComponents[K] } = {};

    // Hit circle & slider head (multiplicatively combo-tinted + animated frames + sprite digits for .osk)
    if (seq?.hitCircle) {
        components.hitCircle = new SpriteHitCircle({
            base: seq.hitCircle,
            overlay: seq.hitCircleOverlay,
            overlayAboveNumber,
            tint: true,
            font: digitFont,
        });
    } else if (bundled) {
        components.hitCircle = new SpriteHitCircle({ base: bundled.circle, overlay: bundled.overlay });
    }

    const oskHeadBase = seq?.sliderHead ?? seq?.hitCircle;
    const oskHeadOverlay = seq?.sliderHead ? seq.sliderHeadOverlay : seq?.hitCircleOverlay;

    if (oskHeadBase) {
        components.sliderHead = new SpriteHitCircle({
            base: oskHeadBase,
            overlay: oskHeadOverlay,
            overlayAboveNumber,
            tint: true,
            font: digitFont,
        });
    } else if (bundled) {
        components.sliderHead = new SpriteHitCircle({ base: bundled.head, overlay: bundled.headOverlay });
    }

    // Optional visible slider tail
    if (config.showSliderTail) {
        const oskTailBase = seq?.sliderTail ?? seq?.hitCircle;
        const oskTailOverlay = seq?.sliderTail ? seq.sliderTailOverlay : seq?.hitCircleOverlay;

        if (oskTailBase) {
            components.sliderTail = new SpriteHitCircle({
                base: oskTailBase,
                overlay: oskTailOverlay,
                overlayAboveNumber,
                tint: true,
            });
        } else if (bundled) {
            components.sliderTail = new SpriteHitCircle({ base: bundled.tail, overlay: bundled.tailOverlay });
        } else {
            components.sliderTail = new ArgonHitCircle();
        }
    } else {
        components.sliderTail = null;
    }

    // Approach circle (combo-tinted + animated frames for .osk)
    if (!config.showApproachCircles) {
        components.approachCircle = null;
    } else if (seq?.approachCircle) {
        components.approachCircle = new SpriteApproachCircle(seq.approachCircle, { tint: true });
    } else if (bundled) {
        components.approachCircle = new SpriteApproachCircle(bundled.approach);
    }

    // Slider body (honouring skin.ini border/track colours when .osk is active)
    if (config.sliderBody === "classic") {
        const trackColour =
            config.classicTrackTint === "combo"
                ? osk?.ini.sliderTrackOverride
                : CLASSIC_TRACK_TINTS[config.classicTrackTint];
        components.sliderBody = new ClassicSliderBody({
            borderColour: osk?.ini.sliderBorder,
            trackColour,
        });
    } else if (config.sliderBody === "default") {
        components.sliderBody = new DefaultSliderBody({
            borderColour: osk?.ini.sliderBorder,
            borderSize: config.defaultBorderSize,
        });
    }

    // Follow points (static or animated sprites from .osk)
    if (!config.showFollowPoints) {
        components.followPoint = null;
    } else if (seq?.followPoint) {
        components.followPoint = new SpriteFollowPoint(seq.followPoint);
    }

    // Slider ticks, reverse arrows, slider ball, follow circle
    if (!config.showSliderTicks) components.sliderTick = null;
    else if (seq?.sliderTick) components.sliderTick = new SpriteSliderTick(seq.sliderTick, { tint: true });

    if (!config.showReverseArrows) components.reverseArrow = null;
    else if (seq?.reverseArrow) components.reverseArrow = new SpriteReverseArrow(seq.reverseArrow);

    if (seq?.sliderBall && osk) {
        components.sliderBall = new SpriteSliderBall(seq.sliderBall, {
            tint: osk.ini.allowSliderBallTint,
            flip: osk.ini.sliderBallFlip,
            specular: s?.sliderBallSpec,
        });
    }

    if (seq?.sliderFollowCircle) {
        components.sliderFollowCircle = new SpriteSliderFollowCircle(seq.sliderFollowCircle);
    }

    // Spinner (new-style or old-style sprites from .osk)
    if (
        s &&
        (s.spinnerTop ||
            s.spinnerBottom ||
            s.spinnerMiddle ||
            s.spinnerMiddle2 ||
            s.spinnerBackground ||
            s.spinnerCircle ||
            s.spinnerMetre)
    ) {
        components.spinner = new SpriteSpinner({
            top: s.spinnerTop,
            bottom: s.spinnerBottom,
            middle: s.spinnerMiddle,
            middle2: s.spinnerMiddle2,
            glow: s.spinnerGlow,
            background: s.spinnerBackground,
            circle: s.spinnerCircle,
            metre: s.spinnerMetre,
            approachCircle: s.spinnerApproachCircle,
        });
    }

    // Cursor & cursor trail
    if (seq?.cursor && osk) {
        components.cursor = new SpriteCursor(seq.cursor, {
            middle: s?.cursorMiddle,
            centre: osk.ini.cursorCentre,
            expand: osk.ini.cursorExpand,
            rotate: osk.ini.cursorRotate,
        });
    }

    if (seq?.cursorTrail && osk) {
        components.cursorTrail = new SpriteCursorTrail(seq.cursorTrail, {
            disjoint: !s?.cursorMiddle,
            expand: osk.ini.cursorExpand,
            visibleDiameter: osk.cursorTrailVisibleDiameter,
        });
    }

    // Combo colours: explicit fallback palette overrides, else skin.ini combo colours, else library default
    let comboColours: readonly SkinColour[] = [];

    if (config.palette !== "default") {
        comboColours = PALETTES[config.palette];
    } else if (osk && osk.ini.comboColours.length > 0) {
        comboColours = osk.ini.comboColours;
    }

    return new ArgonSkin({ components, comboColours });
}
