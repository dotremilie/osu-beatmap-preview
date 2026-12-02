import { Spinner } from "osu-standard-stable";
import { DrawableStandardHitObject } from "./DrawableStandardHitObject";
import ArgonSpinner from "../../skinning/argon/ArgonSpinner";
import type { SkinComponent, SpinnerInput } from "../../skinning/SkinComponent";
import { hitObjectInput } from "../../internal/SkinInputs";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";

const white = { red: 255, green: 255, blue: 255, alpha: 1 };
export class DrawableSpinner extends DrawableStandardHitObject<Spinner> {
    constructor(
        hitObject: Spinner,
        hidden = false,
        private readonly component: SkinComponent<SpinnerInput> | null = new ArgonSpinner()
    ) {
        super(hitObject, hidden);
        this.HIT_DURATION = hidden ? Math.max(240, hitObject.timePreempt * 0.3) : 240;
    }

    private get input(): SpinnerInput {
        return { ...hitObjectInput(this.hitObject, white, this.hidden), spinsRequired: this.hitObject.spinsRequired };
    }

    draw(ctx: CanvasRenderingContext2D, time: number): void {
        if (!this.component) return;
        drawSkinComponent(ctx, this.component, this.input, time);
    }
}
