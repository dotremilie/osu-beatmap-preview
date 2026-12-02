import { getPathDrawRegion, getVertexBounds } from "../../internal/SliderPathGeometry";
import type { VertexBounds } from "../../internal/SliderPathGeometry";
import ArgonSliderBody from "../../skinning/argon/ArgonSliderBody";
import { validateSliderBodyStyle } from "../../internal/SliderBodyStyle";
import { drawSkinComponent } from "../../internal/DrawSkinComponent";
import { fitRasterSize } from "../../internal/SliderRasterSize";
import type { SliderBodyComponent } from "../../skinning/SkinComponent";
import type { Color4, SliderPath, Vector2 } from "osu-classes";
import SliderPathBuffer from "./SliderPathBuffer";

export interface PathGeometry {
    vertexBounds: VertexBounds;
    pathInvalidationId: object | number;
}

/** Draws the static geometry and colours of a slider path. */
export class DrawableSliderPath {
    static readonly ARGON_PRO_BODY_ALPHA = ArgonSliderBody.BODY_ALPHA;
    private defaultPoints?: readonly Vector2[];
    private defaultBounds?: VertexBounds;

    constructor(
        public readonly path: SliderPath,
        public accentColor: Color4 | undefined,
        public borderColor: Color4,
        public bodyAlpha = DrawableSliderPath.ARGON_PRO_BODY_ALPHA,
        private readonly pathBuffer = new SliderPathBuffer(),
        private readonly component: SliderBodyComponent | null = new ArgonSliderBody()
    ) {}

    draw(
        ctx: CanvasRenderingContext2D,
        position: Vector2,
        radius: number,
        opacity: number,
        points: readonly Vector2[] = this.path.path,
        geometry?: PathGeometry
    ): void {
        if (!Number.isFinite(opacity) || opacity <= 0 || !this.component) return;
        const clampedOpacity = Math.min(1, opacity);

        // Prepared hitobject paths are read-only. Timeline projections supply their
        // changing length explicitly; other mutable point arrays use the scan fallback.
        if (!geometry && points === this.path.path) {
            if (this.defaultPoints !== points) {
                this.defaultPoints = points;
                this.defaultBounds = getVertexBounds(points);
            }

            geometry = { vertexBounds: this.defaultBounds!, pathInvalidationId: points };
        }

        const style = this.component.getStyle(radius, this.borderColor, { bodyColour: this.accentColor, bodyAlpha: this.bodyAlpha });
        validateSliderBodyStyle(style);
        const padding = style.padding;
        const region = getPathDrawRegion(ctx, position, points, padding, geometry?.vertexBounds);
        if (!region) return;
        const { offsetX: x, offsetY: y } = region;
        let { pixelWidth, pixelHeight } = region;

        // Shaded bodies declare maxRasterPixels to share the per-renderer pixel budget across visible paths;
        // procedural bodies like Argon keep full backing resolution and rely on SliderPathBuffer eviction.
        if (style.maxRasterPixels !== undefined) {
            const pixelBudget = Math.min(style.maxRasterPixels, this.pathBuffer.entryPixelBudget);

            if (pixelWidth * pixelHeight > pixelBudget) {
                ({ pixelWidth, pixelHeight } = fitRasterSize(pixelWidth, pixelHeight, pixelBudget));
            }
        }

        const rasterOpacity = this.component.rasterizeOpacity ? clampedOpacity : 1;
        const appearance = { x, y, radius: style.radius, opacity: rasterOpacity, profile: style.profile };
        this.pathBuffer.draw(
            ctx,
            this,
            {
                width: region.width,
                height: region.height,
                pixelWidth,
                pixelHeight,
                appearance,
                points,
                pathInvalidationId: geometry?.pathInvalidationId,
            },
            (bufferContext) => {
                drawSkinComponent(bufferContext, this.component, { points, position: { x, y }, style, bodyAlpha: 1, opacity: rasterOpacity });
            },
            (buffer) => {
                ctx.save();

                try {
                    ctx.globalAlpha *= this.component!.rasterizeOpacity ? 1 : clampedOpacity;
                    ctx.drawImage(buffer, region.x, region.y, region.width, region.height);
                } finally {
                    ctx.restore();
                }
            }
        );
    }
}
