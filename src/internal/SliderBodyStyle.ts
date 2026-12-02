import type { SliderBodyStyle } from "../skinning/SkinComponent";
import { isValidSkinColour } from "./SkinColour";

/** Validate custom component geometry before allocating a canvas or rasterizing. */
export function validateSliderBodyStyle(style: SliderBodyStyle): void {
    if (!Number.isFinite(style.radius) || style.radius <= 0 || !Number.isFinite(style.padding) || style.padding < 0) {
        throw new RangeError("Slider body radius must be positive and padding non-negative");
    }

    if (style.maxRasterPixels !== undefined && (!Number.isSafeInteger(style.maxRasterPixels) || style.maxRasterPixels < 1)) {
        throw new RangeError("Slider raster budget must be a positive integer");
    }

    const stops = style.profile;

    if (!stops.length || stops[0].position !== 0 || stops[stops.length - 1].position !== 1) {
        throw new RangeError("Slider profiles must span [0, 1]");
    }

    for (let index = 0; index < stops.length; index++) {
        const stop = stops[index];

        if (
            !Number.isFinite(stop.position) ||
            stop.position < 0 ||
            stop.position > 1 ||
            (index > 0 && stop.position < stops[index - 1].position) ||
            !isValidSkinColour(stop.colour)
        ) {
            throw new RangeError("Slider profiles require ordered stops and finite RGB/alpha colours");
        }
    }
}
