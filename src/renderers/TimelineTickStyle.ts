import { TimelineTick } from "../utils/TimelineBeatGrid";

const TICK_COLORS: Readonly<Record<number, string>> = {
    1: "#ffffff",
    2: "#ed1121",
    3: "#8866ee",
    4: "#66ccff",
    5: "#b3d944",
    6: "#eeaa00",
    7: "#b3d944",
    8: "#ffcc22",
    9: "#b3d944",
    12: "#cc6600",
    16: "#6644cc",
};

function getTickHeightRatio(tick: TimelineTick): number {
    if (tick.kind === "bar") return 1;
    if (tick.divisor === 1 || tick.divisor === 2) return 0.9;
    if (tick.divisor === 3 || tick.divisor === 4) return 0.8;
    if (tick.divisor === 6 || tick.divisor === 8) return 0.7;

    return 0.6;
}

/** Combines osu!lazer's divisor colors with a compact, bottom-aligned ruler. */
export function getTimelineTickStyle(tick: TimelineTick) {
    return {
        color: TICK_COLORS[tick.divisor] ?? "#ff0000",
        width: tick.kind === "bar" ? 2 : 1,
        height: 10 * getTickHeightRatio(tick),
    };
}
