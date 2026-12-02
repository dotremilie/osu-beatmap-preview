import type { SkinColour, SkinContext, SliderBodyColourStop, SliderPathInput } from "../skinning/SkinComponent";
import { createOffscreenSurface, releaseOffscreenCanvas } from "./OffscreenSurface";
import { validateSliderBodyStyle } from "./SliderBodyStyle";
import { getPathDrawRegion } from "./SliderPathGeometry";
import { fitRasterSize } from "./SliderRasterSize";

const TILE_SIZE = 32;
const LOOKUP_SIZE = 4096;

/** Direct interpolation in sRGB channel values, including hard transitions at duplicate stops. */
export function sampleSliderProfile(profile: readonly SliderBodyColourStop[], position: number): SkinColour {
    for (let index = 1; index < profile.length; index++) {
        const right = profile[index];
        if (position > right.position) continue;
        const left = profile[index - 1];
        const progress = right.position === left.position ? 1 : Math.max(0, (position - left.position) / (right.position - left.position));

        return {
            red: left.colour.red + (right.colour.red - left.colour.red) * progress,
            green: left.colour.green + (right.colour.green - left.colour.green) * progress,
            blue: left.colour.blue + (right.colour.blue - left.colour.blue) * progress,
            alpha: left.colour.alpha + (right.colour.alpha - left.colour.alpha) * progress,
        };
    }

    return profile[profile.length - 1].colour;
}

interface Segment {
    x: number;
    y: number;
    dx: number;
    dy: number;
    inverseLength: number;
    left: number;
    top: number;
    right: number;
    bottom: number;
}

interface Tile {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface ProfileLookup {
    readonly colours: Uint8ClampedArray;
    readonly integral: Float64Array;
    readonly transitions: readonly number[];
    readonly centre: Float64Array;
}

interface TileBuffer {
    readonly image: ImageData;
    readonly distances: Float32Array;
    readonly footprints: Float32Array;
    readonly colour: Float64Array;
}

/** Composite once through Canvas so the caller's transform, clip and blending all apply. */
export function paintProfiledSliderPath(ctx: SkinContext, input: SliderPathInput): void {
    validateSliderBodyStyle(input.style);
    if (!input.points.length || !Number.isFinite(input.bodyAlpha) || input.bodyAlpha <= 0) return;
    const region = getPathDrawRegion(ctx, input.position, input.points, input.style.padding);
    if (!region) return;
    const transform = ctx.getTransform();
    // Avoid adding a backing row/column solely from floating-point roundoff
    // when this painter runs inside an already-sized slider cache surface.
    const { pixelWidth, pixelHeight } = fitRasterSize(
        Math.max(1, Math.ceil(region.width * Math.hypot(transform.a, transform.b) - 1e-7)),
        Math.max(1, Math.ceil(region.height * Math.hypot(transform.c, transform.d) - 1e-7)),
        input.style.maxRasterPixels ?? 16 * 1024 * 1024
    );
    const surface = createOffscreenSurface(ctx, pixelWidth, pixelHeight);
    if (!surface) throw new Error("Shaded slider painting requires an offscreen 2D canvas");

    try {
        surface.context.setTransform(pixelWidth / region.width, 0, 0, pixelHeight / region.height, 0, 0);
        rasterizeProfiledSliderPath(surface.context, { ...input, position: { x: region.offsetX, y: region.offsetY } });
        ctx.drawImage(surface.canvas, region.x, region.y, region.width, region.height);
    } finally {
        releaseOffscreenCanvas(surface.canvas);
    }
}

/** Raster target is axis-aligned; shade the closest centreline once, including crossings. */
export function rasterizeProfiledSliderPath(ctx: SkinContext, input: SliderPathInput): void {
    validateSliderBodyStyle(input.style);
    if (!input.points.length || !Number.isFinite(input.bodyAlpha) || input.bodyAlpha <= 0) return;
    const transform = ctx.getTransform();
    const scaleX = Math.abs(transform.a);
    const scaleY = Math.abs(transform.d);
    if (!Number.isFinite(scaleX) || scaleX <= 0 || !Number.isFinite(scaleY) || scaleY <= 0) return;
    const { width, height } = ctx.canvas;
    const columns = Math.ceil(width / TILE_SIZE);
    const bins = binSegments(input, scaleX, scaleY, width, height);
    const profile = createProfileLookup(input.style.profile);
    const buffer: TileBuffer = {
        image: ctx.createImageData(TILE_SIZE, TILE_SIZE),
        distances: new Float32Array(TILE_SIZE * TILE_SIZE),
        footprints: new Float32Array(TILE_SIZE * TILE_SIZE),
        colour: new Float64Array(4),
    };
    const fringe = Math.max(1 / scaleX, 1 / scaleY);

    for (const [key, segments] of bins) {
        const x = (key % columns) * TILE_SIZE;
        const y = Math.floor(key / columns) * TILE_SIZE;
        const tile = { x, y, width: Math.min(TILE_SIZE, width - x), height: Math.min(TILE_SIZE, height - y) };
        fillTileDistances(segments, tile, scaleX, scaleY, buffer);
        shadeTile(buffer, tile, profile, input, fringe);
        // putImageData works in backing pixels, independent of the context transform.
        ctx.putImageData(buffer.image, tile.x, tile.y, 0, 0, tile.width, tile.height);
    }
}

function binSegments(input: SliderPathInput, scaleX: number, scaleY: number, width: number, height: number): Map<number, Segment[]> {
    const { points, position, style } = input;
    const columns = Math.ceil(width / TILE_SIZE);
    const bins = new Map<number, Segment[]>();
    const margin = style.radius + Math.max(1 / scaleX, 1 / scaleY);

    for (let index = 0; index < Math.max(1, points.length - 1); index++) {
        const from = points[index];
        const to = points[Math.min(index + 1, points.length - 1)];
        const x = from.x + position.x;
        const y = from.y + position.y;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = dx * dx + dy * dy;
        const segment: Segment = {
            x,
            y,
            dx,
            dy,
            inverseLength: length > 0 ? 1 / length : 0,
            left: Math.max(0, Math.floor((Math.min(x, x + dx) - margin) * scaleX)),
            top: Math.max(0, Math.floor((Math.min(y, y + dy) - margin) * scaleY)),
            right: Math.min(width - 1, Math.ceil((Math.max(x, x + dx) + margin) * scaleX)),
            bottom: Math.min(height - 1, Math.ceil((Math.max(y, y + dy) + margin) * scaleY)),
        };
        if (segment.left > segment.right || segment.top > segment.bottom) continue;

        for (let row = Math.floor(segment.top / TILE_SIZE); row <= Math.floor(segment.bottom / TILE_SIZE); row++) {
            for (let column = Math.floor(segment.left / TILE_SIZE); column <= Math.floor(segment.right / TILE_SIZE); column++) {
                const key = row * columns + column;
                const bin = bins.get(key);
                if (bin) bin.push(segment);
                else bins.set(key, [segment]);
            }
        }
    }

    return bins;
}

function createProfileLookup(stops: readonly SliderBodyColourStop[]): ProfileLookup {
    // Integrate premultiplied colour so a pixel can average its full profile
    // footprint, including hard border transitions and the transparent exterior.
    const integral = new Float64Array(LOOKUP_SIZE * 4);
    const colours = new Uint8ClampedArray(LOOKUP_SIZE * 4);
    const transitions = [0];

    for (let index = 1; index < stops.length; index++) {
        const before = stops[index - 1];
        const after = stops[index];
        if (before.position === after.position) transitions.push(after.position);
    }

    const previousSample = new Float64Array(4);
    const premultipliedSample = new Float64Array(4);

    for (let index = 0; index < LOOKUP_SIZE; index++) {
        const progress = index / (LOOKUP_SIZE - 1);
        const colour = sampleSliderProfile(stops, progress);
        colours[index * 4] = colour.red;
        colours[index * 4 + 1] = colour.green;
        colours[index * 4 + 2] = colour.blue;
        colours[index * 4 + 3] = colour.alpha * 255;
        premultipliedSample[0] = colour.red * colour.alpha;
        premultipliedSample[1] = colour.green * colour.alpha;
        premultipliedSample[2] = colour.blue * colour.alpha;
        premultipliedSample[3] = colour.alpha;

        for (let channel = 0; channel < 4; channel++) {
            if (index > 0) {
                integral[index * 4 + channel] =
                    integral[(index - 1) * 4 + channel] + (previousSample[channel] + premultipliedSample[channel]) / 2;
            }

            previousSample[channel] = premultipliedSample[channel];
        }
    }

    // The final sample is the centre colour, extended beyond the profile's end.
    return { colours, integral, transitions, centre: previousSample };
}

function fillTileDistances(segments: readonly Segment[], tile: Tile, scaleX: number, scaleY: number, buffer: TileBuffer): void {
    const { distances, footprints } = buffer;
    const { x: tileX, y: tileY, width: tileWidth, height: tileHeight } = tile;
    const pixelWidth = 1 / scaleX;
    const pixelHeight = 1 / scaleY;
    distances.fill(Infinity);

    for (const segment of segments) {
        const left = Math.max(tileX, segment.left);
        const top = Math.max(tileY, segment.top);
        const right = Math.min(tileX + tileWidth - 1, segment.right);
        const bottom = Math.min(tileY + tileHeight - 1, segment.bottom);

        for (let py = top; py <= bottom; py++) {
            const y = (py + 0.5) / scaleY - segment.y;
            let offset = (py - tileY) * TILE_SIZE + left - tileX;

            for (let px = left; px <= right; px++, offset++) {
                const x = (px + 0.5) / scaleX - segment.x;
                const progress = Math.max(0, Math.min(1, (x * segment.dx + y * segment.dy) * segment.inverseLength));
                const deltaX = x - segment.dx * progress;
                const deltaY = y - segment.dy * progress;
                const distance = deltaX * deltaX + deltaY * deltaY;

                if (distance < distances[offset]) {
                    distances[offset] = distance;
                    // Projection of one backing pixel onto the distance normal.
                    // Divide by distance below, once the nearest segment is known.
                    footprints[offset] = Math.abs(deltaX) * pixelWidth + Math.abs(deltaY) * pixelHeight;
                }
            }
        }
    }
}

function shadeTile(buffer: TileBuffer, tile: Tile, profile: ProfileLookup, input: SliderPathInput, fringe: number): void {
    const {
        distances,
        footprints,
        colour: sample,
        image: { data: pixels },
    } = buffer;
    const { width: tileWidth, height: tileHeight } = tile;
    const radius = input.style.radius;
    pixels.fill(0);

    for (let py = 0; py < tileHeight; py++) {
        for (let px = 0; px < tileWidth; px++) {
            const offset = py * TILE_SIZE + px;
            const distance = Math.sqrt(distances[offset]);
            if (!Number.isFinite(distance)) continue;
            const progress = 1 - distance / radius;
            const footprint = distance > 0 ? footprints[offset] / distance : fringe;
            const halfWidth = footprint / (radius * 2);
            if (progress + halfWidth <= 0) continue;
            const destination = offset * 4;
            let filter = false;

            for (const transition of profile.transitions) {
                if (Math.abs(progress - transition) < halfWidth) {
                    filter = true;
                    break;
                }
            }

            // Smooth profile bands already vary continuously. Only pixels
            // touching the silhouette or a hard transition need integration.
            if (!filter) {
                const source = Math.min(LOOKUP_SIZE - 1, Math.round(progress * (LOOKUP_SIZE - 1))) * 4;
                pixels[destination] = profile.colours[source];
                pixels[destination + 1] = profile.colours[source + 1];
                pixels[destination + 2] = profile.colours[source + 2];
                pixels[destination + 3] = profile.colours[source + 3] * input.bodyAlpha;
                continue;
            }

            averageProfile(profile, progress - halfWidth, progress + halfWidth, sample);
            if (sample[3] <= 0) continue;
            pixels[destination] = sample[0] / sample[3];
            pixels[destination + 1] = sample[1] / sample[3];
            pixels[destination + 2] = sample[2] / sample[3];
            pixels[destination + 3] = sample[3] * 255 * input.bodyAlpha;
        }
    }
}

/** Box-filter the radial profile. Outside is transparent; the centre colour extends inward. */
function averageProfile(profile: ProfileLookup, from: number, to: number, result: Float64Array): void {
    const { integral, centre } = profile;
    const last = LOOKUP_SIZE - 1;
    const start = Math.max(0, Math.min(last, from * last));
    const end = Math.max(0, Math.min(last, to * last));
    const startIndex = Math.min(last - 1, Math.floor(start));
    const endIndex = Math.min(last - 1, Math.floor(end));
    const startMix = start - startIndex;
    const endMix = end - endIndex;
    const extension = Math.max(0, to - 1) - Math.max(0, from - 1);
    const width = (to - from) * last;

    for (let channel = 0; channel < 4; channel++) {
        const left = integral[startIndex * 4 + channel];
        const right = integral[endIndex * 4 + channel];
        const a = left + (integral[(startIndex + 1) * 4 + channel] - left) * startMix;
        const b = right + (integral[(endIndex + 1) * 4 + channel] - right) * endMix;
        result[channel] = (b - a + extension * last * centre[channel]) / width;
    }
}
