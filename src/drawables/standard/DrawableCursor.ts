import { drawSkinComponent } from "../../internal/DrawSkinComponent";
import type { CursorState } from "../../internal/autoplay/StandardReplay";
import type { TrailSample } from "../../internal/autoplay/StandardCursor";
import type { SkinComponents } from "../../skinning/Skin";
import ArgonSkin from "../../skinning/ArgonSkin";

export default class DrawableCursor {
    constructor(private readonly components: SkinComponents = new ArgonSkin().components) {}
    draw(ctx: CanvasRenderingContext2D, cursor: CursorState, trail: readonly TrailSample[], time = 0): void {
        if (trail.length) drawSkinComponent(ctx, this.components.cursorTrail, { samples: trail }, time);
        drawSkinComponent(ctx, this.components.cursor, cursor, time);
    }
}
