import { Circle } from "osu-standard-stable";
import { Color4, Vector2 } from "osu-classes";
import { DrawableStandardHitObject } from "./DrawableStandardHitObject";
import { DrawableApproachCircle } from "./DrawableApproachCircle";
import ArgonHitCircle from "../../skinning/argon/ArgonHitCircle";
import ArgonApproachCircle from "../../skinning/argon/ArgonApproachCircle";
import type { CircleInput, SkinComponent } from "../../skinning/SkinComponent";
import { hitObjectInput } from "../../internal/SkinInputs";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";

export class DrawableCircle extends DrawableStandardHitObject<Circle> {
    public readonly approachCircle: DrawableApproachCircle;
    constructor(
        hitObject: Circle,
        public color: Color4,
        hidden = false,
        public readonly component: SkinComponent<CircleInput> | null = new ArgonHitCircle(),
        public readonly approachComponent: SkinComponent<CircleInput> | null = new ArgonApproachCircle()
    ) {
        super(hitObject, hidden);
        this.approachCircle = new DrawableApproachCircle(this);
    }

    public get input(): CircleInput {
        return { ...hitObjectInput(this.hitObject, this.color, this.hidden), comboNumber: String(this.hitObject.currentComboIndex + 1) };
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        if (!this.component) return;
        drawSkinComponent(ctx, this.component, this.input, time);
    }

    drawAt(ctx: CanvasRenderingContext2D, position: Vector2, radius: number, opacity = 1, showCombo = true): void {
        if (!this.component) return;
        const input = this.input;
        drawSkinComponent(
            ctx,
            this.component,
            { ...input, position, radius, static: true, opacity, comboNumber: showCombo ? input.comboNumber : undefined },
            0
        );
    }
}
