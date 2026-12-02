import type { SkinContext } from "../skinning/SkinComponent";

export type OffscreenCanvasSurface = HTMLCanvasElement | OffscreenCanvas;

export interface Offscreen2DSurface {
    readonly canvas: OffscreenCanvasSurface;
    readonly context: SkinContext;
}

/** Creates an offscreen 2D surface via OffscreenCanvas, falling back to an element canvas. */
export function createOffscreenSurface(ctx: SkinContext, width = 0, height = 0): Offscreen2DSurface | null {
    if (typeof OffscreenCanvas !== "undefined") {
        const offscreen = new OffscreenCanvas(width, height);
        const context = offscreen.getContext("2d") as SkinContext | null;
        if (context) return { canvas: offscreen, context };
        releaseOffscreenCanvas(offscreen);
    }

    const doc = "ownerDocument" in ctx.canvas ? ctx.canvas.ownerDocument : null;
    const element = doc?.createElement("canvas");
    if (!element) return null;

    resizeOffscreenCanvas(element, width, height);
    const context = element.getContext("2d") as SkinContext | null;
    if (context) return { canvas: element, context };
    releaseOffscreenCanvas(element);

    return null;
}

/** Avoids briefly allocating old-height × new-width when both axes change. */
export function resizeOffscreenCanvas(canvas: OffscreenCanvasSurface, width: number, height: number): void {
    if (canvas.width !== width && canvas.height !== height) canvas.width = 0;
    if (canvas.height !== height) canvas.height = height;
    if (canvas.width !== width) canvas.width = width;
}

/** Clearing references alone leaves backing storage alive until browser GC. */
export function releaseOffscreenCanvas(canvas: OffscreenCanvasSurface): void {
    canvas.width = 0;
    canvas.height = 0;
}
