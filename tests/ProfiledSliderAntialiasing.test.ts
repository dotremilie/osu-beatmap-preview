import { describe, expect, it } from "vitest";
import { rasterizeProfiledSliderPath } from "../src/internal/ProfiledSliderPathPainter";
import type { SkinColour, SkinPoint, SliderBodyColourStop } from "../src";

const white: SkinColour = { red: 255, green: 255, blue: 255, alpha: 1 };
const solid: readonly SliderBodyColourStop[] = [
    { position: 0, colour: white },
    { position: 1, colour: white },
];

function render(
    profile = solid,
    radius = 4,
    scaleX = 1,
    scaleY = scaleX,
    points: readonly SkinPoint[] = [
        { x: -24, y: 0 },
        { x: 24, y: 0 },
    ]
) {
    const width = 128;
    const height = 128;
    const pixels = new Uint8ClampedArray(width * height * 4);
    const ctx = {
        canvas: { width, height },
        getTransform: () => ({ a: scaleX, d: scaleY }),
        createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
        putImageData(image: ImageData, x: number, y: number, _dx: number, _dy: number, tileWidth: number, tileHeight: number) {
            for (let row = 0; row < tileHeight; row++) {
                pixels.set(image.data.subarray(row * image.width * 4, (row * image.width + tileWidth) * 4), ((y + row) * width + x) * 4);
            }
        },
    } as unknown as CanvasRenderingContext2D;
    rasterizeProfiledSliderPath(ctx, { points, position: { x: 32, y: 32.25 }, style: { radius, padding: radius + 2, profile }, bodyAlpha: 1 });

    return { pixels, pixel: (x: number, y: number) => Array.from(pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 4)) };
}

describe("shaded slider antialiasing", () => {
    it.each([0.5, 1, 2])("uses backing-pixel coverage at scale %s", (scale) => {
        const { pixel } = render(solid, 4, scale);
        const edge = (32.25 - 4) * scale;
        const row = Math.floor(edge);
        expect(pixel(32 * scale, row)[3]).toBe(Math.round(255 * (1 - (edge - row))));
        expect(pixel(32 * scale, row - 1)[3]).toBe(0);
        expect(pixel(32 * scale, row + 1)).toEqual([255, 255, 255, 255]);
    });

    it("keeps the coverage width independent of radius and nonuniform backing scale", () => {
        for (const radius of [4, 16]) {
            const { pixel } = render(solid, radius, 2, 0.5);
            expect(pixel(64, Math.floor((32.25 - radius) * 0.5))[3]).toBeCloseTo(223, 0);
        }
    });

    it("filters internal border transitions in premultiplied colour", () => {
        const blue = { red: 0, green: 0, blue: 255, alpha: 1 };
        const red = { red: 255, green: 0, blue: 0, alpha: 0.25 };
        const profile = [
            { position: 0, colour: blue },
            { position: 0.5, colour: blue },
            { position: 0.5, colour: red },
            { position: 1, colour: red },
        ];
        const mixed = render(profile).pixel(32, 30);
        for (const [index, expected] of [109, 0, 146, 112].entries()) expect(mixed[index]).toBeCloseTo(expected, 0);
        expect(render(profile).pixel(32, 32)).toEqual([255, 0, 0, 64]);
    });

    it("avoids colour fringes from transparent profile bands", () => {
        const transparentBlue = { red: 0, green: 0, blue: 255, alpha: 0 };
        const red = { red: 255, green: 0, blue: 0, alpha: 1 };
        const profile = [
            { position: 0, colour: transparentBlue },
            { position: 0.5, colour: transparentBlue },
            { position: 0.5, colour: red },
            { position: 1, colour: red },
        ];
        expect(render(profile).pixel(32, 30)).toEqual([255, 0, 0, 191]);
    });

    it("smooths diagonal caps and keeps retraced geometry identical", () => {
        const points = [
            { x: -16, y: -12 },
            { x: 16, y: 12 },
        ];
        const normal = render(solid, 4, 1, 1, points);
        const retraced = render(solid, 4, 1, 1, [...points, points[0], points[0]]);
        expect(retraced.pixels).toEqual(normal.pixels);
        const partialAlpha = normal.pixels.filter((value, index) => index % 4 === 3 && value > 0 && value < 255);
        expect(partialAlpha.length).toBeGreaterThan(50);
        expect(normal.pixel(32, 32)).toEqual([255, 255, 255, 255]);
    });
});
