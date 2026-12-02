import type { Color4 } from "osu-classes";

export function drawTimelineMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: Color4,
    lineWidth: number
): void {
    ctx.strokeStyle = `rgb(${color.red},${color.green},${color.blue})`;
    ctx.fillStyle = `rgb(${color.red / 4},${color.green / 4},${color.blue / 4})`;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
}
