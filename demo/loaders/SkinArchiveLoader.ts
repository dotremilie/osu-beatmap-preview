import type { SkinColour, SpriteAsset, SpriteSequence } from "../../src";
import { openZipArchive, type ZipArchive, type ZipEntryRecord } from "./ZipArchive";

/** Matches osu!lazer LegacySkin.GetAnimation frame-length rules (AnimationFramerate or 1 loop/sec fallback). */
export function osuFrameDurationMs(frameCount: number, animationFramerate?: number, defaultFps?: number): number {
    if (animationFramerate !== undefined && Number.isFinite(animationFramerate) && animationFramerate > 0) {
        return 1000 / animationFramerate;
    }

    if (defaultFps !== undefined && defaultFps > 0) {
        return 1000 / defaultFps;
    }

    return 1000 / Math.max(1, frameCount);
}

function createSpriteSequence(frames: readonly SpriteAsset[], frameDurationMs: number, loop = true): SpriteSequence {
    return { frames, frameDurationMs: Math.max(1, frameDurationMs), loop };
}

export type SkinArchiveSpriteSlot =
    | "hitCircle"
    | "hitCircleOverlay"
    | "approachCircle"
    | "sliderHead"
    | "sliderHeadOverlay"
    | "sliderTail"
    | "sliderTailOverlay"
    | "sliderBall"
    | "sliderBallSpec"
    | "sliderFollowCircle"
    | "sliderTick"
    | "reverseArrow"
    | "followPoint"
    | "cursor"
    | "cursorMiddle"
    | "cursorTrail"
    | "spinnerTop"
    | "spinnerBottom"
    | "spinnerMiddle"
    | "spinnerMiddle2"
    | "spinnerGlow"
    | "spinnerBackground"
    | "spinnerCircle"
    | "spinnerMetre"
    | "spinnerApproachCircle";

export interface ParsedSkinIni {
    readonly name?: string;
    readonly author?: string;
    readonly hitCircleOverlayAboveNumber: boolean;
    readonly cursorCentre: boolean;
    readonly cursorExpand: boolean;
    readonly cursorRotate: boolean;
    readonly allowSliderBallTint: boolean;
    readonly sliderBallFlip: boolean;
    readonly animationFramerate?: number;
    readonly hitCirclePrefix: string;
    readonly hitCircleOverlap: number;
    readonly comboColours: readonly SkinColour[];
    readonly sliderBorder?: SkinColour;
    readonly sliderTrackOverride?: SkinColour;
}

export interface SkinArchive {
    readonly archiveName: string;
    readonly displayName: string;
    readonly author?: string;
    readonly hasSkinIni: boolean;
    readonly ini: ParsedSkinIni;
    readonly sprites: Readonly<Partial<Record<SkinArchiveSpriteSlot, SpriteAsset>>>;

    /** Keyframed sprite sequences (1+ frames) for animated skin elements. */
    readonly sequences: Readonly<Partial<Record<SkinArchiveSpriteSlot, SpriteSequence>>>;
    readonly hitCircleDigits: Readonly<Partial<Record<string, SpriteAsset>>>;
    readonly followPointFrames: readonly SpriteAsset[];
    readonly hitSounds: ReadonlyMap<string, ArrayBuffer>;
    readonly cursorTrailVisibleDiameter?: number;
    readonly spriteCount: number;
    readonly hitSoundCount: number;
    dispose(): void;
}

const utf8 = new TextDecoder("utf-8");

interface SlotSpec {
    readonly slot: SkinArchiveSpriteSlot;
    readonly baseName: string;

    /** Animated filename convention: "-" -> base-0..N, "" -> base0..N, undefined -> static only. */
    readonly sequenceSeparator?: "-" | "";
    readonly defaultFps?: number;
    readonly loop?: boolean;
}

const SLOT_SPECS: readonly SlotSpec[] = [
    { slot: "hitCircle", baseName: "hitcircle", sequenceSeparator: "-" },
    { slot: "hitCircleOverlay", baseName: "hitcircleoverlay", sequenceSeparator: "-" },
    { slot: "approachCircle", baseName: "approachcircle", sequenceSeparator: "-" },
    { slot: "sliderHead", baseName: "sliderstartcircle", sequenceSeparator: "-" },
    { slot: "sliderHeadOverlay", baseName: "sliderstartcircleoverlay", sequenceSeparator: "-" },
    { slot: "sliderTail", baseName: "sliderendcircle", sequenceSeparator: "-" },
    { slot: "sliderTailOverlay", baseName: "sliderendcircleoverlay", sequenceSeparator: "-" },
    { slot: "sliderBall", baseName: "sliderb", sequenceSeparator: "", defaultFps: 60 },
    { slot: "sliderBallSpec", baseName: "sliderb-spec" },
    { slot: "sliderFollowCircle", baseName: "sliderfollowcircle", sequenceSeparator: "-" },
    { slot: "sliderTick", baseName: "sliderscorepoint", sequenceSeparator: "-" },
    { slot: "reverseArrow", baseName: "reversearrow", sequenceSeparator: "-" },
    { slot: "followPoint", baseName: "followpoint", sequenceSeparator: "-", defaultFps: 60 },
    { slot: "cursor", baseName: "cursor", sequenceSeparator: "-" },
    { slot: "cursorMiddle", baseName: "cursormiddle" },
    { slot: "cursorTrail", baseName: "cursortrail", sequenceSeparator: "-" },
    { slot: "spinnerTop", baseName: "spinner-top" },
    { slot: "spinnerBottom", baseName: "spinner-bottom" },
    { slot: "spinnerMiddle", baseName: "spinner-middle" },
    { slot: "spinnerMiddle2", baseName: "spinner-middle2" },
    { slot: "spinnerGlow", baseName: "spinner-glow" },
    { slot: "spinnerBackground", baseName: "spinner-background" },
    { slot: "spinnerCircle", baseName: "spinner-circle" },
    { slot: "spinnerMetre", baseName: "spinner-metre" },
    { slot: "spinnerApproachCircle", baseName: "spinner-approachcircle" },
];

const HITSOUND_SETS = ["normal", "soft", "drum"] as const;
const HITSOUND_NAMES = ["hitnormal", "hitwhistle", "hitfinish", "hitclap", "slidertick"] as const;
const AUDIO_EXTS = ["wav", "ogg", "mp3"] as const;
const MAX_SEQUENCE_FRAMES = 64;

function parseRgbColour(raw: string): SkinColour | undefined {
    const parts = raw.split(",").map((part) => Number(part.trim()));
    if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) return undefined;
    const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

    return { red: clamp(parts[0]), green: clamp(parts[1]), blue: clamp(parts[2]), alpha: 1 };
}

function defaultSkinIni(): ParsedSkinIni {
    return {
        hitCircleOverlayAboveNumber: true,
        cursorCentre: true,
        cursorExpand: true,
        cursorRotate: true,
        allowSliderBallTint: false,
        sliderBallFlip: true,
        hitCirclePrefix: "default",
        hitCircleOverlap: -2,
        comboColours: [],
    };
}

/** Parses relevant [General], [Colours], and [Fonts] settings from an osu! skin.ini file. */
export function parseSkinIni(text: string): ParsedSkinIni {
    let section = "";
    let name: string | undefined;
    let author: string | undefined;
    let hitCircleOverlayAboveNumber = true;
    let cursorCentre = true;
    let cursorExpand = true;
    let cursorRotate = true;
    let allowSliderBallTint = false;
    let sliderBallFlip = true;
    let animationFramerate: number | undefined;
    let hitCirclePrefix = "default";
    let hitCircleOverlap = -2;
    let sliderBorder: SkinColour | undefined;
    let sliderTrackOverride: SkinColour | undefined;
    const combos = new Map<number, SkinColour>();

    const parseBool = (val: string) => val !== "0" && val.toLowerCase() !== "false";

    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.replace(/\/\/.*$/, "").trim();
        if (!line) continue;

        if (line.startsWith("[") && line.endsWith("]")) {
            section = line.slice(1, -1).trim().toLowerCase();
            continue;
        }

        const colon = line.indexOf(":");
        if (colon < 0) continue;
        const key = line.slice(0, colon).trim().toLowerCase();
        const value = line.slice(colon + 1).trim();

        if (section === "general") {
            if (key === "name" && value) name = value;
            else if (key === "author" && value) author = value;
            else if (key === "hitcircleoverlayabovenumber" || key === "hitcircleoverlayabovenumer") {
                hitCircleOverlayAboveNumber = parseBool(value);
            } else if (key === "cursorcentre" || key === "cursorcenter") {
                cursorCentre = parseBool(value);
            } else if (key === "cursorexpand") {
                cursorExpand = parseBool(value);
            } else if (key === "cursorrotate") {
                cursorRotate = parseBool(value);
            } else if (key === "allowsliderballtint") {
                allowSliderBallTint = parseBool(value);
            } else if (key === "sliderballflip") {
                sliderBallFlip = parseBool(value);
            } else if (key === "animationframerate") {
                const fps = Number(value);
                if (Number.isFinite(fps) && fps > 0) animationFramerate = fps;
            }
        } else if (section === "colours") {
            const comboMatch = key.match(/^combo(\d+)$/);

            if (comboMatch) {
                const colour = parseRgbColour(value);
                if (colour) combos.set(Number(comboMatch[1]), colour);
            } else if (key === "sliderborder") {
                sliderBorder = parseRgbColour(value);
            } else if (key === "slidertrackoverride") {
                sliderTrackOverride = parseRgbColour(value);
            }
        } else if (section === "fonts") {
            if (key === "hitcircleprefix" && value) {
                hitCirclePrefix = value.replace(/\\/g, "/");
            } else if (key === "hitcircleoverlap") {
                const overlap = Number(value);
                if (Number.isFinite(overlap)) hitCircleOverlap = overlap;
            }
        }
    }

    const comboColours = [...combos.entries()]
        .sort(([a], [b]) => a - b)
        .map(([, colour]) => colour);

    return {
        name,
        author,
        hitCircleOverlayAboveNumber,
        cursorCentre,
        cursorExpand,
        cursorRotate,
        allowSliderBallTint,
        sliderBallFlip,
        animationFramerate,
        hitCirclePrefix,
        hitCircleOverlap,
        comboColours,
        sliderBorder,
        sliderTrackOverride,
    };
}

function findSpriteEntry(zip: ZipArchive, baseNames: readonly string[]): { entry: ZipEntryRecord; density: 1 | 2 } | null {
    for (const base of baseNames) {
        for (const density of [2, 1] as const) {
            const suffix = density === 2 ? "@2x" : "";

            for (const ext of ["png", "webp", "jpg", "jpeg"]) {
                const entry = zip.findEntry(`${base}${suffix}.${ext}`);
                if (entry) return { entry, density };
            }
        }
    }

    return null;
}

/** Measures non-transparent logical diameter so blank 1x1 or padded cursortrail textures space accurately. */
function measureVisibleLogicalDiameter(image: HTMLImageElement, density: 1 | 2): number | undefined {
    if (typeof document === "undefined") return undefined;
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    if (w <= 0 || h <= 0 || w > 1024 || h > 1024) return undefined;

    try {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return undefined;
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(0, 0, w, h).data;
        let minX = w;
        let minY = h;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (data[(y * w + x) * 4 + 3] > 8) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        if (maxX < minX || maxY < minY) return 0;

        return Math.max(maxX - minX + 1, maxY - minY + 1) / density;
    } catch {
        return undefined;
    }
}

async function decodeSpriteBlob(
    blob: Blob,
    density: 1 | 2,
    measureBounds = false
): Promise<{ asset: SpriteAsset; objectUrl: string; visibleDiameter?: number }> {
    const objectUrl = URL.createObjectURL(blob);

    try {
        const image = new Image();
        image.src = objectUrl;
        await image.decode();

        if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
            throw new Error("Invalid sprite dimensions");
        }

        return {
            objectUrl,
            visibleDiameter: measureBounds ? measureVisibleLogicalDiameter(image, density) : undefined,
            asset: {
                image,
                width: Math.max(1, image.naturalWidth / density),
                height: Math.max(1, image.naturalHeight / density),
            },
        };
    } catch (error) {
        URL.revokeObjectURL(objectUrl);

        throw error;
    }
}

export interface LoadSkinArchiveOptions {
    /** Optional custom image decoder for non-DOM unit tests. */
    decodeSprite?: (
        blob: Blob,
        density: 1 | 2,
        name: string
    ) => Promise<{ asset: SpriteAsset; objectUrl?: string; visibleDiameter?: number }>;
}

/** Extracts skin.ini settings, animated sprite sequences, combo digits, spinners, and hitsounds from an .osk archive. */
export async function loadSkinArchive(
    buffer: ArrayBuffer,
    archiveName: string,
    options: LoadSkinArchiveOptions = {}
): Promise<SkinArchive> {
    const zip = openZipArchive(buffer, archiveName);
    const iniEntry = zip.findEntry("skin.ini");
    const hasSkinIni = iniEntry !== null;
    const ini: ParsedSkinIni = iniEntry
        ? parseSkinIni(utf8.decode(await zip.readEntryBytes(iniEntry)))
        : defaultSkinIni();

    const sprites: Partial<Record<SkinArchiveSpriteSlot, SpriteAsset>> = {};
    const sequences: Partial<Record<SkinArchiveSpriteSlot, SpriteSequence>> = {};
    const hitCircleDigits: Partial<Record<string, SpriteAsset>> = {};
    const hitSounds = new Map<string, ArrayBuffer>();
    const objectUrls: string[] = [];
    let cursorTrailVisibleDiameter: number | undefined;
    let totalFrameCount = 0;

    const decodeMatch = async (
        match: { entry: ZipEntryRecord; density: 1 | 2 },
        measureBounds = false
    ): Promise<{ asset: SpriteAsset; visibleDiameter?: number } | null> => {
        const blob = await zip.getFileBlob(match.entry.name);
        if (!blob) return null;

        try {
            const decoded = options.decodeSprite
                ? await options.decodeSprite(blob, match.density, match.entry.name)
                : await decodeSpriteBlob(blob, match.density, measureBounds);
            if (decoded.objectUrl) objectUrls.push(decoded.objectUrl);

            return { asset: decoded.asset, visibleDiameter: decoded.visibleDiameter };
        } catch {
            return null;
        }
    };

    try {
        // 1. Named sprites & numbered keyframe sequences
        for (const spec of SLOT_SPECS) {
            const frames: SpriteAsset[] = [];
            const measureBounds = spec.slot === "cursorTrail";

            if (spec.sequenceSeparator !== undefined) {
                for (let frame = 0; frame < MAX_SEQUENCE_FRAMES; frame++) {
                    const match = findSpriteEntry(zip, [`${spec.baseName}${spec.sequenceSeparator}${frame}`]);
                    if (!match) break;
                    const decoded = await decodeMatch(match, measureBounds && frame === 0);
                    if (!decoded) break;
                    frames.push(decoded.asset);
                    if (measureBounds && frame === 0) cursorTrailVisibleDiameter = decoded.visibleDiameter;
                }

                // Secondary hyphenated fallback for sliderb-0..N if sliderb0..N wasn't found.
                if (frames.length === 0 && spec.sequenceSeparator === "") {
                    for (let frame = 0; frame < MAX_SEQUENCE_FRAMES; frame++) {
                        const match = findSpriteEntry(zip, [`${spec.baseName}-${frame}`]);
                        if (!match) break;
                        const decoded = await decodeMatch(match, measureBounds && frame === 0);
                        if (!decoded) break;
                        frames.push(decoded.asset);
                    }
                }
            }

            if (frames.length === 0) {
                const single = findSpriteEntry(zip, [spec.baseName]);

                if (single) {
                    const decoded = await decodeMatch(single, measureBounds);

                    if (decoded) {
                        frames.push(decoded.asset);
                        if (measureBounds) cursorTrailVisibleDiameter = decoded.visibleDiameter;
                    }
                }
            }

            if (frames.length > 0) {
                sprites[spec.slot] = frames[0];
                const frameDurationMs = osuFrameDurationMs(frames.length, ini.animationFramerate, spec.defaultFps);
                sequences[spec.slot] = createSpriteSequence(frames, frameDurationMs, spec.loop ?? true);
                totalFrameCount += frames.length;
            }
        }

        // 2. Combo digit sprites (HitCirclePrefix-0..9, falling back to default-0..9)
        const prefixes = ini.hitCirclePrefix.toLowerCase() === "default" ? ["default"] : [ini.hitCirclePrefix, "default"];

        for (const prefix of prefixes) {
            let loadedAny = false;

            for (let d = 0; d <= 9; d++) {
                const match = findSpriteEntry(zip, [`${prefix}-${d}`]);
                if (!match) continue;
                const decoded = await decodeMatch(match);

                if (decoded) {
                    hitCircleDigits[String(d)] = decoded.asset;
                    totalFrameCount++;
                    loadedAny = true;
                }
            }

            if (loadedAny) break;
        }

        // 3. Skinned hitsound audio files (normal/soft/drum × hitnormal/whistle/finish/clap/slidertick)
        for (const set of HITSOUND_SETS) {
            for (const sound of HITSOUND_NAMES) {
                const key = `${set}-${sound}`;

                for (const ext of AUDIO_EXTS) {
                    const entry = zip.findEntry(`${key}.${ext}`);
                    if (!entry) continue;

                    try {
                        const raw = await zip.readEntryBytes(entry);

                        if (raw.byteLength > 0) {
                            const copy = new Uint8Array(raw.byteLength);
                            copy.set(raw);
                            hitSounds.set(key, copy.buffer);
                        }
                    } catch {
                        // Skip unreadable hitsound file
                    }

                    break;
                }
            }
        }
    } catch (error) {
        for (const url of objectUrls) URL.revokeObjectURL(url);

        throw error;
    }

    const followPointFrames = sequences.followPoint?.frames ?? [];
    const hitSoundCount = hitSounds.size;

    if (!hasSkinIni && totalFrameCount === 0 && hitSoundCount === 0) {
        for (const url of objectUrls) URL.revokeObjectURL(url);

        throw new Error(`No skin.ini, sprites, or hitsounds found inside ${archiveName}`);
    }

    const fallbackName = archiveName.replace(/\.osk$/i, "");
    let disposed = false;

    return {
        archiveName,
        displayName: ini.name || fallbackName,
        author: ini.author,
        hasSkinIni,
        ini,
        sprites,
        sequences,
        hitCircleDigits,
        followPointFrames,
        hitSounds,
        cursorTrailVisibleDiameter,
        spriteCount: totalFrameCount,
        hitSoundCount,
        dispose(): void {
            if (disposed) return;
            disposed = true;
            for (const url of objectUrls) URL.revokeObjectURL(url);
            objectUrls.length = 0;
        },
    };
}
