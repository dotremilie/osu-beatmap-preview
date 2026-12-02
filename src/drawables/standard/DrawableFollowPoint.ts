import Drawable from "../Drawable";
import type { FollowPoint } from "../../internal/followpoints/FollowPoint";
import type { SkinComponent, FollowPointInput } from "../../skinning/SkinComponent";
import ArgonFollowPoint from "../../skinning/argon/ArgonFollowPoint";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";

export default class DrawableFollowPoint extends Drawable {
    constructor(
        public readonly point: FollowPoint,
        private readonly component: SkinComponent<FollowPointInput> | null = new ArgonFollowPoint()
    ) {
        super();
    }

    override draw(ctx: CanvasRenderingContext2D, time: number): void {
        if (!this.component) return;
        drawSkinComponent(ctx, this.component, this.point, time);
    }
}
