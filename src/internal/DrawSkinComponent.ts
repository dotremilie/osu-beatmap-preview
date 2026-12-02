import type { SkinContext } from "../skinning/SkinComponent";

export function drawSkinComponent<T, TTime extends [] | [number]>(
    ctx: SkinContext,
    component: { draw(ctx: SkinContext, input: T, ...time: TTime): void } | null,
    input: T,
    ...time: TTime
): void {
    if (!component) return;
    ctx.save();

    try {
        component.draw(ctx, input, ...time);
    } finally {
        ctx.restore();
    }
}
