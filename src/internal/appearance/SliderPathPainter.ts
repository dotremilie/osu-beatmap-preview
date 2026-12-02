import type { SkinPoint } from "../../skinning/SkinComponent";
import type { PathBufferContext } from "../../drawables/standard/SliderPathBuffer";

class SliderPathPainter {
    public draw(
        bufferContext: PathBufferContext,
        points: readonly SkinPoint[],
        x: number,
        y: number,
        pathRadius: number,
        innerPathRadius: number,
        borderStyle: string,
        bodyStyle: string
    ): void {
        if (!Number.isFinite(pathRadius) || pathRadius <= 0) return;
        bufferContext.save();

        try {
            bufferContext.lineJoin = "round";
            bufferContext.lineCap = "round";

            this.tracePath(bufferContext, points, x, y);
            bufferContext.lineWidth = pathRadius;
            bufferContext.strokeStyle = borderStyle;
            bufferContext.stroke();

            if (Number.isFinite(innerPathRadius) && innerPathRadius > 0) {
                // Remove the opaque centre of the border before adding the translucent
                // body. Doing this on a buffer preserves anything already on the main canvas.
                bufferContext.globalCompositeOperation = "destination-out";
                this.tracePath(bufferContext, points, x, y);
                bufferContext.lineWidth = innerPathRadius;
                bufferContext.strokeStyle = "rgba(0,0,0,1)";
                bufferContext.stroke();

                bufferContext.globalCompositeOperation = "source-over";
                this.tracePath(bufferContext, points, x, y);
                bufferContext.lineWidth = innerPathRadius;
                bufferContext.strokeStyle = bodyStyle;
                bufferContext.stroke();
            }
        } finally {
            bufferContext.restore();
        }
    }

    private tracePath(ctx: PathBufferContext, points: readonly SkinPoint[], x: number, y: number): void {
        ctx.beginPath();
        ctx.moveTo(x, y);

        for (const point of points) {
            ctx.lineTo(x + point.x, y + point.y);
        }
    }
}

export default new SliderPathPainter();
