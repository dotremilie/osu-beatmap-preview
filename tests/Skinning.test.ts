import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Color4, ModBitwise } from "osu-classes";
import { Slider, SliderTail } from "osu-standard-stable";
import {
    ArgonSkin,
    ArgonHitCircle,
    ArgonApproachCircle,
    ArgonCursor,
    ArgonCursorTrail,
    ArgonSliderFollowCircle,
    ArgonSliderTick,
    BeatmapLoader,
    ClassicSliderBody,
    DefaultSliderBody,
    Skin,
    SpriteComponent,
    SpriteHitCircle,
    SpriteApproachCircle,
    SpriteSliderBall,
    SpriteSliderFollowCircle,
    SpriteSliderTick,
    SpriteReverseArrow,
    SpriteSpinner,
    SpriteFollowPoint,
    SpriteCursor,
    SpriteCursorTrail,
    resolveSpriteFrame,
    StandardBeatmapPreviewer,
    StandardTimelinePreviewer,
    StandardBeatmapRenderer,
    StandardTimelineRenderer,
    TimelineViewport,
} from "../src";
import type { CircleInput, SkinColour, SkinComponents } from "../src";
import { sampleSliderProfile, rasterizeProfiledSliderPath } from "../src/internal/ProfiledSliderPathPainter";
import { getStandardComboColors } from "../src/utils/StandardComboColors";
import { DrawableSliderPath } from "../src/drawables/standard/DrawableSliderPath";
import SliderPathBuffer from "../src/drawables/standard/SliderPathBuffer";
import StandardReplay from "../src/internal/autoplay/StandardReplay";
import * as followPoints from "../src/internal/followpoints/FollowPoint";
import { SliderPath, Vector2 } from "osu-classes";

const fixture = readFileSync(new URL("./fixtures/timeline.osu", import.meta.url), "utf8");
const header = fixture.split("[HitObjects]")[0];
const colour = { red: 100, green: 160, blue: 200, alpha: 1 };
afterEach(() => vi.restoreAllMocks());

function surface(width = 640, height = 480) {
    let alpha = 1;
    let shadowBlur = 0;
    const stack: { alpha: number; shadowBlur: number }[] = [];
    const context = {
        get globalAlpha() {
            return alpha;
        },
        set globalAlpha(value: number) {
            alpha = value;
        },
        get shadowBlur() {
            return shadowBlur;
        },
        set shadowBlur(value: number) {
            shadowBlur = value;
        },
        save: vi.fn(() => stack.push({ alpha, shadowBlur })),
        restore: vi.fn(() => {
            const state = stack.pop()!;
            alpha = state.alpha;
            shadowBlur = state.shadowBlur;
        }),
        clearRect: vi.fn(),
        setTransform: vi.fn(),
        getTransform: vi.fn(() => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        beginPath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        arc: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        fillRect: vi.fn(),
        fillText: vi.fn(),
        drawImage: vi.fn(),
        globalCompositeOperation: "source-over",
        fillStyle: "",
        measureText: () => ({ actualBoundingBoxLeft: 0, actualBoundingBoxRight: 0, actualBoundingBoxAscent: 1, actualBoundingBoxDescent: 1 }),
        createLinearGradient: () => ({ addColorStop() {} }),
    };
    const buffers: { canvas: HTMLCanvasElement; context: typeof context }[] = [];
    const canvas = {
        width,
        height,
        style: {},
        getContext: () => context,
        ownerDocument: {
            createElement: (): HTMLCanvasElement => {
                const buffer = surface(0, 0);
                buffers.push({ canvas: buffer.canvas, context: buffer.context });

                return buffer.canvas;
            },
        },
    };
    Object.assign(context, { canvas });

    return { context, canvas: canvas as unknown as HTMLCanvasElement, ctx: context as unknown as CanvasRenderingContext2D, buffers };
}

function emptyComponents(): SkinComponents {
    const components = { ...new ArgonSkin().components };
    for (const key of Object.keys(components) as (keyof SkinComponents)[]) Object.assign(components, { [key]: null });

    return components;
}

class SuppliedSkin extends Skin {
    constructor(components: SkinComponents, comboColours: readonly SkinColour[] = []) {
        super(components, { comboColours });
    }
}

describe("skin selection and ownership", () => {
    it.each([0, ModBitwise.Hidden])("handles zero-preempt AR13 circles without non-finite animation values, mods %s", (mods) => {
        const text = `${header.replace(/ApproachRate:.*/, "ApproachRate:13")}[HitObjects]\n100,100,1000,1,0,0:0:0:0:\n`;
        const prepared = new BeatmapLoader().loadBeatmapText(text, { mods });
        const circle = new ArgonHitCircle();
        const approach = new ArgonApproachCircle();
        const draw = vi.spyOn(circle, "draw");
        const renderer = new StandardBeatmapRenderer(surface().ctx, prepared, { skin: new ArgonSkin({ components: { hitCircle: circle } }) });
        renderer.render(1000);
        const input = draw.mock.calls[0][1];
        expect(input.timePreempt).toBe(0);
        expect(input.timeFadeIn).toBe(0);

        for (const time of [999, 1000, 1000.001, 1050]) {
            for (const component of [circle, approach]) {
                expect(Number.isFinite(component.opacity(input, time))).toBe(true);
                expect(Number.isFinite(component.scale(input, time))).toBe(true);
            }
        }

        if (!mods) expect(circle.opacity(input, 1000)).toBe(1);
        renderer.dispose();
    });

    it("skips replay sampling and follow-point generation for null fixed-skin components", () => {
        const samples = vi.spyOn(StandardReplay.prototype, "sample");
        const connections = vi.spyOn(followPoints, "createFollowPointConnections");
        const skin = new SuppliedSkin(emptyComponents());
        const renderer = new StandardBeatmapRenderer(surface().ctx, new BeatmapLoader().loadBeatmapText(fixture), { skin, autoplay: true });
        renderer.render(1100);
        expect(samples).not.toHaveBeenCalled();
        expect(connections).not.toHaveBeenCalled();
        renderer.dispose();
    });

    it("samples only the cursor when its trail component is null", () => {
        const samples = vi.spyOn(StandardReplay.prototype, "sample");
        const draw = vi.fn();
        const skin = new SuppliedSkin({ ...emptyComponents(), cursor: { draw } });
        const renderer = new StandardBeatmapRenderer(surface().ctx, new BeatmapLoader().loadBeatmapText(fixture), { skin, autoplay: true });
        renderer.render(1100);
        expect(samples).toHaveBeenCalledOnce();
        expect(draw).toHaveBeenCalledOnce();
        renderer.dispose();
    });

    it("defers replay evaluation when a trail-only skin has its trail toggle disabled", () => {
        const samples = vi.spyOn(StandardReplay.prototype, "sample");
        const draw = vi.fn();
        const skin = new SuppliedSkin({ ...emptyComponents(), cursorTrail: { draw } });
        const renderer = new StandardBeatmapRenderer(surface().ctx, new BeatmapLoader().loadBeatmapText(fixture), {
            skin,
            autoplay: true,
            cursorTrail: false,
        });
        renderer.render(1100);
        expect(samples).not.toHaveBeenCalled();
        renderer.cursorTrail = true;
        renderer.render(1100);
        expect(samples.mock.calls.length).toBeGreaterThan(1);
        expect(draw).toHaveBeenCalledOnce();
        renderer.dispose();
    });
    it("resolves undefined to Argon, preserves null, and copies configuration", () => {
        const overrides = { hitCircle: undefined, sliderTail: null, cursor: { draw: vi.fn() } };
        const colours = [{ ...colour }];
        const skin = new ArgonSkin({ components: overrides, comboColours: colours });
        expect(skin.components.hitCircle).toBeInstanceOf(ArgonHitCircle);
        expect(skin.components.sliderTail).toBeNull();
        overrides.cursor = { draw: vi.fn() };
        colours[0].red = 0;
        expect(skin.components.cursor).not.toBe(overrides.cursor);
        expect(skin.comboColours[0].red).toBe(100);
        expect(Object.isFrozen(skin.components)).toBe(true);
    });

    it("applies a shared skin on all four public entry points and repeated map loads", () => {
        const prepared = new BeatmapLoader().loadBeatmapText(fixture);
        const draw = vi.fn();
        const components = emptyComponents();
        const skin = new SuppliedSkin({ ...components, hitCircle: { draw }, sliderHead: { draw }, approachCircle: { draw } });
        const a = surface();
        const b = surface();
        const previews = [new StandardBeatmapPreviewer(a.canvas, { skin }), new StandardTimelinePreviewer(b.canvas, { skin })];

        for (const preview of previews) {
            preview.loadPreparedBeatmap(prepared);
            preview.render(1000);
            preview.loadPreparedBeatmap(prepared);
            preview.render(1000);
        }

        const direct = [
            new StandardBeatmapRenderer(a.ctx, prepared, { skin }),
            new StandardTimelineRenderer(b.ctx, prepared, new TimelineViewport(), { skin }),
        ];
        for (const renderer of direct) renderer.render(1000);
        expect(draw.mock.calls.some(([, input]) => (input as CircleInput).static)).toBe(true);
        expect(draw.mock.calls.some(([, , time]) => time === 1000)).toBe(true);
        for (const view of [...previews, ...direct]) view.dispose();
    });

    it("passes the selected cursor, trail, and follow point components", () => {
        const components = emptyComponents();
        const cursor = vi.fn();
        const trail = vi.fn();
        const follow = vi.fn();
        const skin = new SuppliedSkin({ ...components, cursor: { draw: cursor }, cursorTrail: { draw: trail }, followPoint: { draw: follow } });
        const renderer = new StandardBeatmapRenderer(surface().ctx, new BeatmapLoader().loadBeatmapText(fixture), { skin, autoplay: true });
        renderer.render(1100);
        expect(cursor).toHaveBeenCalled();
        expect(trail).toHaveBeenCalled();
        expect(follow).toHaveBeenCalled();
        const trailCalls = trail.mock.calls.length;
        renderer.cursorTrail = false;
        renderer.render(1100);
        expect(trail).toHaveBeenCalledTimes(trailCalls);
        renderer.autoplay = false;
        const calls = cursor.mock.calls.length;
        renderer.render(1100);
        expect(cursor).toHaveBeenCalledTimes(calls);
    });

    it("uses beatmap, skin, and existing default palettes without changing the model", () => {
        const prepared = new BeatmapLoader().loadBeatmapText(fixture);
        const original = prepared.beatmap.colors.comboColors;
        expect(getStandardComboColors(prepared.beatmap, [colour])).toBe(original);
        const withoutColours = new BeatmapLoader().loadBeatmapText(fixture.replace(/\[Colours\][\s\S]*?\[HitObjects\]/, "[HitObjects]"));
        expect(getStandardComboColors(withoutColours.beatmap, [colour])[0].red).toBe(100);
        expect(getStandardComboColors(withoutColours.beatmap)[0].green).toBe(202);
        expect(withoutColours.beatmap.colors.comboColors).toHaveLength(0);
    });

    it.each([0, ModBitwise.Hidden])("passes Hidden state to slider ball and follow components, mods %s", (mods) => {
        const prepared = new BeatmapLoader().loadBeatmapText(fixture, { mods });
        const draw = vi.fn();
        const skin = new SuppliedSkin({ ...emptyComponents(), sliderBall: { draw }, sliderFollowCircle: { draw } });
        const slider = prepared.beatmap.hitObjects.find((object): object is Slider => object instanceof Slider)!;
        const renderer = new StandardBeatmapRenderer(surface().ctx, prepared, { skin });
        renderer.render(slider.startTime + 50);
        expect(draw).toHaveBeenCalledTimes(2);
        expect(draw.mock.calls.every(([, input]) => input.hidden === !!mods)).toBe(true);
        renderer.dispose();
    });

    it("keeps a slider bar's raster resolution when visible circles use no path buffers", () => {
        const body = new ClassicSliderBody();
        const skin = new SuppliedSkin({ ...emptyComponents(), sliderBody: { getStyle: body.getStyle.bind(body), draw() {} } });

        const render = (circles: string[]) => {
            const view = surface(1280, 92);
            view.context.getTransform.mockReturnValue({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 });
            const preview = new StandardTimelinePreviewer(view.canvas, {
                width: 640,
                height: 46,
                devicePixelRatio: 2,
                timeRange: 4000,
                skin,
            });
            preview.loadBeatmapText(`${header}[HitObjects]\n100,100,1000,2,0,L|900:100,1,800\n${circles.join("\n")}\n`);
            preview.render(3000);
            const size = [view.buffers[0].canvas.width, view.buffers[0].canvas.height];
            preview.dispose();

            return size;
        };

        const empty = render([]);
        expect(empty[0]).toBeGreaterThan(1000);
        expect(render(Array.from({ length: 600 }, (_, index) => `100,100,${1500 + index * 5},1,0,0:0:0:0:`))).toEqual(empty);
    });

    it("lets a supplied spinner own its drawing without querying incidental animation methods", () => {
        const draw = vi.fn();
        const spinner = { draw, opacity: () => 0, scale: () => 0 };
        const prepared = new BeatmapLoader().loadBeatmapText(`${header}[HitObjects]\n256,192,1000,8,0,3000,0:0:0:0:\n`);
        const renderer = new StandardBeatmapRenderer(surface().ctx, prepared, { skin: new SuppliedSkin({ ...emptyComponents(), spinner }) });
        renderer.render(2000);
        expect(draw).toHaveBeenCalledOnce();
        renderer.dispose();
    });

    it.each([1, 2, 3])("uses prepared tail placement and parent end for %s spans", (spans) => {
        const text = `${header}[HitObjects]\n100,100,1000,2,0,L|300:100,${spans},200\n100,100,1200,2,0,L|300:100,1,200\n`;
        const prepared = new BeatmapLoader().loadBeatmapText(text, { mods: ModBitwise.HardRock });
        const slider = prepared.beatmap.hitObjects[0] as Slider;
        const tail = slider.nestedHitObjects.find((object) => object instanceof SliderTail)!;
        const draw = vi.fn();
        const skin = new SuppliedSkin({ ...emptyComponents(), sliderTail: { draw } });
        const renderer = new StandardBeatmapRenderer(surface().ctx, prepared, { skin });
        renderer.render(slider.endTime - 10);
        const call = draw.mock.calls.find(([, input]) => input.hitTime === slider.endTime)!;
        expect(call[1].position).toEqual(tail.stackedStartPosition);
        expect(call[1].startTime).toBe(slider.startTime);
        expect(call[1].hitTime).not.toBe(tail.startTime);
        expect(call[1].comboNumber).toBeUndefined();
    });
    it("keeps a supplied Hidden tail on its parent slider's fade timeline", () => {
        const prepared = new BeatmapLoader().loadBeatmapText(`${header}[HitObjects]\n100,100,1000,2,0,L|300:100,1,200\n`, {
            mods: ModBitwise.Hidden,
        });
        const slider = prepared.beatmap.hitObjects[0] as Slider;
        const tail = new ArgonHitCircle();
        const draw = vi.fn((ctx, input, time) => tail.draw(ctx, input, time));
        const skin = new SuppliedSkin({ ...emptyComponents(), sliderTail: { draw } });
        const renderer = new StandardBeatmapRenderer(surface().ctx, prepared, { skin });
        renderer.render(slider.startTime);
        const input = draw.mock.calls[0][1] as CircleInput;
        expect(input.hidden).toBe(true);
        expect(tail.opacity(input, slider.startTime)).toBeGreaterThan(0);
        expect(tail.opacity(input, slider.endTime)).toBe(0);
        expect(tail.opacity(input, slider.endTime - 10)).toBeGreaterThan(0);
    });
});

describe("component isolation", () => {
    it("restores canvas state when a supplied component throws", () => {
        const { ctx } = surface();
        const skin = new SuppliedSkin({
            ...emptyComponents(),
            hitCircle: {
                draw(ctx) {
                    ctx.globalAlpha = 0.2;

                    throw new Error("skin paint failed");
                },
            },
        });
        const renderer = new StandardBeatmapRenderer(ctx, new BeatmapLoader().loadBeatmapText(fixture), { skin });
        expect(() => renderer.render(1000)).toThrow("skin paint failed");
        expect(ctx.globalAlpha).toBe(1);
    });
    it("isolates a custom trail from the cursor and supplies action data without Argon styling", () => {
        const { ctx } = surface();
        const values: number[] = [];
        const skin = new SuppliedSkin({
            ...emptyComponents(),
            cursorTrail: {
                draw(ctx) {
                    ctx.globalAlpha = 0.2;
                },
            },
            cursor: {
                draw(ctx, input) {
                    values.push(ctx.globalAlpha);
                    expect(input).not.toHaveProperty("scale");
                    expect(input.press).not.toHaveProperty("fromScale");
                    expect(input.press?.pressTimeMs).toBeTypeOf("number");
                },
            },
        });
        const renderer = new StandardBeatmapRenderer(ctx, new BeatmapLoader().loadBeatmapText(fixture), { skin, autoplay: true });
        renderer.render(1100);
        expect(values).toEqual([1]);
        expect(ctx.globalAlpha).toBe(1);
    });
    it("does not close shared consumer images when views are replaced or disposed", () => {
        const image = { width: 256, height: 256, close: vi.fn() } as unknown as ImageBitmap;
        const component = new SpriteHitCircle({ base: { image, width: 128, height: 128 } });
        const skin = new SuppliedSkin({ ...emptyComponents(), hitCircle: component, sliderHead: component });
        const prepared = new BeatmapLoader().loadBeatmapText(fixture);
        const a = new StandardBeatmapPreviewer(surface().canvas, { skin });
        const b = new StandardTimelinePreviewer(surface().canvas, { skin });
        a.loadPreparedBeatmap(prepared);
        b.loadPreparedBeatmap(prepared);
        a.render(1000);
        b.render(1000);
        a.loadPreparedBeatmap(prepared);
        a.dispose();
        b.render(1000);
        b.dispose();
        expect(image.close).not.toHaveBeenCalled();
    });
});

describe("supplied sprites", () => {
    const input: CircleInput = {
        position: { x: 100, y: 120 },
        radius: 32,
        colour,
        startTime: 1000,
        endTime: 1000,
        timePreempt: 1200,
        timeFadeIn: 400,
        hidden: false,
        static: true,
        opacity: 0.5,
        comboNumber: "2",
    };

    it("preserves logical sizing, artwork, alpha, and number/overlay ordering", () => {
        const image = { width: 256, height: 256, close: vi.fn() } as unknown as ImageBitmap;
        const overlay = { width: 256, height: 256 } as ImageBitmap;
        const sprite = new SpriteHitCircle({ base: { image, width: 128, height: 128 }, overlay: { image: overlay, width: 128, height: 128 } });
        const { ctx, context } = surface();
        sprite.draw(ctx, input, 0);
        expect(context.drawImage).toHaveBeenCalledWith(image, -32, -32, 64, 64);
        expect(context.drawImage.mock.invocationCallOrder[0]).toBeLessThan(context.fillText.mock.invocationCallOrder[0]);
        expect(context.fillText.mock.invocationCallOrder[0]).toBeLessThan(context.drawImage.mock.invocationCallOrder[1]);
        expect(ctx.globalAlpha).toBe(1);
        expect(image.close).not.toHaveBeenCalled();
    });

    it("preserves approach sprite aspect ratio and crops oversized circle art", () => {
        const image = { width: 252, height: 256 } as ImageBitmap;
        const { ctx, context } = surface();
        new SpriteApproachCircle({ image, width: 126, height: 128 }).draw(ctx, input, 0);
        expect(context.drawImage).toHaveBeenCalledWith(image, -31.5, -32, 63, 64);
        const big = { width: 1024, height: 512 } as ImageBitmap;
        new SpriteHitCircle({ base: { image: big, width: 512, height: 256 } }).draw(ctx, input, 0);
        expect(context.drawImage).toHaveBeenCalledWith(big, 256, 0, 512, 512, -64, -64, 128, 128);
    });

    it("uses numeric SVG animated-length dimensions when cropping", () => {
        const image = { width: { baseVal: { value: 1024 } }, height: { baseVal: { value: 512 } } } as unknown as SVGImageElement;
        const { ctx, context } = surface();
        new SpriteHitCircle({ base: { image, width: 512, height: 256 } }).draw(ctx, input, 0);
        expect(context.drawImage).toHaveBeenCalledWith(image, 256, 0, 512, 512, -64, -64, 128, 128);
    });

    it("rejects cropped images whose pixel dimensions are not ready", () => {
        const image = { naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement;
        const { ctx } = surface();
        expect(() => new SpriteHitCircle({ base: { image, width: 512, height: 256 } }).draw(ctx, input, 0)).toThrow(RangeError);
        expect(ctx.globalAlpha).toBe(1);
    });

    it.each([0, -1, NaN, Infinity])("rejects invalid logical dimensions %s", (value) => {
        expect(() => new SpriteHitCircle({ base: { image: {} as ImageBitmap, width: value, height: 128 } })).toThrow(RangeError);
    });

    it("tints SpriteHitCircle base with combo colour while keeping overlay untinted", () => {
        const base = { width: 256, height: 256, close: vi.fn() } as unknown as ImageBitmap;
        const overlay = { width: 256, height: 256 } as ImageBitmap;
        const sprite = new SpriteHitCircle({
            base: { image: base, width: 128, height: 128 },
            overlay: { image: overlay, width: 128, height: 128 },
            tint: true,
        });
        const { ctx, context, buffers } = surface();
        sprite.draw(ctx, input, 0);
        expect(buffers).toHaveLength(1);
        expect(buffers[0].canvas.width).toBe(256);
        expect(buffers[0].canvas.height).toBe(256);
        expect(context.drawImage).toHaveBeenNthCalledWith(1, buffers[0].canvas, -32, -32, 64, 64);
        expect(context.drawImage).toHaveBeenNthCalledWith(2, overlay, -32, -32, 64, 64);
        expect(base.close).not.toHaveBeenCalled();

        // Repeated draws with the same colour reuse the cached tinted surface.
        sprite.draw(ctx, input, 0);
        expect(buffers).toHaveLength(1);
        expect(context.drawImage).toHaveBeenNthCalledWith(3, buffers[0].canvas, -32, -32, 64, 64);
    });

    it("supports optional tinting on SpriteApproachCircle and SpriteComponent", () => {
        const approachImg = { width: 252, height: 256 } as ImageBitmap;
        const genericImg = { width: 128, height: 128 } as ImageBitmap;
        const { ctx, context, buffers } = surface();
        new SpriteApproachCircle({ image: approachImg, width: 126, height: 128 }, { tint: true }).draw(ctx, input, 0);
        expect(buffers).toHaveLength(1);
        expect(context.drawImage).toHaveBeenCalledWith(buffers[0].canvas, -31.5, -32, 63, 64);

        new SpriteComponent({ image: genericImg, width: 128, height: 128 }, { tint: true }).draw(ctx, input);
        expect(buffers).toHaveLength(2);
        expect(context.drawImage).toHaveBeenCalledWith(buffers[1].canvas, -32, -32, 64, 64);
    });

    it("performs exact pixel multiplication without colouring dark semi-transparent pixels", () => {
        const image = { width: 4, height: 1 } as ImageBitmap;
        // Pixels: opaque white, 50% white, 50% black shadow, transparent
        const pixels = new Uint8ClampedArray([255, 255, 255, 255, 255, 255, 255, 128, 0, 0, 0, 128, 255, 0, 0, 0]);
        let written: Uint8ClampedArray | undefined;
        const alphas: number[] = [];
        const { ctx, context, canvas } = surface();
        context.drawImage.mockImplementation(() => {
            alphas.push(ctx.globalAlpha);
        });
        const baseCreate = canvas.ownerDocument.createElement;
        canvas.ownerDocument.createElement = ((tag: string) => {
            const off = baseCreate.call(canvas.ownerDocument, tag) as HTMLCanvasElement;
            const offCtx = off.getContext("2d") as unknown as Record<string, unknown>;
            offCtx.getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(pixels), width: 4, height: 1 }));
            offCtx.putImageData = vi.fn((data: { data: Uint8ClampedArray }) => {
                written = new Uint8ClampedArray(data.data);
            });

            return off;
        }) as typeof canvas.ownerDocument.createElement;
        const sprite = new SpriteHitCircle({ base: { image, width: 4, height: 1 }, tint: true });
        sprite.draw(ctx, { ...input, colour: { red: 100, green: 160, blue: 200, alpha: 0.5 }, opacity: 0.8 }, 0);
        expect(Array.from(written!)).toEqual([100, 160, 200, 255, 100, 160, 200, 128, 0, 0, 0, 128, 255, 0, 0, 0]);
        expect(alphas[0]).toBeCloseTo(0.4, 6);
    });

    it("falls back to multiply + destination-in compositing when getImageData throws", () => {
        const image = { width: 64, height: 64 } as ImageBitmap;
        const ops: string[] = [];
        const { ctx, canvas } = surface();
        const baseCreate = canvas.ownerDocument.createElement;
        canvas.ownerDocument.createElement = ((tag: string) => {
            const off = baseCreate.call(canvas.ownerDocument, tag) as HTMLCanvasElement;
            const offCtx = off.getContext("2d") as unknown as Record<string, unknown>;
            let op = "source-over";
            Object.defineProperty(offCtx, "globalCompositeOperation", {
                get: () => op,
                set: (value: string) => {
                    op = value;
                    ops.push(value);
                },
            });
            offCtx.getImageData = vi.fn(() => {
                throw new Error("SecurityError: tainted canvas");
            });
            offCtx.putImageData = vi.fn();

            return off;
        }) as typeof canvas.ownerDocument.createElement;
        new SpriteHitCircle({ base: { image, width: 64, height: 64 }, tint: true }).draw(ctx, input, 0);
        expect(ops).toEqual(["multiply", "destination-in", "source-over"]);
    });

    it("skips offscreen tint allocation for pure white and crops oversized tinted sprites", () => {
        const whiteImg = { width: 256, height: 256 } as ImageBitmap;
        const { ctx, context, buffers } = surface();
        new SpriteHitCircle({ base: { image: whiteImg, width: 128, height: 128 }, tint: true }).draw(
            ctx,
            { ...input, colour: { red: 255, green: 255, blue: 255, alpha: 1 } },
            0
        );
        expect(buffers).toHaveLength(0);
        expect(context.drawImage).toHaveBeenCalledWith(whiteImg, -32, -32, 64, 64);

        const big = { width: 1024, height: 512 } as ImageBitmap;
        new SpriteHitCircle({ base: { image: big, width: 512, height: 256 }, tint: true }).draw(ctx, input, 0);
        expect(buffers).toHaveLength(1);
        expect(buffers[0].canvas.width).toBe(512);
        expect(buffers[0].canvas.height).toBe(512);
        expect(buffers[0].context.drawImage).toHaveBeenCalledWith(big, 256, 0, 512, 512, 0, 0, 512, 512);
        expect(context.drawImage).toHaveBeenLastCalledWith(buffers[0].canvas, -64, -64, 128, 128);
    });

    it("bounds cached tint surfaces per image and releases evicted buffers", () => {
        const image = { width: 32, height: 32 } as ImageBitmap;
        const sprite = new SpriteHitCircle({ base: { image, width: 32, height: 32 }, tint: true });
        const { ctx, buffers } = surface();

        for (let index = 0; index < 35; index++) {
            sprite.draw(ctx, { ...input, colour: { red: index, green: 100, blue: 200, alpha: 1 } }, 0);
        }

        expect(buffers).toHaveLength(35);
        expect(buffers[0].canvas.width).toBe(0);
        expect(buffers[0].canvas.height).toBe(0);
        expect(buffers[2].canvas.width).toBe(0);
        expect(buffers[3].canvas.width).toBe(32);
        expect(buffers[34].canvas.width).toBe(32);
    });

    it("rejects unready tinted sprites and restores canvas state", () => {
        const image = { naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement;
        const { ctx } = surface();
        expect(() => new SpriteHitCircle({ base: { image, width: 128, height: 128 }, tint: true }).draw(ctx, input, 0)).toThrow(RangeError);
        expect(ctx.globalAlpha).toBe(1);
    });

    it("animates SpriteSequence frames deterministically across SpriteHitCircle, SpriteApproachCircle, and SpriteComponent", () => {
        const f0 = { image: { width: 128, height: 128 } as ImageBitmap, width: 128, height: 128 };
        const f1 = { image: { width: 128, height: 128 } as ImageBitmap, width: 128, height: 128 };
        const f2 = { image: { width: 128, height: 128 } as ImageBitmap, width: 128, height: 128 };
        const frames = [f0, f1, f2];

        expect(resolveSpriteFrame({ frames, frameDurationMs: 50, loop: true }, -10)).toBe(f0);
        expect(resolveSpriteFrame({ frames, frameDurationMs: 50, loop: true }, 75)).toBe(f1);
        expect(resolveSpriteFrame({ frames, frameDurationMs: 50, loop: true }, 160)).toBe(f0);
        expect(resolveSpriteFrame({ frames, frameDurationMs: 50, loop: false }, 500)).toBe(f2);

        const animatedInput: CircleInput = { ...input, static: false, opacity: undefined };
        const circle = new SpriteHitCircle({ base: { frames, frameDurationMs: 100 } });
        const approach = new SpriteApproachCircle({ frames, frameDurationMs: 100, loop: false });
        const generic = new SpriteComponent({ frames, frameDurationMs: 100 });
        // Mutating caller's array after construction does not affect snapshotted sequences.
        frames.pop();

        const { ctx, context } = surface();
        // startTime 1000, timePreempt 1200 => appear at -200 ms. At time 50 ms => elapsed 250 ms => frame index 2.
        circle.draw(ctx, animatedInput, 50);
        expect(context.drawImage).toHaveBeenLastCalledWith(f2.image, -32, -32, 64, 64);

        // At time 50 ms => elapsed 250 ms => frame index 2 (non-looping clamped).
        approach.draw(ctx, animatedInput, 50);
        expect(context.drawImage.mock.calls.at(-1)?.[0]).toBe(f2.image);

        // Static timeline input stays on frame 0.
        generic.draw(ctx, input, 50);
        expect(context.drawImage.mock.calls.at(-1)?.[0]).toBe(f0.image);
        // Animated playfield input advances frame.
        generic.draw(ctx, { ...animatedInput, opacity: 1 }, -50); // elapsed 150 ms => frame 1
        expect(context.drawImage.mock.calls.at(-1)?.[0]).toBe(f1.image);
    });

    it("renders SpriteFont combo digits with overlap, respects overlay ordering, and falls back to canvas text on missing glyphs", () => {
        const base = { image: { width: 128, height: 128 } as ImageBitmap, width: 128, height: 128 };
        const overlay = { image: { width: 128, height: 128 } as ImageBitmap, width: 128, height: 128 };
        const d1 = { image: { width: 32, height: 48 } as ImageBitmap, width: 32, height: 48 };
        const d2 = { image: { width: 32, height: 48 } as ImageBitmap, width: 32, height: 48 };
        const glyphs: Record<string, typeof d1> = { "1": d1, "2": d2 };

        const circle = new SpriteHitCircle({
            base,
            overlay,
            overlayAboveNumber: true,
            font: { glyphs, overlap: 4 },
        });
        // Mutating caller's glyphs map after construction does not affect the component.
        delete glyphs["1"];

        const { ctx, context } = surface();
        circle.draw(ctx, { ...input, radius: 64, comboNumber: "12" }, 0);
        expect(context.fillText).not.toHaveBeenCalled();
        // Order: base, digit "1", digit "2", overlay
        expect(context.drawImage).toHaveBeenCalledTimes(4);
        expect(context.drawImage.mock.calls[0][0]).toBe(base.image);
        expect(context.drawImage.mock.calls[1][0]).toBe(d1.image);
        expect(context.drawImage.mock.calls[2][0]).toBe(d2.image);
        expect(context.drawImage.mock.calls[3][0]).toBe(overlay.image);
        // Spacing: (32 - 4) * 0.8 = 22.4 px
        expect((context.drawImage.mock.calls[2][1] as number) - (context.drawImage.mock.calls[1][1] as number)).toBeCloseTo(22.4);

        // Missing glyph ("9") falls back cleanly to canvas fillText.
        circle.draw(ctx, { ...input, radius: 64, comboNumber: "9" }, 0);
        expect(context.fillText).toHaveBeenCalledOnce();
    });

    it("rejects invalid SpriteSequence and SpriteFont options during construction", () => {
        const valid = { image: { width: 32, height: 32 } as ImageBitmap, width: 32, height: 32 };
        expect(() => new SpriteComponent({ frames: [], frameDurationMs: 100 })).toThrow(RangeError);
        expect(() => new SpriteComponent({ frames: [valid], frameDurationMs: 0 })).toThrow(RangeError);
        expect(() => new SpriteComponent({ frames: [valid], frameDurationMs: NaN })).toThrow(RangeError);
        expect(() => new SpriteHitCircle({ base: valid, font: { glyphs: { "1": valid }, overlap: Infinity } })).toThrow(RangeError);
        expect(() => new SpriteHitCircle({ base: valid, font: { glyphs: { "1": valid }, scale: 0 } })).toThrow(RangeError);
        expect(() =>
            new SpriteHitCircle({ base: valid, font: { glyphs: { "1": { image: valid.image, width: 0, height: 32 } } } })
        ).toThrow(RangeError);
        expect(() => new SpriteSpinner({ scale: 0 })).toThrow(RangeError);
        expect(() => new SpriteFollowPoint(valid, { scale: -1 })).toThrow(RangeError);
        expect(() => new SpriteCursor(valid, { scale: NaN })).toThrow(RangeError);
        expect(() => new SpriteCursorTrail(valid, { visibleDiameter: -1 })).toThrow(RangeError);
    });

    const followPoint = { startX: 100, startY: 120, endX: 100, endY: 120, rotationRadians: 0, scale: 0.5, fadeInTimeMs: 0, fadeOutTimeMs: 800 };

    it("draws follow point sprites at the object scale and 1.5 -> 1 scale-in only", () => {
        const image = { width: 64, height: 32 } as ImageBitmap;
        const sprite = new SpriteFollowPoint({ image, width: 64, height: 32 });
        const { ctx, context } = surface();
        sprite.draw(ctx, followPoint, 400);
        expect(context.drawImage).toHaveBeenLastCalledWith(image, -16, -8, 32, 16);
        sprite.draw(ctx, followPoint, 200);
        expect(context.drawImage).toHaveBeenLastCalledWith(image, -18, -9, 36, 18);
        new SpriteFollowPoint({ image, width: 64, height: 32 }, { scale: 0.5 }).draw(ctx, followPoint, 400);
        expect(context.drawImage).toHaveBeenLastCalledWith(image, -8, -4, 16, 8);
    });

    it.each([
        { name: "at the limit", width: 128, height: 64, density: 1, source: undefined, drawn: [128, 64] },
        { name: "too wide", width: 200, height: 40, density: 1, source: [36, 0, 128, 40], drawn: [128, 40] },
        { name: "too tall", width: 40, height: 200, density: 1, source: [0, 68, 40, 64], drawn: [40, 64] },
        { name: "too wide and tall", width: 256, height: 256, density: 1, source: [64, 96, 128, 64], drawn: [128, 64] },
        { name: "@2x at the limit", width: 128, height: 64, density: 2, source: undefined, drawn: [128, 64] },
        { name: "@2x too wide and tall", width: 200, height: 100, density: 2, source: [72, 36, 256, 128], drawn: [128, 64] },
        { name: "@2x too wide", width: 200, height: 40, density: 2, source: [72, 0, 256, 80], drawn: [128, 40] },
    ])("centre-crops follow point art to 128 x 64 per axis: $name", ({ width, height, density, source, drawn }) => {
        const image = { width: width * density, height: height * density } as ImageBitmap;
        const { ctx, context } = surface();
        new SpriteFollowPoint({ image, width, height }).draw(ctx, { ...followPoint, scale: 1 }, 400);
        const destination = [-drawn[0] / 2, -drawn[1] / 2, ...drawn];
        expect(context.drawImage.mock.calls).toEqual([[image, ...(source ?? []), ...destination]]);
    });

    it("supports Hidden fade on SpriteSliderTick and SpriteReverseArrow and guards non-finite SpriteCursorTrail samples", () => {
        const asset = { image: { width: 32, height: 32 } as ImageBitmap, width: 32, height: 32 };
        const { ctx, context } = surface();

        // Hidden SpriteSliderTick fades out completely by startTime.
        const tick = new SpriteSliderTick(asset, { tint: true });
        tick.draw(ctx, { ...input, static: false, opacity: undefined, hidden: true, startTime: 2000, endTime: 2000 }, 2000);
        expect(context.drawImage).not.toHaveBeenCalled();

        // Hidden SpriteReverseArrow stays invisible after hitTime.
        const arrow = new SpriteReverseArrow(asset);
        arrow.draw(
            ctx,
            { ...input, static: false, opacity: undefined, hidden: true, startTime: 1600, endTime: 2000, rotation: 0, repeatIndex: 0, spanDuration: 400 },
            2050
        );
        expect(context.drawImage).not.toHaveBeenCalled();

        // Non-finite SpriteCursorTrail samples do not hang or draw invalid stamps.
        const trail = new SpriteCursorTrail(asset);
        trail.draw(ctx, {
            samples: [
                { x: 0, y: 0, actions: 0, opacity: 0.5 },
                { x: Infinity, y: 0, actions: 0, opacity: 1 },
            ],
        });
        expect(context.drawImage).not.toHaveBeenCalled();

        // Full Sprite* skin constructs cleanly with every slot populated.
        const fullSpriteSkin = new ArgonSkin({
            components: {
                hitCircle: new SpriteHitCircle({ base: asset }),
                approachCircle: new SpriteApproachCircle(asset),
                sliderBall: new SpriteSliderBall(asset, { specular: asset }),
                sliderFollowCircle: new SpriteSliderFollowCircle(asset),
                sliderTick: tick,
                reverseArrow: arrow,
                spinner: new SpriteSpinner({ top: asset, bottom: asset }),
                followPoint: new SpriteFollowPoint(asset),
                cursor: new SpriteCursor(asset, { middle: asset }),
                cursorTrail: trail,
            },
        });
        expect(fullSpriteSkin.components.sliderBall).toBeInstanceOf(SpriteSliderBall);
        expect(fullSpriteSkin.components.cursor).toBeInstanceOf(SpriteCursor);
    });
});

describe("pre-release reliability regressions", () => {
    it("normalizes 4-channel beatmap [Colours] alpha without crashing slider rendering", () => {
        const mapWith4Channel = fixture.replace("Combo1 : 255,100,100", "Combo1 : 255,100,100,255");
        const prepared = new BeatmapLoader().loadBeatmapText(mapWith4Channel);
        const colors = getStandardComboColors(prepared.beatmap);
        expect(colors[0].alpha).toBe(1);
        const renderer = new StandardBeatmapRenderer(surface().ctx, prepared);
        expect(() => renderer.render(3400)).not.toThrow();
        renderer.dispose();
    });

    it("keeps Hidden slider ticks invisible after startTime instead of flashing back", () => {
        const tick = new ArgonSliderTick();
        const tickInput = {
            position: { x: 100, y: 100 },
            radius: 32,
            colour,
            startTime: 2000,
            endTime: 2000,
            timePreempt: 1200,
            timeFadeIn: 400,
            hidden: true,
        };
        expect(tick.opacity(tickInput, 2000)).toBe(0);
        expect(tick.opacity(tickInput, 2001)).toBe(0);
        expect(tick.opacity(tickInput, 2050)).toBe(0);
    });

    it("restores ArgonSliderFollowCircle stroke alpha accurately on float32 globalAlpha backends", () => {
        const follow = new ArgonSliderFollowCircle();
        let alpha = 1;
        const stack: number[] = [];
        const strokeAlphas: number[] = [];
        const ctx = {
            get globalAlpha() {
                return alpha;
            },
            set globalAlpha(value: number) {
                // Emulate Chromium/Skia float32 globalAlpha storage that ignores values > 1.
                if (value >= 0 && value <= 1) alpha = Math.fround(value);
            },
            globalCompositeOperation: "source-over",
            fillStyle: "",
            strokeStyle: "",
            lineWidth: 1,
            save: vi.fn(() => stack.push(alpha)),
            restore: vi.fn(() => {
                alpha = stack.pop()!;
            }),
            beginPath: vi.fn(),
            arc: vi.fn(),
            fill: vi.fn(),
            stroke: vi.fn(() => strokeAlphas.push(alpha)),
            createLinearGradient: () => ({ addColorStop() {} }),
        } as unknown as CanvasRenderingContext2D;

        follow.draw(
            ctx,
            {
                position: { x: 100, y: 100 },
                radius: 32,
                colour,
                startTime: 1000,
                endTime: 3000,
                timePreempt: 1200,
                timeFadeIn: 400,
                hidden: false,
                rotation: 0,
                tickTimes: [],
            },
            2000
        );
        expect(strokeAlphas).toEqual([1]);
    });

    it("isolates ArgonCursor shadowBlur on direct calls and guards non-positive clockRate", () => {
        const cursor = new ArgonCursor();
        const { ctx } = surface();
        ctx.shadowBlur = 0;
        cursor.draw(ctx, { x: 100, y: 100, actions: 1, press: { timeMs: 1000, pressTimeMs: 1000, pressed: true }, clockRate: 0 }, 1000);
        expect(ctx.shadowBlur).toBe(0);
        expect(Number.isFinite(cursor.scale({ x: 0, y: 0, actions: 1, press: { timeMs: 1000, pressTimeMs: 1000, pressed: true }, clockRate: 0 }, 1000))).toBe(true);
    });

    it("guards ArgonCursorTrail against non-finite coordinates and negative lifetimes", () => {
        const trail = new ArgonCursorTrail();
        const { ctx, context } = surface();
        trail.draw(
            ctx,
            {
                samples: [
                    { x: 0, y: 0, actions: 0, opacity: -0.5 },
                    { x: Infinity, y: 0, actions: 0, opacity: -0.5 },
                    { x: 10, y: 0, actions: 0, opacity: -0.5 },
                ],
            },
            1000
        );
        expect(context.arc).not.toHaveBeenCalled();
    });

    it("validates style on direct ClassicSliderBody.draw calls", () => {
        const classic = new ClassicSliderBody();
        const { ctx } = surface();
        expect(() =>
            classic.draw(ctx, {
                points: [{ x: 0, y: 0 }, { x: 50, y: 0 }],
                position: { x: 50, y: 50 },
                style: { radius: 10, padding: 12, profile: [] },
                bodyAlpha: 1,
            })
        ).toThrow(RangeError);
    });
});

describe("slider profiles", () => {
    it("rejects invalid custom geometry before allocating a buffer", () => {
        const owner = { width: 640, height: 480, ownerDocument: { createElement: vi.fn() } };
        const ctx = { canvas: owner, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) } as unknown as CanvasRenderingContext2D;
        const component = { getStyle: () => ({ radius: NaN, padding: 1, profile: [] }), draw: vi.fn() };
        const path = new DrawableSliderPath(
            new SliderPath(),
            new Color4(0, 0, 0),
            new Color4(255, 255, 255),
            undefined,
            new SliderPathBuffer(),
            component
        );
        expect(() => path.draw(ctx, new Vector2(0, 0), 32, 1, [new Vector2(0, 0)])).toThrow(RangeError);
        expect(owner.ownerDocument.createElement).not.toHaveBeenCalled();
    });
    it.each([1, 2, 2048])("caches shaded pixels across fades and respects a %s-pixel limit", (limit) => {
        const { ctx, context, buffers } = surface();
        const paint = vi.fn((ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => {
            expect(ctx.globalAlpha).toBe(1);
            ctx.globalAlpha = 0.25;
        });
        const classic = new ClassicSliderBody();
        const component = {
            getStyle: (radius: number, colour: SkinColour) => ({ ...classic.getStyle(radius, colour), maxRasterPixels: limit }),
            draw: paint,
        };
        const buffer = new SliderPathBuffer();
        buffer.beginFrame(16 * 1024);
        expect(buffer.entryPixelBudget).toBe(1024);
        const path = new DrawableSliderPath(
            new SliderPath(),
            new Color4(10, 20, 30),
            new Color4(100, 160, 200),
            undefined,
            buffer,
            component
        );
        const points = [new Vector2(0, 0), new Vector2(500, 0)];
        const alphas: number[] = [];
        context.drawImage.mockImplementation(() => {
            alphas.push(ctx.globalAlpha);
        });
        path.draw(ctx, new Vector2(100, 100), 32, 1, points);
        path.draw(ctx, new Vector2(100, 100), 32, 0.5, points);
        expect(paint).toHaveBeenCalledTimes(1);
        expect(paint.mock.calls[0]).toHaveLength(2);
        expect(alphas).toEqual([1, 0.5]);
        expect(buffers[0].canvas.width * buffers[0].canvas.height).toBeLessThanOrEqual(Math.min(limit, 1024));
        path.draw(ctx, new Vector2(100, 100), 40, 0.5, points);
        expect(paint).toHaveBeenCalledTimes(2);
        buffer.release();
        expect(buffers.every((buffer) => buffer.canvas.width === 0 && buffer.canvas.height === 0)).toBe(true);
    });

    it("matches classic shadow, border, sRGB body shading, and fixed track alpha", () => {
        const component = new ClassicSliderBody({
            trackColour: { ...colour, alpha: 0 },
            borderColour: { red: 0, green: 10, blue: 20, alpha: 1 },
        });
        const profile = component.getStyle(32, colour).profile;
        expect(sampleSliderProfile(profile, 0).alpha).toBe(0);
        expect(sampleSliderProfile(profile, 2.5 / 64).alpha).toBeCloseTo(0.125);
        expect(sampleSliderProfile(profile, 0.1).green).toBe(10);
        expect(sampleSliderProfile(profile, 0.1876).red).toBeCloseTo(100 / 1.1, 0);
        expect(sampleSliderProfile(profile, 1)).toEqual({ red: 176.25, green: 243.75, blue: 255, alpha: 0.7 });
    });

    it("matches default edge/centre alpha and border-size semantics", () => {
        const component = new DefaultSliderBody();
        const profile = component.getStyle(32, { ...colour, alpha: 0.5 }).profile;
        expect(sampleSliderProfile(profile, 0.1).alpha).toBe(1);
        expect(sampleSliderProfile(profile, 0.12801).alpha).toBeCloseTo(0.4);
        expect(sampleSliderProfile(profile, 1).alpha).toBeCloseTo(0.15);
        expect(new DefaultSliderBody({ borderSize: 0 }).getStyle(32, colour).profile[0].colour.alpha).toBe(0.8);
        expect(() => new DefaultSliderBody({ borderSize: 9 })).toThrow(RangeError);
    });

    it("shades retraced and zero-length segments once and bounds tile scratch", () => {
        const component = new ClassicSliderBody();

        const render = (points: { x: number; y: number }[]) => {
            const pixels = new Uint8ClampedArray(64 * 64 * 4);
            const ctx = {
                canvas: { width: 64, height: 64 },
                getTransform: () => ({ a: 1, d: 1 }),
                createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
                putImageData: (image: ImageData, x: number, y: number, _dx: number, _dy: number, width: number, height: number) => {
                    expect(image.data.length).toBeLessThanOrEqual(32 * 32 * 4);

                    for (let row = 0; row < height; row++) {
                        pixels.set(image.data.subarray(row * image.width * 4, (row * image.width + width) * 4), ((y + row) * 64 + x) * 4);
                    }
                },
            } as unknown as CanvasRenderingContext2D;
            rasterizeProfiledSliderPath(ctx, { points, position: { x: 32, y: 32 }, style: component.getStyle(8, colour), bodyAlpha: 1 });

            return pixels;
        };

        const straight = [
            { x: -20, y: 0 },
            { x: 20, y: 0 },
        ];
        expect(render([...straight, straight[0], straight[0]])).toEqual(render(straight));
        expect(render([{ x: 0, y: 0 }]).some((value) => value !== 0)).toBe(true);
    });
});
