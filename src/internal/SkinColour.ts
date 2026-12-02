import type { SkinColour } from "../skinning/SkinComponent";

export function isValidSkinColour(colour: SkinColour): boolean {
    const { red, green, blue, alpha } = colour;

    return (
        Number.isFinite(red) &&
        red >= 0 &&
        red <= 255 &&
        Number.isFinite(green) &&
        green >= 0 &&
        green <= 255 &&
        Number.isFinite(blue) &&
        blue >= 0 &&
        blue <= 255 &&
        Number.isFinite(alpha) &&
        alpha >= 0 &&
        alpha <= 1
    );
}

export function snapshotColour(colour: SkinColour): Readonly<SkinColour> {
    if (!isValidSkinColour(colour)) {
        throw new RangeError("Skin colours require RGB channels in [0, 255] and alpha in [0, 1]");
    }

    return Object.freeze({ red: colour.red, green: colour.green, blue: colour.blue, alpha: colour.alpha });
}
