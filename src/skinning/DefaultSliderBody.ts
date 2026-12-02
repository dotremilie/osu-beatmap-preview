import { snapshotColour } from "../internal/SkinColour";
import type { SkinColour, SkinContext, SliderBodyComponent, SliderBodyStyle, SliderPathInput, HitObjectInput } from "./SkinComponent";
import { paintProfiledSliderPath } from "../internal/ProfiledSliderPathPainter";
import { sliderOpacity } from "./argon/Animation";

/** Construction options for {@link DefaultSliderBody}. */
export interface DefaultSliderBodyOptions {
    /**
     * Slider border colour.
     * @default white (`rgb(255, 255, 255)`)
     */
    readonly borderColour?: SkinColour;

    /**
     * Border width multiplier in `[0, 8]` (osu!lazer `BorderSize`).
     * @default 1
     */
    readonly borderSize?: number;
}

/**
 * osu!lazer default profiled slider body with configurable border thickness and subtle inward shading.
 */
export default class DefaultSliderBody implements SliderBodyComponent {
    private readonly border: SkinColour;
    private readonly borderSize: number;

    /**
     * @param options - Optional border colour and border size in `[0, 8]`.
     * @throws {RangeError} If `options.borderSize` is outside `[0, 8]` or non-finite.
     */
    constructor(options: DefaultSliderBodyOptions = {}) {
        this.border = snapshotColour(options.borderColour ?? { red: 255, green: 255, blue: 255, alpha: 1 });
        this.borderSize = options.borderSize ?? 1;

        if (!Number.isFinite(this.borderSize) || this.borderSize < 0 || this.borderSize > 8) {
            throw new RangeError("Slider border size must be in [0, 8]");
        }
    }

    getStyle(radius: number, colour: SkinColour): SliderBodyStyle {
        const border = Math.min(1, this.borderSize * 0.128);
        const edge = { ...colour, alpha: colour.alpha * 0.8 };
        const centre = { ...colour, alpha: colour.alpha * (0.8 - (0.5 * (1 - border)) / 0.872) };
        const profile =
            border >= 1
                ? [
                      { position: 0, colour: this.border },
                      { position: 1, colour: this.border },
                  ]
                : [
                      ...(border > 0
                          ? [
                                { position: 0, colour: this.border },
                                { position: border, colour: this.border },
                            ]
                          : []),
                      { position: border, colour: edge },
                      { position: 1, colour: centre },
                  ];

        return { radius, padding: radius + 2, maxRasterPixels: 16 * 1024 * 1024, profile };
    }

    bodyOpacity(input: HitObjectInput, time: number): number {
        return sliderOpacity(input, time);
    }

    draw(ctx: SkinContext, input: SliderPathInput): void {
        paintProfiledSliderPath(ctx, input);
    }
}
