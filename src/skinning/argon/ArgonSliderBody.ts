import type {
    HitObjectInput,
    SkinColour,
    SkinContext,
    SliderBodyComponent,
    SliderBodyStyle,
    SliderBodyOverrides,
    SliderPathInput,
} from "../SkinComponent";
import sliderPathPainter from "../../internal/appearance/SliderPathPainter";
import { snapshotColour } from "../../internal/SkinColour";
import { sliderOpacity } from "./Animation";

// Derived from Argon's borderThickness = diameter * 2 * (2 / 58) and strokeWidth = (diameter * 2 - borderThickness * 4) / 2.
const BORDER_PORTION = 16 / 100;

export default class ArgonSliderBody implements SliderBodyComponent {
    public static readonly BODY_ALPHA = 0.92;
    public readonly rasterizeOpacity = true;
    getStyle(radius: number, colour: SkinColour, overrides: SliderBodyOverrides = {}): SliderBodyStyle {
        const diameter = radius * 2;
        const borderThickness = diameter * 2 * (2 / 58);
        const strokeWidth = (diameter * 2 - borderThickness * 4) / 2;
        const outerRadius = strokeWidth / 2;
        const body = overrides.bodyColour
            ? snapshotColour(overrides.bodyColour)
            : { red: colour.red / 4, green: colour.green / 4, blue: colour.blue / 4, alpha: colour.alpha };
        const bodyAlpha = overrides.bodyAlpha ?? ArgonSliderBody.BODY_ALPHA;

        if (!Number.isFinite(bodyAlpha) || bodyAlpha < 0 || bodyAlpha > 1) {
            throw new RangeError("Slider body alpha must be within [0, 1]");
        }

        const inner = { ...body, alpha: body.alpha * bodyAlpha };

        return {
            radius: outerRadius,
            padding: outerRadius + 2,
            profile: [
                { position: 0, colour },
                { position: BORDER_PORTION, colour },
                { position: BORDER_PORTION, colour: inner },
                { position: 1, colour: inner },
            ],
        };
    }

    bodyOpacity(input: HitObjectInput, time: number): number {
        return sliderOpacity(input, time);
    }

    draw(ctx: SkinContext, input: SliderPathInput): void {
        const { style, position, points } = input;
        if (!points.length || !(style.radius > 0) || style.profile.length < 2) return;
        const border = style.profile[0].colour;
        const body = style.profile[style.profile.length - 1].colour;
        sliderPathPainter.draw(
            ctx,
            points,
            position.x,
            position.y,
            style.radius * 2,
            style.radius * 2 * (1 - style.profile[1].position),
            rgba(border, input.opacity ?? 1),
            rgba(body, input.bodyAlpha * (input.opacity ?? 1))
        );
    }
}

function rgba(colour: SkinColour, alpha = 1): string {
    return `rgba(${colour.red},${colour.green},${colour.blue},${colour.alpha * alpha})`;
}
