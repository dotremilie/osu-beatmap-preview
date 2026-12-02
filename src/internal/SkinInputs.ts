import type { StandardHitObject } from "osu-standard-stable";
import type { SkinColour, HitObjectInput } from "../skinning/SkinComponent";

export function hitObjectInput(object: StandardHitObject, colour: SkinColour, hidden: boolean): HitObjectInput {
    return {
        position: object.stackedStartPosition,
        radius: object.radius,
        colour,
        hidden,
        startTime: object.startTime,
        endTime: "endTime" in object && typeof object.endTime === "number" ? object.endTime : object.startTime,
        timePreempt: object.timePreempt,
        timeFadeIn: object.timeFadeIn,
    };
}
