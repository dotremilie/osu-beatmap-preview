import { snapshotColour } from "../internal/SkinColour";
import type { SkinColour, SkinContext, SliderBodyComponent, SliderBodyStyle, SliderPathInput, HitObjectInput } from "./SkinComponent";
import { paintProfiledSliderPath } from "../internal/ProfiledSliderPathPainter";
import { sliderOpacity } from "./argon/Animation";

/** Construction options for {@link ClassicSliderBody}. */
export interface ClassicSliderBodyOptions {
    /**
     * Slider border colour (osu! `SliderBorder`).
     * @default white (`rgb(255, 255, 255)`)
     */
    readonly borderColour?: SkinColour;

    /** Optional fixed track colour (osu! `SliderTrackOverride`); defaults to each slider's combo colour. */
    readonly trackColour?: SkinColour;
}
const white: SkinColour = Object.freeze({ red: 255, green: 255, blue: 255, alpha: 1 });

/**
 * Classic / osu!stable-style profiled slider body with outer shadow, crisp border, and bright centre gradient.
 */
export default class ClassicSliderBody implements SliderBodyComponent {
    private readonly border: SkinColour;
    private readonly track?: SkinColour;

    /**
     * @param options - Optional border and track override colours.
     */
    constructor(options: ClassicSliderBodyOptions = {}) {
        this.border = snapshotColour(options.borderColour ?? white);
        this.track = options.trackColour ? snapshotColour(options.trackColour) : undefined;
    }

    getStyle(radius: number, colour: SkinColour): SliderBodyStyle {
        const track = this.track ?? colour;
        const outer = { red: track.red / 1.1, green: track.green / 1.1, blue: track.blue / 1.1, alpha: 0.7 };
        const inner = {
            red: Math.min(255, track.red * 1.125 + 63.75),
            green: Math.min(255, track.green * 1.125 + 63.75),
            blue: Math.min(255, track.blue * 1.125 + 63.75),
            alpha: 0.7,
        };

        return {
            radius,
            padding: radius + 2,
            maxRasterPixels: 16 * 1024 * 1024,
            profile: [
                { position: 0, colour: { red: 0, green: 0, blue: 0, alpha: 0 } },
                { position: 5 / 64, colour: { red: 0, green: 0, blue: 0, alpha: 0.25 } },
                { position: 5 / 64, colour: this.border },
                { position: 0.1875, colour: this.border },
                { position: 0.1875, colour: outer },
                { position: 1, colour: inner },
            ],
        };
    }

    bodyOpacity(input: HitObjectInput, time: number): number {
        return sliderOpacity(input, time);
    }

    draw(ctx: SkinContext, input: SliderPathInput): void {
        paintProfiledSliderPath(ctx, input);
    }
}
