import type { SkinContext, SkinComponent, FollowPointInput } from "../SkinComponent";

export interface FollowPointVisual {
    x: number;
    y: number;
    rotationRadians: number;
    scale: number;
    opacity: number;
}

const CHEVRON_OUTLINE =
    "M285.476 272.971L91.132 467.314c-9.373 9.373-24.569 9.373-33.941 0l-22.667-22.667c-9.357-9.357-9.375-24.522-.04-33.901L188.505 256 34.484 101.255c-9.335-9.379-9.317-24.544.04-33.901l22.667-22.667c9.373-9.373 24.569-9.373 33.941 0L285.475 239.03c9.373 9.372 9.373 24.568.001 33.941z";
// SpriteIcon fits the cropped glyph texture, rather than the padded SVG view box.
const CHEVRON_BOUNDS = { x: 27.49, y: 37.657, width: 265.016, height: 436.687 };
const CHEVRON_COLOURS = ["#FC618F", "#BB1A41"];
// SRGBColour multiplies the parent colours by Gray(0.2) in linear light, which
// rounds to #320D18 -> #230106 in sRGB. Painting those at full alpha leaves a
// near-black glyph on a transparent canvas, where "lighter" has nothing to add
// to. The 0.2 dimming is applied through alpha instead: the colours below are
// those sRGB bytes divided by 0.2, so additive output on opaque pixels matches.
const TRAILING_CHEVRON_COLOURS = ["#FA4178", "#AF051E"];
const TRAILING_CHEVRON_ALPHA = 0.2;

/** A single timed Argon follow point, drawn directly from its immutable geometry. */
export default class ArgonFollowPoint implements SkinComponent<FollowPointInput> {
    private static outline?: Path2D;

    public draw(ctx: SkinContext, input: FollowPointInput, time: number): void {
        const point: FollowPointVisual = { x: 0, y: 0, rotationRadians: 0, scale: 1, opacity: 0 };
        if (!evaluateArgonFollowPoint(input, time, point)) return;
        ArgonFollowPoint.outline ??= new Path2D(CHEVRON_OUTLINE);
        ctx.save();

        try {
            ctx.translate(point.x, point.y);
            ctx.rotate(point.rotationRadians);
            ctx.scale(point.scale, point.scale);
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha *= point.opacity;
            ctx.shadowBlur = 0;
            // Centre the 12x8 composite; fit each cropped glyph into its 8x8 box.
            ctx.translate(-6, -4);
            this.chevron(ctx, 0, true);
            this.chevron(ctx, 4, false);
        } finally {
            ctx.restore();
        }
    }

    private chevron(ctx: SkinContext, offset: number, dimmed: boolean): void {
        ctx.save();

        try {
            if (dimmed) ctx.globalAlpha *= TRAILING_CHEVRON_ALPHA;
            const scale = 8 / CHEVRON_BOUNDS.height;
            ctx.translate(offset + (8 - CHEVRON_BOUNDS.width * scale) / 2, 0);
            ctx.scale(scale, scale);
            ctx.translate(-CHEVRON_BOUNDS.x, -CHEVRON_BOUNDS.y);
            const gradient = ctx.createLinearGradient(0, CHEVRON_BOUNDS.y, 0, CHEVRON_BOUNDS.y + CHEVRON_BOUNDS.height);
            const colours = dimmed ? TRAILING_CHEVRON_COLOURS : CHEVRON_COLOURS;
            gradient.addColorStop(0, colours[0]);
            gradient.addColorStop(1, colours[1]);
            ctx.fillStyle = gradient;
            ctx.fill(ArgonFollowPoint.outline!);
        } finally {
            ctx.restore();
        }
    }
}

export function evaluateArgonFollowPoint(point: FollowPointInput, beatmapTimeMs: number, state: FollowPointVisual): boolean {
    if (!Number.isFinite(beatmapTimeMs) || beatmapTimeMs <= point.fadeInTimeMs || beatmapTimeMs >= point.fadeOutTimeMs + 400) return false;
    const entrance = Math.min(1, (beatmapTimeMs - point.fadeInTimeMs) / 400);
    const easedEntrance = 1 - (1 - entrance) * (1 - entrance);
    const fadeOutProgress = Math.max(0, (beatmapTimeMs - point.fadeOutTimeMs) / 400);
    const peakOpacity = Math.min(1, (point.fadeOutTimeMs - point.fadeInTimeMs) / 400);
    state.x = point.startX + (point.endX - point.startX) * easedEntrance;
    state.y = point.startY + (point.endY - point.startY) * easedEntrance;
    state.scale = point.scale * (1.5 - 0.5 * easedEntrance);
    state.rotationRadians = point.rotationRadians;
    state.opacity = beatmapTimeMs < point.fadeOutTimeMs ? entrance : peakOpacity * (1 - fadeOutProgress);

    return state.opacity > 0;
}
