import { DrawableCircle } from "./DrawableCircle";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";

export class DrawableApproachCircle {
    constructor(public readonly drawableCircle: DrawableCircle) {}
    draw(ctx: CanvasRenderingContext2D, time: number): void {
        const circle = this.drawableCircle;
        if (!circle.approachComponent) return;
        drawSkinComponent(ctx, circle.approachComponent, circle.input, time);
    }
}
