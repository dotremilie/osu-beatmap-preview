import ArgonSkin from "../skinning/ArgonSkin";
import type Skin from "../skinning/Skin";
import { Circle, Slider, Spinner, StandardHitObject } from "osu-standard-stable";
import { ModBitwise } from "osu-classes";
import { assertPreparedBeatmap, PreparedBeatmap } from "../loaders/PreparedBeatmap";
import { getStandardComboColors } from "../utils/StandardComboColors";
import { DrawableCircle } from "../drawables/standard/DrawableCircle";
import { DrawableSlider } from "../drawables/standard/DrawableSlider";
import { DrawableSpinner } from "../drawables/standard/DrawableSpinner";
import { DrawableStandardHitObject } from "../drawables/standard/DrawableStandardHitObject";
import { DrawableTimelineHitObject } from "../drawables/standard/DrawableTimelineHitObject";
import SliderPathBuffer from "../drawables/standard/SliderPathBuffer";

export function createPlayfieldObjects(
    prepared: PreparedBeatmap,
    pathBuffer: SliderPathBuffer,
    skin: Skin = new ArgonSkin()
): DrawableStandardHitObject<StandardHitObject>[] {
    assertPreparedBeatmap(prepared);
    const components = skin.components;
    const colors = getStandardComboColors(prepared.beatmap, skin.comboColours);
    const hidden = prepared.beatmap.mods.has(ModBitwise.Hidden);

    return prepared.beatmap.hitObjects.flatMap<DrawableStandardHitObject<StandardHitObject>>((object) => {
        const color = colors[object.comboIndexWithOffsets % colors.length];
        if (object instanceof Spinner) return [new DrawableSpinner(object, hidden, components.spinner)];
        if (object instanceof Slider) return [new DrawableSlider(object, color, hidden, pathBuffer, components)];
        if (object instanceof Circle) return [new DrawableCircle(object, color, hidden, components.hitCircle, components.approachCircle)];

        return [];
    });
}

export function createTimelineEntries(
    prepared: PreparedBeatmap,
    pathBuffer: SliderPathBuffer,
    skin: Skin = new ArgonSkin()
): DrawableTimelineHitObject[] {
    assertPreparedBeatmap(prepared);
    const components = skin.components;
    const colors = getStandardComboColors(prepared.beatmap, skin.comboColours);

    return prepared.beatmap.hitObjects.map(
        (object) =>
            new DrawableTimelineHitObject(
                object,
                colors[object.comboIndexWithOffsets % colors.length],
                prepared.clockRate,
                pathBuffer,
                components
            )
    );
}
