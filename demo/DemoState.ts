import { ModBitwise } from "osu-classes";
import type { SkinArchive } from "./loaders/SkinArchiveLoader";

export type ShowcaseBeatmapKey = "renatus" | "aspire" | "neto";
export type ModKey = "EZ" | "HR" | "HD" | "DT" | "HT";
export type SkinPresetKey = "argon" | "sprites" | "classic" | "default";
export type CircleArtworkMode = "argon" | "sprites" | "osk";
export type SliderBodyMode = "argon" | "classic" | "default";
export type ClassicTrackTint = "combo" | "slate" | "rose";
export type PalettePresetKey = "default" | "pastel" | "neon";

export interface DemoSkinConfig {
    preset: SkinPresetKey | "osk" | "custom";
    circleArtwork: CircleArtworkMode;
    sliderBody: SliderBodyMode;
    defaultBorderSize: number;
    classicTrackTint: ClassicTrackTint;
    showSliderTail: boolean;
    showFollowPoints: boolean;
    showSliderTicks: boolean;
    showReverseArrows: boolean;
    showApproachCircles: boolean;
    palette: PalettePresetKey;
    osk: SkinArchive | null;
}

export interface DemoAudioConfig {
    hasBeatmapAudio: boolean;
    hitSynthEnabled: boolean;
    volume: number;
    muted: boolean;
    offsetMs: number;
    preservesPitch: boolean;
}

export type BeatmapSource =
    | { readonly kind: "showcase"; readonly key: ShowcaseBeatmapKey }
    | { readonly kind: "osu"; readonly name: string }
    | { readonly kind: "osz"; readonly archiveName: string; readonly difficultyIndex: number; readonly hasBackground: boolean };

export interface DemoState {
    source: BeatmapSource;
    mods: number;
    autoplay: boolean;
    cursorTrail: boolean;
    backgroundDim: number;
    audio: DemoAudioConfig;
    timeline: {
        timeRange: number;
        beatSnapDivisor: number;
        objectRadius: number;
    };
    skin: DemoSkinConfig;
}

export interface ModDefinition {
    readonly key: ModKey;
    readonly flag: number;
    readonly excludes?: ModKey;
}

export const MOD_DEFINITIONS: readonly ModDefinition[] = [
    { key: "EZ", flag: ModBitwise.Easy, excludes: "HR" },
    { key: "HR", flag: ModBitwise.HardRock, excludes: "EZ" },
    { key: "HD", flag: ModBitwise.Hidden },
    { key: "DT", flag: ModBitwise.DoubleTime, excludes: "HT" },
    { key: "HT", flag: ModBitwise.HalfTime, excludes: "DT" },
];

const MOD_BY_KEY = new Map<ModKey, ModDefinition>(MOD_DEFINITIONS.map((def) => [def.key, def]));

export function toggleModFlag(currentMask: number, key: ModKey): number {
    const def = MOD_BY_KEY.get(key);
    if (!def) return currentMask;

    if ((currentMask & def.flag) !== 0) {
        return currentMask & ~def.flag;
    }

    let next = currentMask | def.flag;

    if (def.excludes) {
        const excluded = MOD_BY_KEY.get(def.excludes);
        if (excluded) next &= ~excluded.flag;
    }

    return next;
}

export function activeModKeys(mask: number): ModKey[] {
    return MOD_DEFINITIONS.filter((def) => (mask & def.flag) !== 0).map((def) => def.key);
}

export function parseModsQuery(value: string | null): number {
    if (!value) return 0;
    let mask = 0;

    for (const token of value.toUpperCase().split(/[,\s+]+/)) {
        const key = token.trim() as ModKey;
        const def = MOD_BY_KEY.get(key);
        if (!def || (mask & def.flag) !== 0) continue;
        mask = toggleModFlag(mask, key);
    }

    return mask;
}

export function formatModsQuery(mask: number): string {
    return activeModKeys(mask).join(",");
}

export function isSkinPresetKey(value: string | null): value is SkinPresetKey {
    return value === "argon" || value === "sprites" || value === "classic" || value === "default";
}

export function isShowcaseBeatmapKey(value: string | null): value is ShowcaseBeatmapKey {
    return value === "renatus" || value === "aspire" || value === "neto";
}

export function createSkinConfigForPreset(preset: SkinPresetKey, osk: SkinArchive | null = null): DemoSkinConfig {
    let sliderBody: SliderBodyMode = "argon";

    if (preset === "classic" || preset === "default") {
        sliderBody = preset;
    }

    return {
        preset,
        circleArtwork: preset === "argon" ? "argon" : "sprites",
        sliderBody,
        defaultBorderSize: 1,
        classicTrackTint: "combo",
        showSliderTail: preset !== "argon",
        showFollowPoints: true,
        showSliderTicks: true,
        showReverseArrows: true,
        showApproachCircles: true,
        palette: "default",
        osk,
    };
}

export function createSkinConfigForArchive(osk: SkinArchive): DemoSkinConfig {
    return {
        preset: "osk",
        circleArtwork: "osk",
        // Legacy .osk skins default to ClassicSliderBody in osu!lazer.
        sliderBody: "classic",
        defaultBorderSize: 1,
        classicTrackTint: "combo",
        showSliderTail: Boolean(osk.sprites.sliderTail),
        showFollowPoints: true,
        showSliderTicks: true,
        showReverseArrows: true,
        showApproachCircles: true,
        palette: "default",
        osk,
    };
}

export function createInitialDemoState(search: string): DemoState {
    const params = new URLSearchParams(search);
    const skinParam = params.get("skin");
    const mapParam = params.get("map");
    const preset: SkinPresetKey = isSkinPresetKey(skinParam) ? skinParam : "argon";
    const showcaseKey: ShowcaseBeatmapKey = isShowcaseBeatmapKey(mapParam) ? mapParam : "renatus";

    return {
        source: { kind: "showcase", key: showcaseKey },
        mods: parseModsQuery(params.get("mods")),
        autoplay: true,
        cursorTrail: true,
        backgroundDim: 65,
        audio: {
            hasBeatmapAudio: false,
            hitSynthEnabled: true,
            volume: 0.75,
            muted: false,
            offsetMs: 0,
            preservesPitch: false,
        },
        timeline: {
            timeRange: 4000,
            beatSnapDivisor: 4,
            objectRadius: 16,
        },
        skin: createSkinConfigForPreset(preset),
    };
}

export function buildQueryString(state: DemoState): string {
    const params = new URLSearchParams();

    if (state.source.kind === "showcase" && state.source.key !== "renatus") {
        params.set("map", state.source.key);
    }

    if (state.skin.preset !== "custom" && state.skin.preset !== "osk" && state.skin.preset !== "argon") {
        params.set("skin", state.skin.preset);
    }

    const mods = formatModsQuery(state.mods);
    if (mods) params.set("mods", mods);
    const query = params.toString();

    return query ? `?${query}` : "";
}
