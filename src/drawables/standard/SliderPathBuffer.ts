import type { Vector2 } from "osu-classes";
import type { SliderBodyColourStop } from "../../skinning/SkinComponent";
import {
    createOffscreenSurface,
    releaseOffscreenCanvas,
    resizeOffscreenCanvas,
    type OffscreenCanvasSurface,
} from "../../internal/OffscreenSurface";

type PathBufferCanvas = OffscreenCanvasSurface;

export type PathBufferContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface PathDrawRequest {
    width: number;
    height: number;
    pixelWidth: number;
    pixelHeight: number;
    appearance: PathStyle;
    points: readonly Vector2[];

    /** Stable identity or revision for geometry that is known without scanning points. */
    pathInvalidationId?: object | number;
}

export interface PathStyle {
    x: number;
    y: number;
    radius: number;
    opacity: number;
    profile: readonly SliderBodyColourStop[];
}

interface BufferedPathState extends Omit<PathDrawRequest, "points"> {
    coordinates?: number[];
}

interface BufferedPath {
    canvas: PathBufferCanvas;
    context: PathBufferContext;
    state?: BufferedPathState;
}

// Limit aggregate backing storage, including maps containing many large sliders.
const MAX_CACHED_PIXELS = 16 * 1024 * 1024;
const MAX_CACHED_ENTRIES = 256;

export default class SliderPathBuffer {
    private readonly entries = new Map<object, BufferedPath>();
    private cachedPixels = 0;
    private scratch?: BufferedPath;
    private workingSetSize = 1;
    private frameOwners?: Set<object>;

    /** Begin cache admission for a frame and share the pixel budget among its visible paths. */
    public beginFrame(count: number): void {
        this.workingSetSize = Math.max(1, count);
        (this.frameOwners ??= new Set()).clear();
    }

    public get entryPixelBudget(): number {
        return Math.max(1, Math.floor(MAX_CACHED_PIXELS / this.workingSetSize));
    }

    /** Composites synchronously, then releases an oversized temporary buffer. */
    public draw(
        ctx: CanvasRenderingContext2D,
        owner: object,
        request: PathDrawRequest,
        paint: (ctx: PathBufferContext) => void,
        composite: (canvas: PathBufferCanvas) => void
    ): void {
        const oversized = request.pixelWidth * request.pixelHeight > MAX_CACHED_PIXELS;

        if (oversized) {
            this.evict(owner);
            this.drawTemporary(ctx, request, paint, composite);

            return;
        }

        const canvas = this.get(ctx, owner, request, paint);
        if (canvas) {
            this.frameOwners?.add(owner);
            composite(canvas);
        } else this.drawTemporary(ctx, request, paint, composite);
    }

    private drawTemporary(
        ctx: CanvasRenderingContext2D,
        request: PathDrawRequest,
        paint: (ctx: PathBufferContext) => void,
        composite: (canvas: PathBufferCanvas) => void
    ): void {
        this.scratch ??= this.createEntry(ctx) ?? undefined;
        if (!this.scratch) return;

        try {
            composite(this.render(this.scratch, request, paint));
        } finally {
            this.releaseEntry(this.scratch);
        }
    }

    private get(
        ctx: CanvasRenderingContext2D,
        owner: object,
        request: PathDrawRequest,
        paint: (ctx: PathBufferContext) => void
    ): PathBufferCanvas | null {
        const pixels = request.pixelWidth * request.pixelHeight;

        let entry = this.entries.get(owner);

        if (entry) {
            this.entries.delete(owner);
            this.cachedPixels -= entry.canvas.width * entry.canvas.height;
        }

        while (this.cachedPixels + pixels > MAX_CACHED_PIXELS || this.entries.size >= MAX_CACHED_ENTRIES) {
            // Never evict a path already drawn by this frame: a working set larger
            // than the entry cap should keep a reusable subset, not thrash it all.
            const victim = this.findEvictionVictim();

            if (victim === undefined) {
                if (entry) this.releaseEntry(entry);

                return null;
            }

            this.evict(victim);
        }

        entry ??= this.createEntry(ctx) ?? undefined;
        if (!entry) return null;

        try {
            const canvas = this.render(entry, request, paint);
            this.entries.set(owner, entry);
            this.cachedPixels += canvas.width * canvas.height;

            return canvas;
        } catch (error) {
            this.releaseEntry(entry);

            throw error;
        }
    }

    private findEvictionVictim(): object | undefined {
        const frameOwners = this.frameOwners;
        if (!frameOwners) return this.entries.keys().next().value;

        for (const key of this.entries.keys()) {
            if (!frameOwners.has(key)) return key;
        }

        return undefined;
    }

    public release(): void {
        for (const entry of this.entries.values()) this.releaseEntry(entry);
        this.entries.clear();
        this.frameOwners?.clear();
        this.cachedPixels = 0;
        if (this.scratch) this.releaseEntry(this.scratch);
        this.scratch = undefined;
    }

    private evict(owner: object): void {
        const entry = this.entries.get(owner);
        if (!entry) return;
        this.cachedPixels -= entry.canvas.width * entry.canvas.height;
        this.entries.delete(owner);
        this.releaseEntry(entry);
    }

    private createEntry(ctx: CanvasRenderingContext2D): BufferedPath | null {
        const surface = createOffscreenSurface(ctx, 0, 0);

        return surface ? { canvas: surface.canvas, context: surface.context } : null;
    }

    private render(entry: BufferedPath, request: PathDrawRequest, paint: (ctx: PathBufferContext) => void): PathBufferCanvas {
        if (this.matches(entry.state, request)) return entry.canvas;

        // Invalidate before painting so a failed draw cannot reuse partial pixels.
        entry.state = undefined;
        resizeOffscreenCanvas(entry.canvas, request.pixelWidth, request.pixelHeight);

        const ctx = entry.context;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, request.pixelWidth, request.pixelHeight);
        ctx.setTransform(request.pixelWidth / request.width, 0, 0, request.pixelHeight / request.height, 0, 0);
        ctx.globalCompositeOperation = "source-over";
        paint(ctx);

        const coordinates = request.pathInvalidationId === undefined ? request.points.flatMap((point) => [point.x, point.y]) : undefined;
        entry.state = {
            width: request.width,
            height: request.height,
            pixelWidth: request.pixelWidth,
            pixelHeight: request.pixelHeight,
            appearance: {
                ...request.appearance,
                profile: request.appearance.profile.map((stop) => ({ position: stop.position, colour: { ...stop.colour } })),
            },
            pathInvalidationId: request.pathInvalidationId,
            coordinates,
        };

        return entry.canvas;
    }

    private matches(state: BufferedPathState | undefined, request: PathDrawRequest): boolean {
        if (
            !state ||
            state.width !== request.width ||
            state.height !== request.height ||
            state.pixelWidth !== request.pixelWidth ||
            state.pixelHeight !== request.pixelHeight ||
            state.pathInvalidationId !== request.pathInvalidationId
        ) {
            return false;
        }

        const previous = state.appearance;
        const next = request.appearance;

        if (
            previous.x !== next.x ||
            previous.y !== next.y ||
            previous.radius !== next.radius ||
            previous.opacity !== next.opacity ||
            previous.profile.length !== next.profile.length
        ) {
            return false;
        }

        if (
            next.profile.some((stop, index) => {
                const other = previous.profile[index];

                return (
                    stop.position !== other.position ||
                    stop.colour.red !== other.colour.red ||
                    stop.colour.green !== other.colour.green ||
                    stop.colour.blue !== other.colour.blue ||
                    stop.colour.alpha !== other.colour.alpha
                );
            })
        ) {
            return false;
        }

        if (request.pathInvalidationId !== undefined) return true;
        if (state.coordinates?.length !== request.points.length * 2) return false;

        for (let i = 0; i < request.points.length; i++) {
            if (state.coordinates[i * 2] !== request.points[i].x || state.coordinates[i * 2 + 1] !== request.points[i].y) {
                return false;
            }
        }

        return true;
    }

    private releaseEntry(entry: BufferedPath): void {
        releaseOffscreenCanvas(entry.canvas);
        entry.state = undefined;
    }
}
