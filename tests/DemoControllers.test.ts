import { renderPreviewFrame } from "../demo/PreviewFrame";
import { describe, expect, it, vi } from "vitest";
import { ModBitwise } from "osu-classes";
import PlaybackController, { FrameClock } from "../demo/PlaybackController";
import LatestBeatmapLoad from "../demo/LatestBeatmapLoad";
import TimelineInteraction from "../demo/TimelineInteraction";
import {
    activeModKeys,
    buildQueryString,
    createInitialDemoState,
    parseModsQuery,
    toggleModFlag,
} from "../demo/DemoState";
import { loadBeatmapArchive } from "../demo/loaders/BeatmapArchiveLoader";
import { loadSkinArchive, osuFrameDurationMs, parseSkinIni } from "../demo/loaders/SkinArchiveLoader";
import { collectHitSoundEvents } from "../demo/audio/HitSoundPlayer";
import { evaluateKeyframes } from "../src/internal/KeyframeTrack";
import {
    BeatmapLoader,
    resolveSpriteFrame,
    SpriteCursor,
    spriteCursorScale,
    SpriteCursorTrail,
    SpriteFollowPoint,
    SpriteHitCircle,
    SpriteReverseArrow,
    SpriteSliderBall,
    SpriteSliderFollowCircle,
    SpriteSpinner,
    type StandardTimelinePreviewer,
} from "../src";
import { readFileSync } from "node:fs";

function createClock() {
    let time = 0;
    let nextId = 0;
    const pending = new Map<number, FrameRequestCallback>();
    const clock: FrameClock = {
        now: () => time,
        request: callback => {
 pending.set(++nextId, callback);

 return nextId; 
},
        cancel: id => { pending.delete(id); },
    };

    return { clock, pending, frame(now: number) {
        time = now;
        const callbacks = [...pending.values()];
        pending.clear();
        for (const callback of callbacks) callback(time);
    } };
}

describe("demo scheduling", () => {
    it("coalesces seek and zoom invalidations into the latest paused frame", () => {
        const { clock, pending, frame } = createClock();
        const paint = vi.fn();
        const playback = new PlaybackController(paint, vi.fn(), clock);
        playback.load(10000, 0);
        playback.setPlaying(false);
        for (const time of [1000, 2000, 3000]) { playback.seek(time); playback.invalidate(); }
        expect(pending.size).toBe(1);
        frame(16);
        expect(playback.position).toBe(3000);
        expect(paint).toHaveBeenCalledOnce();
        expect(pending.size).toBe(0);
    });

    it("advances by elapsed time, preserves pause position and loops at the end", () => {
        const { clock, pending, frame } = createClock();
        const playback = new PlaybackController(vi.fn(), vi.fn(), clock);
        playback.load(1000, 100);
        frame(50);
        frame(350);
        expect(playback.position).toBe(450);
        playback.setPlaying(false);
        frame(1000);
        expect(playback.position).toBe(450);
        expect(pending.size).toBe(0);
        playback.setPlaying(true);
        frame(1100);
        expect(playback.position).toBe(550);
        frame(1700);
        expect(playback.position).toBe(0);
    });

    it("cancels pending work and ignores invalidations after teardown", () => {
        const { clock, pending, frame } = createClock();
        const paint = vi.fn();
        const playback = new PlaybackController(paint, vi.fn(), clock);
        playback.load(1000, 0);
        playback.dispose();
        playback.dispose();
        playback.invalidate();
        playback.seek(50);
        frame(100);
        expect(pending.size).toBe(0);
        expect(paint).not.toHaveBeenCalled();
    });
});

describe("demo loading", () => {
    it("ignores a slow showcase when a newer local file completes", async () => {
        const loader = new LatestBeatmapLoad();
        let resolve!: (text: string) => void;
        const apply = vi.fn();
        const first = loader.run(() => new Promise<string>(done => { resolve = done; }), apply, vi.fn());
        await loader.run(() => Promise.resolve("local"), apply, vi.fn());
        resolve("showcase");
        await first;
        expect(apply.mock.calls).toEqual([["local"]]);
    });

    it("reports current failures, suppresses stale failures and ignores completion after disposal", async () => {
        const loader = new LatestBeatmapLoad();
        const apply = vi.fn();
        const failed = vi.fn();
        await loader.run(() => Promise.resolve("current"), apply, failed);
        await loader.run(() => Promise.reject(new Error("read failed")), apply, failed);
        expect(apply.mock.calls).toEqual([["current"]]);
        expect(failed).toHaveBeenCalledOnce();
        let reject!: (error: Error) => void;
        const stale = loader.run(() => new Promise<string>((_, done) => { reject = done; }), apply, failed);
        await loader.run(() => Promise.resolve("newer"), apply, failed);
        reject(new Error("stale"));
        await stale;
        expect(failed).toHaveBeenCalledOnce();
        loader.dispose();
        await loader.run(() => Promise.resolve("disposed"), apply, failed);
        expect(apply.mock.calls).toEqual([["current"], ["newer"]]);
    });
});

describe("timeline interaction ownership", () => {
    it.each([true, false])("restores pre-drag playback %s and removes listeners on disposal", wasPlaying => {
        class Canvas extends EventTarget {
            dataset: Record<string, string> = {};
            captured = false;
            getBoundingClientRect() { return { width: 640, left: 0 }; }
            setPointerCapture() { this.captured = true; }
            hasPointerCapture() { return this.captured; }
            releasePointerCapture() { this.captured = false; }
            focus() {}
        }

        const canvas = new Canvas();
        const { clock, frame } = createClock();
        const playback = new PlaybackController(vi.fn(), vi.fn(), clock);
        playback.load(10000, 5000);
        playback.setPlaying(wasPlaying);
        frame(0);
        const timeline = { timeRange: 4000, timeAtPosition: (x: number, time: number) => time + (x / 640 - 0.5) * 4000 };
        const input = new TimelineInteraction(canvas as unknown as HTMLCanvasElement, timeline as StandardTimelinePreviewer, playback, 640, vi.fn());

        const pointer = (type: string, clientX: number) => {
            const event = Object.assign(new Event(type, { cancelable: true }), { button: 0, pointerId: 1, clientX });
            canvas.dispatchEvent(event);
        };

        pointer("pointerdown", 320);
        expect(playback.playing).toBe(false);
        pointer("pointermove", 480);
        expect(playback.position).toBe(4000);
        pointer("pointerup", 480);
        expect(playback.playing).toBe(wasPlaying);
        expect(canvas.captured).toBe(false);
        input.dispose();
        pointer("pointerdown", 320);
        expect(canvas.captured).toBe(false);
    });
});

describe("fullscreen frame composition", () => {
    it("skips the hidden timeline and refreshes it at current time on exit", () => {
        const playfield = { render: vi.fn() };
        const timeline = { render: vi.fn() };
        renderPreviewFrame(playfield, timeline, 1000, false);
        renderPreviewFrame(playfield, timeline, 2000, true);
        renderPreviewFrame(playfield, timeline, 3000, false);
        expect(playfield.render.mock.calls).toEqual([[1000], [2000], [3000]]);
        expect(timeline.render.mock.calls).toEqual([[1000], [3000]]);
    });
});

describe("demo state and mod exclusivity", () => {
    it("enforces mutual exclusivity between EZ/HR and DT/HT while keeping HD independent", () => {
        let mask = 0;
        mask = toggleModFlag(mask, "HR");
        mask = toggleModFlag(mask, "HD");
        mask = toggleModFlag(mask, "DT");
        expect(mask).toBe(ModBitwise.HardRock | ModBitwise.Hidden | ModBitwise.DoubleTime);

        mask = toggleModFlag(mask, "EZ");
        expect(activeModKeys(mask)).toEqual(["EZ", "HD", "DT"]);

        mask = toggleModFlag(mask, "HT");
        expect(activeModKeys(mask)).toEqual(["EZ", "HD", "HT"]);

        mask = toggleModFlag(mask, "HD");
        expect(activeModKeys(mask)).toEqual(["EZ", "HT"]);
    });

    it("parses and serializes URL query parameters while preserving ?skin= compatibility", () => {
        const state = createInitialDemoState("?skin=classic&map=aspire&mods=HR,DT");
        expect(state.skin.preset).toBe("classic");
        expect(state.skin.sliderBody).toBe("classic");
        expect(state.source).toEqual({ kind: "showcase", key: "aspire" });
        expect(state.mods).toBe(ModBitwise.HardRock | ModBitwise.DoubleTime);
        expect(buildQueryString(state)).toBe("?map=aspire&skin=classic&mods=HR%2CDT");
        expect(parseModsQuery("EZ+HR+DT")).toBe(ModBitwise.HardRock | ModBitwise.DoubleTime);
    });
});

describe("external clock and timing updates", () => {
    it("preserves paused state on updateTiming and tracks external audio clock while playing", () => {
        const { clock, frame } = createClock();
        let externalMs: number | null = 4200;
        const playback = new PlaybackController(vi.fn(), vi.fn(), clock);
        playback.setExternalClock(() => externalMs);
        playback.load(10000, 1000);
        playback.setPlaying(false);
        playback.updateTiming(6666, 667);
        expect(playback.playing).toBe(false);
        expect(playback.duration).toBe(6666);
        expect(playback.position).toBe(667);

        playback.setPlaying(true);
        frame(16);
        expect(playback.position).toBe(4200);
        externalMs = null;
        frame(116);
        expect(playback.position).toBe(4300);
    });
});

function buildStoredZip(files: { name: string; data: Uint8Array }[]): ArrayBuffer {
    const enc = new TextEncoder();
    const locals: Uint8Array[] = [];
    const centrals: Uint8Array[] = [];
    let offset = 0;

    for (const file of files) {
        const nameBytes = enc.encode(file.name);
        const local = new Uint8Array(30 + nameBytes.length + file.data.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(8, 0, true);
        lv.setUint32(18, file.data.length, true);
        lv.setUint32(22, file.data.length, true);
        lv.setUint16(26, nameBytes.length, true);
        local.set(nameBytes, 30);
        local.set(file.data, 30 + nameBytes.length);
        locals.push(local);

        const central = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(10, 0, true);
        cv.setUint32(20, file.data.length, true);
        cv.setUint32(24, file.data.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint32(42, offset, true);
        central.set(nameBytes, 46);
        centrals.push(central);

        offset += local.length;
    }

    const centralSize = centrals.reduce((sum, c) => sum + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    const total = new Uint8Array(offset + centralSize + eocd.length);
    let pos = 0;

    for (const chunk of [...locals, ...centrals, eocd]) {
        total.set(chunk, pos);
        pos += chunk.length;
    }

    return total.buffer;
}

describe(".osz archive loader", () => {
    it("extracts standard difficulties, audio, and background blobs case-insensitively", async () => {
        const enc = new TextEncoder();
        const osuText = [
            "osu file format v14",
            "[General]",
            "AudioFilename: song.mp3",
            "Mode: 0",
            "[Metadata]",
            "Title:Test Song",
            "Artist:Test Artist",
            "Creator:Tester",
            "Version:Insane",
            "[Events]",
            '0,0,"bg.jpg",0,0',
        ].join("\n");

        const zip = buildStoredZip([
            { name: "Test - Insane.osu", data: enc.encode(osuText) },
            { name: "SONG.MP3", data: new Uint8Array([1, 2, 3, 4]) },
            { name: "assets/BG.JPG", data: new Uint8Array([9, 8, 7]) },
        ]);

        const archive = await loadBeatmapArchive(zip, "test.osz");
        expect(archive.difficulties).toHaveLength(1);
        expect(archive.difficulties[0].version).toBe("Insane");

        const audioBlob = await archive.getFileBlob("song.mp3");
        expect(audioBlob?.type).toBe("audio/mpeg");
        expect(audioBlob?.size).toBe(4);

        const bgBlob = await archive.getFileBlob("bg.jpg");
        expect(bgBlob?.type).toBe("image/jpeg");
        expect(bgBlob?.size).toBe(3);
    });

    it("extracts skin.ini settings and prefers @2x sprites from .osk archives", async () => {
        const enc = new TextEncoder();
        const iniText = [
            "[General]",
            "Name: Legacy Pro",
            "Author: SkinMaker",
            "HitCircleOverlayAboveNumber: 0",
            "[Colours]",
            "Combo2: 10, 20, 30",
            "Combo1: 255, 100, 150",
            "SliderBorder: 240, 240, 255",
            "SliderTrackOverride: 30, 40, 50",
        ].join("\n");

        const parsed = parseSkinIni(iniText);
        expect(parsed.name).toBe("Legacy Pro");
        expect(parsed.author).toBe("SkinMaker");
        expect(parsed.hitCircleOverlayAboveNumber).toBe(false);
        expect(parsed.comboColours).toEqual([
            { red: 255, green: 100, blue: 150, alpha: 1 },
            { red: 10, green: 20, blue: 30, alpha: 1 },
        ]);
        expect(parsed.sliderBorder).toEqual({ red: 240, green: 240, blue: 255, alpha: 1 });
        expect(parsed.sliderTrackOverride).toEqual({ red: 30, green: 40, blue: 50, alpha: 1 });

        const zip = buildStoredZip([
            { name: "skin.ini", data: enc.encode(iniText) },
            { name: "hitcircle.png", data: new Uint8Array([1]) },
            { name: "hitcircle@2x.png", data: new Uint8Array([2, 2]) },
            { name: "cursor.png", data: new Uint8Array([3]) },
        ]);

        const decodedCalls: { name: string; density: 1 | 2 }[] = [];
        const osk = await loadSkinArchive(zip, "LegacyPro.osk", {
            decodeSprite: async (_blob, density, name) => {
                decodedCalls.push({ name, density });

                return { asset: { image: {} as CanvasImageSource, width: 128, height: 128 } };
            },
        });

        expect(osk.displayName).toBe("Legacy Pro");
        expect(osk.author).toBe("SkinMaker");
        expect(osk.spriteCount).toBe(2);
        expect(decodedCalls).toEqual([
            { name: "hitcircle@2x.png", density: 2 },
            { name: "cursor.png", density: 1 },
        ]);
        osk.dispose();
    });
});

describe("hit sound timing", () => {
    it("schedules slider end hitsounds at musical slider.endTime rather than legacy -36 ms SliderTail", () => {
        const osuText = readFileSync(new URL("./fixtures/timeline.osu", import.meta.url), "utf8");
        const prepared = new BeatmapLoader().loadBeatmapText(osuText);
        const slider = prepared.beatmap.sliders[0];
        const tailNested = slider.nestedHitObjects[slider.nestedHitObjects.length - 1];
        expect(tailNested.startTime).toBeLessThan(slider.endTime);

        const events = collectHitSoundEvents(prepared);
        expect(events.some((e) => e.timeMs === slider.endTime && e.kind === "hit")).toBe(true);
        expect(events.some((e) => e.timeMs === tailNested.startTime)).toBe(false);
    });
});

describe("legacy .osk cursor and trail rendering", () => {
    function mockCtx() {
        const calls: { x: number; y: number; w: number; h: number; alpha: number; composite: string }[] = [];
        const ctx = {
            globalAlpha: 1,
            globalCompositeOperation: "source-over",
            shadowBlur: 10,
            save: vi.fn(),
            restore: vi.fn(),
            translate: vi.fn(),
            rotate: vi.fn(),
            drawImage: vi.fn((_img: unknown, x: number, y: number, w: number, h: number) => {
                calls.push({ x, y, w, h, alpha: ctx.globalAlpha, composite: ctx.globalCompositeOperation });
            }),
        };

        return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
    }

    it("expands sprite cursor to 1.3x over 100 ms when expand is enabled and stays 1x when disabled", () => {
        const press = { timeMs: 1000, pressTimeMs: 1000, pressed: true };
        expect(spriteCursorScale(press, 1000, 1, true)).toBeCloseTo(1);
        expect(spriteCursorScale(press, 1050, 1, true)).toBeCloseTo(1.225);
        expect(spriteCursorScale(press, 1100, 1, true)).toBeCloseTo(1.3);
        expect(spriteCursorScale(press, 1100, 1, false)).toBe(1);
    });

    it("draws smooth spatially interpolated additive stamps when cursormiddle is present", () => {
        const { ctx, calls } = mockCtx();
        const asset = { image: {} as CanvasImageSource, width: 64, height: 64 };
        const trail = new SpriteCursorTrail(asset, { disjoint: false, expand: false });
        trail.draw(ctx, {
            samples: [
                { x: 0, y: 50, actions: 0, opacity: 0.2 },
                { x: 100, y: 50, actions: 0, opacity: 1 },
            ],
        });
        // Scaled diameter = 64 * 0.625 = 40; osu!lazer spacing = 40 / 2.5 = 16 -> floor(100 / 16) = 6 stamps.
        expect(calls).toHaveLength(6);
        expect(calls.every((c) => c.composite === "lighter")).toBe(true);
        expect(calls[0].w).toBeCloseTo(64 / 1.6);
        expect(calls[calls.length - 1].alpha).toBeGreaterThan(calls[0].alpha);
    });

    it("draws 60 Hz 150 ms disjoint additive stamps when cursormiddle is absent and skips blank textures", () => {
        const { ctx, calls } = mockCtx();
        const asset = { image: {} as CanvasImageSource, width: 64, height: 64 };
        const disjoint = new SpriteCursorTrail(asset, { disjoint: true, expand: false });
        disjoint.draw(ctx, {
            samples: [
                { x: 0, y: 0, actions: 0, opacity: 0.25 },  // >150 ms old -> skipped
                { x: 10, y: 0, actions: 0, opacity: 0.6 },  // odd offset from last -> skipped (60 Hz)
                { x: 20, y: 0, actions: 0, opacity: 0.75 }, // kept (alpha 0.5)
                { x: 30, y: 0, actions: 0, opacity: 0.9 },  // odd offset from last -> skipped
                { x: 40, y: 0, actions: 0, opacity: 1.0 },  // kept (alpha 1.0)
            ],
        });
        expect(calls).toHaveLength(2);
        expect(calls[0].alpha).toBeCloseTo(0.5);
        expect(calls[1].alpha).toBeCloseTo(1.0);

        const blank = new SpriteCursorTrail(asset, { disjoint: false, expand: false, visibleDiameter: 0 });
        const { ctx: blankCtx, calls: blankCalls } = mockCtx();
        blank.draw(blankCtx, { samples: [{ x: 0, y: 0, actions: 0, opacity: 0.5 }, { x: 100, y: 0, actions: 0, opacity: 1 }] });
        expect(blankCalls).toHaveLength(0);
    });

    it("scales SpriteCursor by 1/1.6 and overlays static cursormiddle", () => {
        const { ctx, calls } = mockCtx();
        const cursor = { image: {} as CanvasImageSource, width: 64, height: 64 };
        const cursorMiddle = { image: {} as CanvasImageSource, width: 16, height: 16 };
        const comp = new SpriteCursor(cursor, { middle: cursorMiddle, centre: true, expand: false, rotate: false });
        comp.draw(ctx, { x: 100, y: 200, actions: 0 }, 500);
        expect(calls).toHaveLength(2);
        expect(calls[0].w).toBeCloseTo(40);
        expect(calls[1].w).toBeCloseTo(10);
    });

    it("loads combo digits, animated followpoints, spinners, and hitsounds from .osk", async () => {
        const enc = new TextEncoder();
        const iniText = [
            "[General]",
            "Name: Full Legacy",
            "AllowSliderBallTint: 1",
            "AnimationFramerate: 30",
            "[Fonts]",
            "HitCirclePrefix: fonts\\num",
            "HitCircleOverlap: 4",
        ].join("\n");

        const ini = parseSkinIni(iniText);
        expect(ini.allowSliderBallTint).toBe(true);
        expect(ini.animationFramerate).toBe(30);
        expect(ini.hitCirclePrefix).toBe("fonts/num");
        expect(ini.hitCircleOverlap).toBe(4);

        const zip = buildStoredZip([
            { name: "skin.ini", data: enc.encode(iniText) },
            { name: "fonts/num-1@2x.png", data: new Uint8Array([1]) },
            { name: "fonts/num-2@2x.png", data: new Uint8Array([2]) },
            { name: "followpoint-0@2x.png", data: new Uint8Array([3]) },
            { name: "followpoint-1@2x.png", data: new Uint8Array([4]) },
            { name: "spinner-top@2x.png", data: new Uint8Array([5]) },
            { name: "normal-hitnormal.wav", data: new Uint8Array([10, 20, 30]) },
            { name: "soft-hitclap.ogg", data: new Uint8Array([40, 50]) },
        ]);

        const osk = await loadSkinArchive(zip, "FullLegacy.osk", {
            decodeSprite: async () => ({ asset: { image: {} as CanvasImageSource, width: 64, height: 64 } }),
        });

        expect(Object.keys(osk.hitCircleDigits)).toEqual(["1", "2"]);
        expect(osk.followPointFrames).toHaveLength(2);
        expect(osk.sprites.spinnerTop).toBeDefined();
        expect(osk.hitSoundCount).toBe(2);
        expect(osk.hitSounds.get("normal-hitnormal")?.byteLength).toBe(3);
        expect(osk.hitSounds.get("soft-hitclap")?.byteLength).toBe(2);
        osk.dispose();
    });

    it.each([
        { ini: undefined, followPointMs: 50 },
        { ini: "[General]\nAnimationFramerate: 0", followPointMs: 50 },
        { ini: "[General]\nAnimationFramerate: -1", followPointMs: 50 },
        { ini: "[General]\nAnimationFramerate: 25", followPointMs: 40 },
    ])("times follow point frames like lazer with skin.ini $ini", async ({ ini, followPointMs }) => {
        const files = Array.from({ length: 20 }, (_, frame) => ({ name: `followpoint-${frame}.png`, data: new Uint8Array([1]) }));
        if (ini) files.push({ name: "skin.ini", data: new TextEncoder().encode(ini) });
        const osk = await loadSkinArchive(buildStoredZip(files), "Follow.osk", {
            decodeSprite: async () => ({ asset: { image: {} as CanvasImageSource, width: 64, height: 64 } }),
        });

        expect(osk.sequences.followPoint?.frames).toHaveLength(20);
        expect(osk.sequences.followPoint?.frameDurationMs).toBeCloseTo(followPointMs);
        osk.dispose();
    });

    it("renders sprite combo digits with overlap, animated followpoints, and legacy spinners", () => {
        const { ctx, calls } = mockCtx();
        const base = { image: {} as CanvasImageSource, width: 128, height: 128 };
        const d1 = { image: {} as CanvasImageSource, width: 32, height: 48 };
        const d2 = { image: {} as CanvasImageSource, width: 32, height: 48 };
        const circle = new SpriteHitCircle({
            base,
            overlayAboveNumber: true,
            tint: true,
            font: { glyphs: { "1": d1, "2": d2 }, overlap: 4 },
        });
        circle.draw(
            ctx,
            {
                position: { x: 200, y: 150 },
                radius: 64,
                colour: { red: 255, green: 255, blue: 255, alpha: 1 },
                startTime: 1000,
                endTime: 1000,
                timePreempt: 600,
                timeFadeIn: 400,
                hidden: false,
                comboNumber: "12",
            },
            1000
        );
        // 1 base sprite + 2 digit sprites ("1" and "2"), spaced by (32 - 4) * 0.8 = 22.4 px.
        expect(calls).toHaveLength(3);
        expect(calls[2].x - calls[1].x).toBeCloseTo((32 - 4) * 0.8);

        const { ctx: fpCtx, calls: fpCalls } = mockCtx();
        const fp = new SpriteFollowPoint({ frames: [d1, d2], frameDurationMs: 100 });
        fp.draw(
            fpCtx,
            {
                startX: 100,
                startY: 100,
                endX: 120,
                endY: 100,
                rotationRadians: 0,
                scale: 1,
                fadeInTimeMs: 1000,
                fadeOutTimeMs: 1500,
            },
            1200
        );
        expect(fpCalls).toHaveLength(1);

        const { ctx: spCtx, calls: spCalls } = mockCtx();
        const spinner = new SpriteSpinner({ top: base, bottom: base, approachCircle: base });
        spinner.draw(
            spCtx,
            {
                position: { x: 256, y: 192 },
                radius: 64,
                colour: { red: 255, green: 255, blue: 255, alpha: 1 },
                startTime: 2000,
                endTime: 4000,
                timePreempt: 600,
                timeFadeIn: 400,
                hidden: true,
                spinsRequired: 5,
            },
            3000
        );
        // bottom + top drawn; approachCircle hidden under Hidden mod.
        expect(spCalls).toHaveLength(2);
    });

    it("evaluates deterministic keyframe tracks and numbered sprite sequences across skin elements", async () => {
        expect(
            evaluateKeyframes(
                [
                    { time: 0, value: 0.5 },
                    { time: 100, value: 1.0, easing: "linear" },
                    { time: 200, value: 0.8, easing: "outQuad" },
                ],
                50
            )
        ).toBeCloseTo(0.75);
        expect(osuFrameDurationMs(10)).toBeCloseTo(100);
        expect(osuFrameDurationMs(10, 25)).toBeCloseTo(40);

        const f0 = { image: { id: 0 } as unknown as CanvasImageSource, width: 128, height: 128 };
        const f1 = { image: { id: 1 } as unknown as CanvasImageSource, width: 128, height: 128 };
        const seq = { frames: [f0, f1], frameDurationMs: 100, loop: true };
        expect(resolveSpriteFrame(seq, 50)).toBe(f0);
        expect(resolveSpriteFrame(seq, 150)).toBe(f1);
        expect(resolveSpriteFrame(seq, 250)).toBe(f0);

        // Verify unhyphenated sliderb0..1 and hyphenated sliderfollowcircle-0..1 loading from .osk
        const zip = buildStoredZip([
            { name: "sliderb0@2x.png", data: new Uint8Array([1]) },
            { name: "sliderb1@2x.png", data: new Uint8Array([2]) },
            { name: "sliderfollowcircle-0@2x.png", data: new Uint8Array([3]) },
            { name: "sliderfollowcircle-1@2x.png", data: new Uint8Array([4]) },
        ]);
        const osk = await loadSkinArchive(zip, "Animated.osk", {
            decodeSprite: async (_blob, _density, name) => ({
                asset: { image: { name } as unknown as CanvasImageSource, width: 128, height: 128 },
            }),
        });
        expect(osk.sequences.sliderBall?.frames).toHaveLength(2);
        expect(osk.sequences.sliderFollowCircle?.frames).toHaveLength(2);
        osk.dispose();

        // Verify SpriteSliderBall cycles frames & SpriteSliderFollowCircle pulses on ticks
        const { ctx: ballCtx } = mockCtx();
        const ball = new SpriteSliderBall(seq, { tint: false, flip: false });
        ball.draw(
            ballCtx,
            {
                position: { x: 100, y: 100 },
                radius: 64,
                colour: { red: 255, green: 255, blue: 255, alpha: 1 },
                startTime: 1000,
                endTime: 2000,
                timePreempt: 600,
                timeFadeIn: 400,
                hidden: false,
                rotation: 0,
                tickTimes: [1500],
            },
            1150
        );
        expect(vi.mocked(ballCtx.drawImage).mock.calls[0][0]).toBe(f1.image);

        const { ctx: fcCtx, calls: fcCalls } = mockCtx();
        const follow = new SpriteSliderFollowCircle(seq);
        const fcInput = {
            position: { x: 100, y: 100 },
            radius: 64,
            colour: { red: 255, green: 255, blue: 255, alpha: 1 },
            startTime: 1000,
            endTime: 2000,
            timePreempt: 600,
            timeFadeIn: 400,
            hidden: false,
            rotation: 0,
            tickTimes: [1500],
        };
        follow.draw(fcCtx, fcInput, 1400); // resting expanded (1.0)
        follow.draw(fcCtx, fcInput, 1540); // peak tick pulse (1.08)
        expect(fcCalls[1].w).toBeGreaterThan(fcCalls[0].w);

        const { ctx: arrowCtx, calls: arrowCalls } = mockCtx();
        const arrow = new SpriteReverseArrow(seq);
        const arrowInput = {
            position: { x: 100, y: 100 },
            radius: 64,
            colour: { red: 255, green: 255, blue: 255, alpha: 1 },
            startTime: 1600,
            endTime: 2000,
            timePreempt: 600,
            timeFadeIn: 400,
            hidden: false,
            rotation: 0,
            repeatIndex: 0,
            spanDuration: 400,
        };
        arrow.draw(arrowCtx, arrowInput, 1300); // beat pulse start (1.3x, fully visible)
        arrow.draw(arrowCtx, arrowInput, 1590); // near end of pulse (approx 1.0x)
        expect(arrowCalls[0].w).toBeGreaterThan(arrowCalls[1].w);
    });
});
