import type { SkinColour } from "../skinning/SkinComponent";
import { isValidSkinColour } from "../internal/SkinColour";
import { Color4 } from "osu-classes";
import { StandardBeatmap } from "osu-standard-stable";

function normalizeChannel(value: number): number {
    return Number.isFinite(value) ? Math.max(0, Math.min(255, value)) : 0;
}

function normalizeAlpha(alpha: number): number {
    if (!Number.isFinite(alpha)) return 1;
    // osu-parsers decodes 4-channel .osu [Colours] entries with alpha in [0, 255].
    const normalized = alpha > 1 ? alpha / 255 : alpha;

    return Math.max(0, Math.min(1, normalized));
}

export function getStandardComboColors(beatmap: Readonly<StandardBeatmap>, skinColours: readonly SkinColour[] = []): Color4[] {
    const comboColors = beatmap.colors.comboColors;

    if (!comboColors?.length) {
        if (skinColours.length) return skinColours.map((colour) => new Color4(colour.red, colour.green, colour.blue, colour.alpha));

        return [new Color4(0, 202, 0), new Color4(18, 124, 255), new Color4(242, 24, 57), new Color4(255, 192, 0)];
    }

    if (comboColors.every(isValidSkinColour)) return comboColors;

    return comboColors.map(
        (colour) =>
            new Color4(
                normalizeChannel(colour.red),
                normalizeChannel(colour.green),
                normalizeChannel(colour.blue),
                normalizeAlpha(colour.alpha)
            )
    );
}
