import "../assets/fonts/torus.css";
import "./styles/tokens.css";
import "./styles/components.css";
import "./styles/layout.css";
import logoUrl from "../assets/logo-128.png?url";
import { BeatmapLoader, StandardBeatmapPreviewer, StandardTimelinePreviewer, type PreparedBeatmap } from "../src";
import PlaybackController from "./PlaybackController";
import TimelineInteraction from "./TimelineInteraction";
import { renderPreviewFrame } from "./PreviewFrame";
import LatestBeatmapLoad from "./LatestBeatmapLoad";
import { buildDemoSkin } from "./skins";
import {
    MOD_DEFINITIONS,
    buildQueryString,
    createInitialDemoState,
    createSkinConfigForArchive,
    createSkinConfigForPreset,
    toggleModFlag,
    type ModKey,
    type ShowcaseBeatmapKey,
} from "./DemoState";
import { loadBeatmapArchive, type BeatmapArchive } from "./loaders/BeatmapArchiveLoader";
import { loadSkinArchive, type SkinArchive } from "./loaders/SkinArchiveLoader";
import AudioTrackClock from "./audio/AudioTrackClock";
import HitSoundPlayer from "./audio/HitSoundPlayer";
import StatusNotice from "./ui/StatusNotice";
import FileDropInteraction from "./ui/FileDropInteraction";
import BeatmapInfoView from "./ui/BeatmapInfoView";
import SkinControls, { syncSliderFill } from "./ui/SkinControls";

const SHOWCASE_BEATMAPS = {
    renatus: {
        load: () => import("./beatmaps/Renatus.osu?raw").then((m) => m.default),
        title: "Renatus",
        meta: "Soleily · Insane · 182 BPM",
    },
    aspire: {
        load: () => import("./beatmaps/aspire.osu?raw").then((m) => m.default),
        title: "The Solace of Oblivion",
        meta: "Helblinde · Aspire · 195 BPM",
    },
    neto: {
        load: () => import("./beatmaps/neto.osu?raw").then((m) => m.default),
        title: "Elusion",
        meta: "Yousei Teikoku · Net0's Extra · 210 BPM",
    },
} as const;

const TIMELINE_WIDTH = 640;

const PAUSE_PATH = '<path d="M6 19h4V5H6v14Zm8-14v14h4V5h-4Z" />';
const PLAY_PATH = '<path d="M8 5v14l11-7L8 5Z" />';
const VOLUME_ON_PATH =
    '<path d="M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77Z" />';
const VOLUME_OFF_PATH =
    '<path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63Zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71ZM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3ZM12 4 9.91 6.09 12 8.18V4Z" />';

function getElement<T extends HTMLElement>(id: string): T {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Missing #${id}`);

    return element as T;
}

function formatTime(milliseconds: number): string {
    const clamped = Math.max(0, milliseconds);
    const minutes = Math.floor(clamped / 60_000);
    const seconds = Math.floor((clamped % 60_000) / 1000);
    const millis = Math.floor(clamped % 1000);

    return `${minutes}:${seconds.toString().padStart(2, "0")}.${millis.toString().padStart(3, "0")}`;
}

function formatWindow(timeRangeMs: number): string {
    return timeRangeMs < 1000 ? `${Math.round(timeRangeMs)} ms` : `${(timeRangeMs / 1000).toFixed(1)} s`;
}

function timelineHeightForRadius(radius: number): number {
    return Math.ceil(radius * 2 + 14);
}

function getDpr(): number {
    return Math.min(globalThis.devicePixelRatio ?? 1, 2);
}

async function main(): Promise<void> {
    const state = createInitialDemoState(location.search);
    const events = new AbortController();
    const signal = events.signal;

    // Bind logo image asset via Vite-resolved URL
    getElement<HTMLImageElement>("brand-logo").src = logoUrl;

    const canvas = getElement<HTMLCanvasElement>("preview");
    const previewStage = getElement<HTMLElement>("preview-stage");
    const stageViewport = getElement<HTMLElement>("stage-viewport");
    const stageBgImage = getElement<HTMLImageElement>("stage-bg-image");
    const stageBgDim = getElement<HTMLElement>("stage-bg-dim");
    const fullscreenButton = getElement<HTMLButtonElement>("fullscreen");
    const fsPlayButton = getElement<HTMLButtonElement>("fs-play");
    const fsTime = getElement<HTMLElement>("fs-time");
    const timelineCanvas = getElement<HTMLCanvasElement>("hitobject-timeline");
    const timelineWindowLabel = getElement<HTMLElement>("timeline-window");
    const playButton = getElement<HTMLButtonElement>("play");
    const playIcon = getElement<HTMLElement>("play-icon");
    const playLabel = getElement<HTMLElement>("play-label");
    const restartButton = getElement<HTMLButtonElement>("restart");
    const previewJumpButton = getElement<HTMLButtonElement>("preview-jump");
    const positionSlider = getElement<HTMLInputElement>("timeline");
    const zoomInButton = getElement<HTMLButtonElement>("zoom-in");
    const zoomOutButton = getElement<HTMLButtonElement>("zoom-out");
    const beatSnapSelect = getElement<HTMLSelectElement>("beat-snap");
    const objectRadiusSlider = getElement<HTMLInputElement>("object-radius");
    const currentTimeLabel = getElement<HTMLElement>("current-time");
    const durationLabel = getElement<HTMLElement>("duration");
    const fileInput = getElement<HTMLInputElement>("beatmap-file");
    const muteButton = getElement<HTMLButtonElement>("mute");
    const muteIcon = getElement<HTMLElement>("mute-icon");
    const volumeSlider = getElement<HTMLInputElement>("volume");
    const beatmapList = getElement<HTMLElement>("beatmap-list");
    const beatmapSectionTitle = getElement<HTMLElement>("beatmap-section-title");
    const oszBanner = getElement<HTMLElement>("osz-banner");
    const oszBannerMeta = getElement<HTMLElement>("osz-banner-meta");
    const closeOszButton = getElement<HTMLButtonElement>("btn-close-osz");
    const hitSynthSwitch = getElement<HTMLButtonElement>("sw-hit-synth");
    const offsetSlider = getElement<HTMLInputElement>("offset-slider");
    const offsetValue = getElement<HTMLElement>("offset-value");
    const preservePitchRow = getElement<HTMLElement>("row-preserve-pitch");
    const preservePitchSwitch = getElement<HTMLButtonElement>("sw-preserve-pitch");
    const autoplaySwitch = getElement<HTMLButtonElement>("sw-autoplay");
    const trailRow = getElement<HTMLElement>("row-trail");
    const trailSwitch = getElement<HTMLButtonElement>("sw-trail");
    const bgDimRow = getElement<HTMLElement>("row-bg-dim");
    const bgDimSlider = getElement<HTMLInputElement>("bg-dim-slider");
    const bgDimValue = getElement<HTMLElement>("bg-dim-value");
    const statusNotice = new StatusNotice(getElement<HTMLElement>("snackbar"));

    const beatmapLoader = new BeatmapLoader();
    const loadRequest = new LatestBeatmapLoad();
    const hitSoundPlayer = new HitSoundPlayer();
    const audioClock = new AudioTrackClock(() => {
        if (playback.playing) {
            playback.seek(0);
            void audioClock.play(0);
        }
    });

    let currentPrepared: PreparedBeatmap | null = null;
    let currentOsz: BeatmapArchive | null = null;
    let mountedOsk: SkinArchive | null = state.skin.osk;
    let backgroundObjectUrl: string | null = null;
    let skinRebuildSequence = 0;
    let oszMediaSequence = 0;
    let borderRebuildTimer: number | undefined;
    let disposed = false;
    let resizePending = false;
    let displayedDuration: number | undefined;
    let displayedPlaying: boolean | undefined;

    const initialSkin = await buildDemoSkin(state.skin);
    let preview = new StandardBeatmapPreviewer(canvas, {
        skin: initialSkin,
        autoplay: state.autoplay,
        cursorTrail: state.cursorTrail,
        width: 640,
        height: 480,
        devicePixelRatio: getDpr(),
    });
    let timelinePreview = new StandardTimelinePreviewer(timelineCanvas, {
        skin: initialSkin,
        width: TIMELINE_WIDTH,
        height: timelineHeightForRadius(state.timeline.objectRadius),
        timeRange: state.timeline.timeRange,
        beatSnapDivisor: state.timeline.beatSnapDivisor,
        objectRadius: state.timeline.objectRadius,
        devicePixelRatio: getDpr(),
    });

    const playback = new PlaybackController(render, syncPlaybackControls);
    playback.setExternalClock(() => audioClock.getPlaybackTimeMs());

    let timelineInput = new TimelineInteraction(timelineCanvas, timelinePreview, playback, TIMELINE_WIDTH, syncZoomControls, seekAll);

    const beatmapInfo = new BeatmapInfoView(
        {
            title: getElement<HTMLElement>("title"),
            version: getElement<HTMLElement>("version"),
            subtitle: getElement<HTMLElement>("artist"),
            cs: getElement<HTMLElement>("stat-cs"),
            ar: getElement<HTMLElement>("stat-ar"),
            od: getElement<HTMLElement>("stat-od"),
            hp: getElement<HTMLElement>("stat-hp"),
            bpm: getElement<HTMLElement>("stat-bpm"),
            bpmPill: getElement<HTMLElement>("pill-bpm"),
            objects: getElement<HTMLElement>("stat-objects"),
            objectsPill: getElement<HTMLElement>("pill-objects"),
            stageBadges: getElement<HTMLElement>("stage-badges"),
            modsSummary: getElement<HTMLElement>("mods-summary"),
            audioSourceHint: getElement<HTMLElement>("audio-source-hint"),
            bookmarksRow: getElement<HTMLElement>("bookmarks-row"),
        },
        (playbackMs) => seekAll(playbackMs)
    );

    const skinControls = new SkinControls(
        getElement<HTMLElement>("panel-skins"),
        {
            onPreset: (preset) => {
                state.skin = {
                    ...createSkinConfigForPreset(preset, null),
                    palette: state.skin.palette,
                };
                hitSoundPlayer.setSkinSamples(null);
                skinControls.sync(state.skin);
                syncUrlQuery();
                void rebuildViewsWithSkin();
            },
            onSliderBody: (body) => {
                state.skin.sliderBody = body;
                if (state.skin.circleArtwork !== "osk") state.skin.preset = "custom";
                skinControls.sync(state.skin);
                syncUrlQuery();
                void rebuildViewsWithSkin();
            },
            onClassicTrack: (tint) => {
                state.skin.classicTrackTint = tint;
                if (state.skin.circleArtwork !== "osk") state.skin.preset = "custom";
                skinControls.sync(state.skin);
                syncUrlQuery();
                void rebuildViewsWithSkin();
            },
            onDefaultBorderSize: (size) => {
                state.skin.defaultBorderSize = size;
                if (state.skin.circleArtwork !== "osk") state.skin.preset = "custom";
                skinControls.sync(state.skin);
                syncUrlQuery();
                if (borderRebuildTimer !== undefined) window.clearTimeout(borderRebuildTimer);
                borderRebuildTimer = window.setTimeout(() => {
                    borderRebuildTimer = undefined;
                    void rebuildViewsWithSkin();
                }, 60);
            },
            onAppearanceToggle: (key, enabled) => {
                state.skin[key] = enabled;
                if (state.skin.circleArtwork !== "osk") state.skin.preset = "custom";
                skinControls.sync(state.skin);
                syncUrlQuery();
                void rebuildViewsWithSkin();
            },
            onPalette: (palette) => {
                state.skin.palette = palette;
                skinControls.sync(state.skin);
                void rebuildViewsWithSkin();
            },
            onImportSkinArchive: (file) => {
                void openOskFile(file);
            },
            onClearSkinArchive: () => {
                state.skin = createSkinConfigForPreset("argon", null);
                hitSoundPlayer.setSkinSamples(null);
                skinControls.sync(state.skin);
                syncUrlQuery();
                void rebuildViewsWithSkin().then((ok) => {
                    if (ok) statusNotice.show("Restored built-in Argon skin");
                });
            },
        },
        signal
    );

    const fileDrop = new FileDropInteraction(getElement<HTMLElement>("drop-scrim"), {
        onBeatmapFile: (file) => void openBeatmapOrArchiveFile(file),
        onSkinArchive: (file) => void openOskFile(file),
        onUnsupported: () => statusNotice.show("Drop a .osu beatmap, .osz beatmapset, or .osk skin archive", true),
    });

    // Unlock Web Audio on first user interaction
    const unlockAudioOnGesture = () => {
        hitSoundPlayer.unlock();

        if (playback.playing && audioClock.hasTrack && audioClock.getPlaybackTimeMs() === null) {
            void audioClock.play(playback.position);
        }
    };

    window.addEventListener("pointerdown", unlockAudioOnGesture, { passive: true, signal });
    window.addEventListener("keydown", unlockAudioOnGesture, { passive: true, signal });

    // Tabs (with arrow-key accessibility)
    const tabButtons = [getElement<HTMLButtonElement>("tab-play"), getElement<HTMLButtonElement>("tab-skins")];
    const tabPanels = [getElement<HTMLElement>("panel-play"), getElement<HTMLElement>("panel-skins")];

    const selectTab = (index: number) => {
        tabButtons.forEach((btn, i) => {
            btn.setAttribute("aria-selected", String(i === index));
            tabPanels[i].hidden = i !== index;
        });
    };

    tabButtons.forEach((btn, index) => {
        btn.addEventListener("click", () => selectTab(index), { signal });
        btn.addEventListener(
            "keydown",
            (event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + tabButtons.length) % tabButtons.length;
                    selectTab(next);
                    tabButtons[next].focus();
                }
            },
            { signal }
        );
    });

    // Mod chips
    const modChips = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-mod]"));

    for (const chip of modChips) {
        chip.addEventListener(
            "click",
            () => {
                const modKey = chip.dataset.mod as ModKey;
                state.mods = toggleModFlag(state.mods, modKey);
                syncModChips();
                syncUrlQuery();
                reapplyModsInPlace();
            },
            { signal }
        );
    }

    // Audio & Playfield switches / sliders
    hitSynthSwitch.addEventListener(
        "click",
        () => {
            state.audio.hitSynthEnabled = !state.audio.hitSynthEnabled;
            hitSoundPlayer.setEnabled(state.audio.hitSynthEnabled);
            hitSynthSwitch.setAttribute("aria-checked", String(state.audio.hitSynthEnabled));
            beatmapInfo.updateStatusBadges(state, currentPrepared?.clockRate ?? 1);
        },
        { signal }
    );

    offsetSlider.addEventListener(
        "input",
        () => {
            state.audio.offsetMs = Number(offsetSlider.value);
            offsetValue.textContent = `${state.audio.offsetMs > 0 ? "+" : ""}${state.audio.offsetMs} ms`;
            syncSliderFill(offsetSlider);
            audioClock.setOffsetMs(state.audio.offsetMs);
        },
        { signal }
    );

    preservePitchSwitch.addEventListener(
        "click",
        () => {
            state.audio.preservesPitch = !state.audio.preservesPitch;
            preservePitchSwitch.setAttribute("aria-checked", String(state.audio.preservesPitch));
            audioClock.setPreservesPitch(state.audio.preservesPitch);
        },
        { signal }
    );

    autoplaySwitch.addEventListener(
        "click",
        () => {
            state.autoplay = !state.autoplay;
            autoplaySwitch.setAttribute("aria-checked", String(state.autoplay));
            trailRow.dataset.disabled = String(!state.autoplay);
            preview.autoplay = state.autoplay;
            playback.invalidate();
        },
        { signal }
    );

    trailSwitch.addEventListener(
        "click",
        () => {
            state.cursorTrail = !state.cursorTrail;
            trailSwitch.setAttribute("aria-checked", String(state.cursorTrail));
            preview.cursorTrail = state.cursorTrail;
            playback.invalidate();
        },
        { signal }
    );

    bgDimSlider.addEventListener(
        "input",
        () => {
            state.backgroundDim = Number(bgDimSlider.value);
            bgDimValue.textContent = `${state.backgroundDim}%`;
            stageBgDim.style.setProperty("--bg-dim", String(state.backgroundDim / 100));
            syncSliderFill(bgDimSlider);
        },
        { signal }
    );

    // Transport & Volume controls
    playButton.addEventListener("click", togglePlayback, { signal });
    fsPlayButton.addEventListener("click", togglePlayback, { signal });
    restartButton.addEventListener(
        "click",
        () => {
            timelineInput.finish();
            hitSoundPlayer.resetCursor();
            playback.seek(0);
            playback.setPlaying(true);
            if (audioClock.hasTrack) void audioClock.play(0);
        },
        { signal }
    );
    previewJumpButton.addEventListener("click", jumpToPreviewPoint, { signal });

    positionSlider.addEventListener(
        "input",
        () => {
            seekAll(Number(positionSlider.value));
        },
        { signal }
    );

    muteButton.addEventListener("click", toggleMute, { signal });
    volumeSlider.addEventListener(
        "input",
        () => {
            state.audio.volume = Number(volumeSlider.value) / 100;

            if (state.audio.muted && state.audio.volume > 0) {
                state.audio.muted = false;
                syncMuteButton();
            }

            syncSliderFill(volumeSlider);
            audioClock.setVolume(state.audio.volume);
            hitSoundPlayer.setVolume(state.audio.volume);
            beatmapInfo.updateStatusBadges(state, currentPrepared?.clockRate ?? 1);
        },
        { signal }
    );

    // Timeline controls
    zoomInButton.addEventListener("click", () => timelineInput.zoom(1.5), { signal });
    zoomOutButton.addEventListener("click", () => timelineInput.zoom(1 / 1.5), { signal });
    beatSnapSelect.addEventListener(
        "change",
        () => {
            state.timeline.beatSnapDivisor = Number(beatSnapSelect.value);
            timelinePreview.beatSnapDivisor = state.timeline.beatSnapDivisor;
            playback.invalidate();
        },
        { signal }
    );
    objectRadiusSlider.addEventListener(
        "input",
        () => {
            syncSliderFill(objectRadiusSlider);
            const radius = Number(objectRadiusSlider.value);
            if (!Number.isFinite(radius)) return;
            state.timeline.objectRadius = radius;
            timelinePreview.objectRadius = radius;
            timelinePreview.resize(TIMELINE_WIDTH, timelineHeightForRadius(radius), getDpr());
            playback.invalidate();
        },
        { signal }
    );

    // File picker (.osu / .osz) & Close .osz
    fileInput.addEventListener(
        "change",
        () => {
            const file = fileInput.files?.[0];
            fileInput.value = "";
            if (file) void openBeatmapOrArchiveFile(file);
        },
        { signal }
    );

    closeOszButton.addEventListener(
        "click",
        () => {
            clearOszResources();
            void loadShowcase("renatus");
        },
        { signal }
    );

    // Fullscreen & ResizeObserver
    fullscreenButton.disabled = !document.fullscreenEnabled;
    fullscreenButton.addEventListener("click", toggleFullscreen, { signal });
    document.addEventListener(
        "fullscreenchange",
        () => {
            const fullscreen = document.fullscreenElement === previewStage;
            fullscreenButton.setAttribute("aria-pressed", String(fullscreen));
            resizePreview();
            playback.invalidate();
        },
        { signal }
    );

    const resizeObserver = new ResizeObserver(() => {
        resizePending = true;
        playback.invalidate();
    });
    resizeObserver.observe(stageViewport);
    window.addEventListener("resize", resizePreview, { signal });

    // Global keyboard shortcuts
    document.addEventListener(
        "keydown",
        (event) => {
            if (
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                event.target instanceof HTMLInputElement ||
                event.target instanceof HTMLSelectElement ||
                event.target instanceof HTMLTextAreaElement ||
                (event.target instanceof HTMLElement && event.target.isContentEditable)
            ) {
                return;
            }

            if (event.code === "Space") {
                if (event.target instanceof HTMLButtonElement) return;
                event.preventDefault();
                togglePlayback();
            } else if (event.key === "f" || event.key === "F") {
                event.preventDefault();
                void toggleFullscreen();
            } else if (event.key === "r" || event.key === "R") {
                event.preventDefault();
                restartButton.click();
            } else if (event.key === "m" || event.key === "M") {
                event.preventDefault();
                toggleMute();
            }
        },
        { signal }
    );

    // Sync initial static UI controls
    syncSliderFill(objectRadiusSlider);
    syncSliderFill(offsetSlider);
    syncSliderFill(volumeSlider);
    syncSliderFill(bgDimSlider);
    stageBgDim.style.setProperty("--bg-dim", String(state.backgroundDim / 100));
    syncModChips();
    syncMuteButton();
    skinControls.sync(state.skin);
    renderBeatmapList();
    syncPlaybackControls();
    syncZoomControls();

    // Load initial showcase beatmap
    if (state.source.kind === "showcase") {
        void loadShowcase(state.source.key);
    }

    function syncUrlQuery(): void {
        const nextQuery = buildQueryString(state);
        const nextUrl = `${location.pathname}${nextQuery}${location.hash}`;

        if (nextUrl !== `${location.pathname}${location.search}${location.hash}`) {
            history.replaceState(null, "", nextUrl);
        }
    }

    const modFlagsByKey = new Map(MOD_DEFINITIONS.map((def) => [def.key, def.flag]));

    function syncModChips(): void {
        for (const chip of modChips) {
            const flag = modFlagsByKey.get(chip.dataset.mod as ModKey) ?? 0;
            chip.setAttribute("aria-pressed", String((state.mods & flag) !== 0));
        }
    }

    function syncMuteButton(): void {
        muteButton.setAttribute("aria-pressed", String(state.audio.muted));
        muteIcon.innerHTML = state.audio.muted ? VOLUME_OFF_PATH : VOLUME_ON_PATH;
        audioClock.setMuted(state.audio.muted);
        hitSoundPlayer.setMuted(state.audio.muted);
    }

    function toggleMute(): void {
        state.audio.muted = !state.audio.muted;
        syncMuteButton();
        beatmapInfo.updateStatusBadges(state, currentPrepared?.clockRate ?? 1);
    }

    async function toggleFullscreen(): Promise<void> {
        if (!document.fullscreenEnabled) return;

        try {
            if (document.fullscreenElement === previewStage) {
                await document.exitFullscreen();
            } else {
                await previewStage.requestFullscreen();
            }
        } catch {
            statusNotice.show("Could not change fullscreen mode", true);
        }
    }

    function renderBeatmapList(): void {
        const frag = document.createDocumentFragment();

        if (currentOsz && state.source.kind === "osz") {
            beatmapSectionTitle.textContent = `Difficulties (${currentOsz.difficulties.length})`;
            oszBanner.hidden = false;
            const extras = [state.audio.hasBeatmapAudio ? "Audio" : "", state.source.hasBackground ? "BG" : ""].filter(Boolean).join(" & ");
            oszBannerMeta.textContent = extras ? `${currentOsz.archiveName} · ${extras}` : currentOsz.archiveName;

            currentOsz.difficulties.forEach((diff, index) => {
                const selected = state.source.kind === "osz" && state.source.difficultyIndex === index;
                const btn = createBeatmapCard(diff.version, [diff.artist, diff.creator].filter(Boolean).join(" · "), selected, () => {
                    void selectOszDifficulty(index);
                });
                frag.appendChild(btn);
            });
        } else {
            beatmapSectionTitle.textContent = "Beatmaps";
            oszBanner.hidden = true;
            (Object.keys(SHOWCASE_BEATMAPS) as ShowcaseBeatmapKey[]).forEach((key) => {
                const info = SHOWCASE_BEATMAPS[key];
                const selected = state.source.kind === "showcase" && state.source.key === key;
                const btn = createBeatmapCard(info.title, info.meta, selected, () => {
                    void loadShowcase(key);
                });
                frag.appendChild(btn);
            });
        }

        beatmapList.replaceChildren(frag);
    }

    function createBeatmapCard(titleText: string, metaText: string, active: boolean, onClick: () => void): HTMLButtonElement {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "beatmap-card";
        btn.setAttribute("aria-pressed", String(active));

        const info = document.createElement("span");
        info.className = "beatmap-card__info";
        const t = document.createElement("span");
        t.className = "beatmap-card__title";
        t.textContent = titleText;
        const m = document.createElement("span");
        m.className = "beatmap-card__meta";
        m.textContent = metaText;
        info.append(t, m);

        const dot = document.createElement("span");
        dot.className = "beatmap-card__dot";
        dot.setAttribute("aria-hidden", "true");

        btn.append(info, dot);
        btn.addEventListener("click", onClick);

        return btn;
    }

    function clearBackground(): void {
        previewStage.dataset.hasBg = "false";
        stageBgImage.removeAttribute("src");
        bgDimRow.dataset.disabled = "true";

        if (backgroundObjectUrl) {
            URL.revokeObjectURL(backgroundObjectUrl);
            backgroundObjectUrl = null;
        }
    }

    function clearOszResources(): void {
        oszMediaSequence++;
        currentOsz = null;
        audioClock.clear();
        clearBackground();
        state.audio.hasBeatmapAudio = false;
        preservePitchRow.dataset.disabled = "true";
    }

    function attachPreparedBeatmap(prepared: PreparedBeatmap): void {
        currentPrepared = prepared;
        preview.loadPreparedBeatmap(prepared);
        timelineInput.finish();
        timelinePreview.loadPreparedBeatmap(prepared);
        hitSoundPlayer.loadPreparedBeatmap(prepared);
        audioClock.setClockRate(prepared.clockRate);

        const beatmap = prepared.beatmap;
        const duration = Math.max(1, beatmap.totalLength);
        positionSlider.max = String(Math.round(duration));
        timelineCanvas.setAttribute("aria-valuemax", String(Math.round(duration)));

        beatmapInfo.update(prepared, state);

        const previewBeatmapMs = beatmap.general.previewTime >= 0 ? beatmap.general.previewTime : (beatmap.hitObjects[0]?.startTime ?? 0);
        playback.load(duration, previewBeatmapMs / prepared.clockRate);
    }

    function reapplyModsInPlace(): void {
        if (!currentPrepared) return;
        const beatmapTimeMs = playback.position * currentPrepared.clockRate;
        const nextPrepared = beatmapLoader.loadBeatmap(currentPrepared, { mods: state.mods });
        const nextDuration = Math.max(1, nextPrepared.beatmap.totalLength);
        const nextPlaybackMs = beatmapTimeMs / nextPrepared.clockRate;

        currentPrepared = nextPrepared;
        preview.loadPreparedBeatmap(nextPrepared);
        timelinePreview.loadPreparedBeatmap(nextPrepared);
        hitSoundPlayer.loadPreparedBeatmap(nextPrepared);
        audioClock.setClockRate(nextPrepared.clockRate);

        positionSlider.max = String(Math.round(nextDuration));
        timelineCanvas.setAttribute("aria-valuemax", String(Math.round(nextDuration)));
        beatmapInfo.update(nextPrepared, state);

        playback.updateTiming(nextDuration, nextPlaybackMs);

        if (audioClock.hasTrack) {
            audioClock.seek(nextPlaybackMs);
        }
    }

    async function loadShowcase(key: ShowcaseBeatmapKey): Promise<void> {
        const info = SHOWCASE_BEATMAPS[key];
        await loadRequest.run(
            info.load,
            (text) => {
                clearOszResources();
                state.source = { kind: "showcase", key };
                const prepared = beatmapLoader.loadBeatmapText(text, { mods: state.mods });
                attachPreparedBeatmap(prepared);
                renderBeatmapList();
                syncUrlQuery();
            },
            showError
        );
    }

    async function openBeatmapOrArchiveFile(file: File): Promise<void> {
        if (/\.osk$/i.test(file.name)) {
            await openOskFile(file);

            return;
        }

        if (/\.osz$/i.test(file.name)) {
            await loadOszFile(file);

            return;
        }

        await loadRequest.run(
            () => file.text(),
            (text) => {
                clearOszResources();
                state.source = { kind: "osu", name: file.name };
                const prepared = beatmapLoader.loadBeatmapText(text, { mods: state.mods });
                attachPreparedBeatmap(prepared);
                renderBeatmapList();
                syncUrlQuery();
                statusNotice.show(`Loaded ${prepared.beatmap.metadata.title || file.name}`);
            },
            showError
        );
    }

    async function loadOszFile(file: File): Promise<void> {
        loadRequest.cancel();
        const seq = ++oszMediaSequence;

        try {
            const archive = await loadBeatmapArchive(await file.arrayBuffer(), file.name);
            if (disposed || seq !== oszMediaSequence) return;
            clearOszResources();
            currentOsz = archive;
            const loaded = await selectOszDifficulty(0, true);

            if (loaded && !disposed) {
                statusNotice.show(`Loaded ${archive.archiveName} (${archive.difficulties.length} ${archive.difficulties.length === 1 ? "difficulty" : "difficulties"})`);
            }
        } catch (error) {
            if (!disposed && seq === oszMediaSequence) showError(error);
        }
    }

    async function selectOszDifficulty(index: number, isInitialLoad = false): Promise<boolean> {
        if (!currentOsz || disposed) return false;
        const archive = currentOsz;
        const diff = archive.difficulties[index];
        if (!diff) return false;

        loadRequest.cancel();
        const mediaSeq = ++oszMediaSequence;

        try {
            const prepared = beatmapLoader.loadBeatmapText(diff.text, { mods: state.mods });

            // Extract background and audio concurrently from the archive before mutating view state.
            const bgPath = prepared.beatmap.events.backgroundPath;
            const audioPath = prepared.beatmap.general.audioFilename;
            const [bgBlob, audioBlob] = await Promise.all([
                bgPath ? archive.getFileBlob(bgPath) : Promise.resolve(null),
                audioPath ? archive.getFileBlob(audioPath) : Promise.resolve(null),
            ]);
            if (disposed || mediaSeq !== oszMediaSequence) return false;

            let hasBeatmapAudio = false;
            let audioWarning: string | null = null;

            if (audioBlob) {
                try {
                    await audioClock.loadBlob(audioBlob);
                    if (disposed || mediaSeq !== oszMediaSequence) return false;
                    hasBeatmapAudio = audioClock.hasTrack;
                } catch {
                    if (disposed || mediaSeq !== oszMediaSequence) return false;
                    audioClock.clear();
                    audioWarning = "Could not decode beatmap audio; using hit sounds instead";
                }
            } else {
                audioClock.clear();
            }

            state.audio.hasBeatmapAudio = hasBeatmapAudio;
            preservePitchRow.dataset.disabled = String(!hasBeatmapAudio);

            clearBackground();
            const hasBackground = Boolean(bgBlob);

            if (bgBlob) {
                backgroundObjectUrl = URL.createObjectURL(bgBlob);
                stageBgImage.src = backgroundObjectUrl;
                previewStage.dataset.hasBg = "true";
                bgDimRow.dataset.disabled = "false";
            }

            state.source = { kind: "osz", archiveName: archive.archiveName, difficultyIndex: index, hasBackground };

            attachPreparedBeatmap(prepared);
            renderBeatmapList();
            if (isInitialLoad) syncUrlQuery();

            if (audioClock.hasTrack && playback.playing) {
                void audioClock.play(playback.position);
            }

            if (audioWarning) statusNotice.show(audioWarning, true);

            return true;
        } catch (error) {
            if (!disposed && mediaSeq === oszMediaSequence) showError(error);

            return false;
        }
    }

    async function openOskFile(file: File): Promise<void> {
        const seq = ++skinRebuildSequence;

        try {
            const loadedOsk = await loadSkinArchive(await file.arrayBuffer(), file.name);

            if (disposed || seq !== skinRebuildSequence) {
                loadedOsk.dispose();

                return;
            }

            state.skin = createSkinConfigForArchive(loadedOsk);
            hitSoundPlayer.setSkinSamples(loadedOsk.hitSounds);
            skinControls.sync(state.skin);
            syncUrlQuery();
            const rebuilt = await rebuildViewsWithSkin();
            if (!rebuilt || disposed) return;
            const parts = [
                `${loadedOsk.spriteCount} sprites`,
                loadedOsk.hitSoundCount > 0 ? `${loadedOsk.hitSoundCount} hitsounds` : "",
            ].filter(Boolean);
            statusNotice.show(`Loaded skin "${loadedOsk.displayName}" (${parts.join(" · ")})`);
        } catch (error) {
            if (!disposed && seq === skinRebuildSequence) showError(error);
        }
    }

    async function rebuildViewsWithSkin(): Promise<boolean> {
        if (disposed) return false;
        const seq = ++skinRebuildSequence;
        const targetOsk = state.skin.osk;

        try {
            const nextSkin = await buildDemoSkin(state.skin);
            if (disposed || seq !== skinRebuildSequence) return false;

            const currentTimeRange = timelinePreview.timeRange;
            const currentWidth = Math.max(1, Number.parseFloat(canvas.style.width) || 640);
            const currentHeight = Math.max(1, Number.parseFloat(canvas.style.height) || 480);
            const dpr = getDpr();

            // Dispose old views BEFORE constructing replacements so slider raster caches are freed immediately.
            timelineInput.dispose();
            preview.dispose();
            timelinePreview.dispose();

            // Dispose previous .osk ObjectURLs only after old borrowing views have been disposed.
            const previousOsk = mountedOsk;
            mountedOsk = targetOsk;
            if (previousOsk && previousOsk !== targetOsk) previousOsk.dispose();

            preview = new StandardBeatmapPreviewer(canvas, {
                skin: nextSkin,
                autoplay: state.autoplay,
                cursorTrail: state.cursorTrail,
                width: currentWidth,
                height: currentHeight,
                devicePixelRatio: dpr,
            });
            timelinePreview = new StandardTimelinePreviewer(timelineCanvas, {
                skin: nextSkin,
                width: TIMELINE_WIDTH,
                height: timelineHeightForRadius(state.timeline.objectRadius),
                timeRange: currentTimeRange,
                beatSnapDivisor: state.timeline.beatSnapDivisor,
                objectRadius: state.timeline.objectRadius,
                devicePixelRatio: dpr,
            });
            timelineInput = new TimelineInteraction(timelineCanvas, timelinePreview, playback, TIMELINE_WIDTH, syncZoomControls, seekAll);

            if (currentPrepared) {
                preview.loadPreparedBeatmap(currentPrepared);
                timelinePreview.loadPreparedBeatmap(currentPrepared);
            }

            syncZoomControls();
            playback.invalidate();

            return true;
        } catch (error) {
            if (!disposed && seq === skinRebuildSequence) showError(error);

            return false;
        }
    }

    function seekAll(playbackTimeMs: number): void {
        hitSoundPlayer.resetCursor();
        playback.seek(playbackTimeMs);

        if (audioClock.hasTrack) {
            audioClock.seek(playback.position);
        }
    }

    function jumpToPreviewPoint(): void {
        if (!currentPrepared) return;
        const raw = currentPrepared.beatmap.general.previewTime;
        const target = raw >= 0 ? raw / currentPrepared.clockRate : (currentPrepared.beatmap.hitObjects[0]?.startTime ?? 0) / currentPrepared.clockRate;
        seekAll(target);
    }

    function togglePlayback(): void {
        timelineInput.finish();
        hitSoundPlayer.unlock();
        const nextPlaying = !playback.playing;
        playback.setPlaying(nextPlaying);

        if (audioClock.hasTrack) {
            if (nextPlaying) void audioClock.play(playback.position);
            else audioClock.pause();
        }
    }

    function resizePreview(): void {
        const fullscreen = document.fullscreenElement === previewStage;
        const availW = stageViewport.clientWidth;
        const availH = stageViewport.clientHeight;
        if (availW <= 0 || availH <= 0) return;

        const width = fullscreen ? availW : Math.floor(Math.min(availW, (availH * 4) / 3));
        const height = fullscreen ? availH : Math.floor((width * 3) / 4);
        const pixelRatio = getDpr();
        if (width <= 0 || height <= 0) return;

        if (
            canvas.style.width === `${width}px` &&
            canvas.style.height === `${height}px` &&
            canvas.width === Math.round(width * pixelRatio) &&
            canvas.height === Math.round(height * pixelRatio)
        ) {
            return;
        }

        preview.resize(width, height, pixelRatio);
        playback.invalidate();
    }

    function render(): void {
        if (resizePending) {
            resizePending = false;
            resizePreview();
        }

        const fullscreen = document.fullscreenElement === previewStage;
        renderPreviewFrame(preview, timelinePreview, playback.position, fullscreen);
        hitSoundPlayer.advance(playback.position, currentPrepared?.clockRate ?? 1, playback.playing);
        syncPositionControls();
    }

    function syncZoomControls(): void {
        state.timeline.timeRange = timelinePreview.timeRange;
        timelineWindowLabel.textContent = formatWindow(timelinePreview.timeRange);
        zoomInButton.disabled = timelinePreview.timeRange <= 250;
        zoomOutButton.disabled = timelinePreview.timeRange >= 60_000;
    }

    function syncPlaybackControls(): void {
        if (displayedDuration !== playback.duration) {
            displayedDuration = playback.duration;
            durationLabel.textContent = formatTime(playback.duration);
        }

        if (displayedPlaying !== playback.playing) {
            displayedPlaying = playback.playing;
            playButton.dataset.playing = String(playback.playing);
            const label = playback.playing ? "Pause preview" : "Play preview";
            playButton.setAttribute("aria-label", label);
            fsPlayButton.setAttribute("aria-label", label);
            playLabel.textContent = playback.playing ? "Pause" : "Play";
            playIcon.innerHTML = playback.playing ? PAUSE_PATH : PLAY_PATH;
            fsPlayButton.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${playback.playing ? PAUSE_PATH : PLAY_PATH}</svg>`;

            if (!playback.playing) {
                audioClock.pause();
                hitSoundPlayer.resetCursor();
            } else if (audioClock.hasTrack && audioClock.getPlaybackTimeMs() === null) {
                void audioClock.play(playback.position);
            }
        }
    }

    function syncPositionControls(): void {
        const position = playback.position;
        positionSlider.value = String(Math.round(position));
        syncSliderFill(positionSlider);
        timelineCanvas.setAttribute("aria-valuenow", String(Math.round(position)));
        timelineCanvas.setAttribute("aria-valuetext", formatTime(position));
        const formatted = formatTime(position);
        currentTimeLabel.textContent = formatted;
        fsTime.textContent = formatted;
    }

    function showError(error: unknown): void {
        statusNotice.show(error instanceof Error ? error.message : "Could not load that file", true);
    }

    function dispose(): void {
        if (disposed) return;
        disposed = true;
        skinRebuildSequence++;
        oszMediaSequence++;

        if (borderRebuildTimer !== undefined) {
            window.clearTimeout(borderRebuildTimer);
            borderRebuildTimer = undefined;
        }

        events.abort();
        resizeObserver.disconnect();
        fileDrop.dispose();
        statusNotice.dispose();
        loadRequest.dispose();
        timelineInput.dispose();
        playback.dispose();
        preview.dispose();
        timelinePreview.dispose();
        hitSoundPlayer.dispose();
        audioClock.dispose();
        clearBackground();
        mountedOsk?.dispose();
        if (state.skin.osk && state.skin.osk !== mountedOsk) state.skin.osk.dispose();
        mountedOsk = null;
    }

    window.addEventListener("pagehide", dispose, { once: true, signal });
    if (import.meta.hot) import.meta.hot.dispose(dispose);
}

void main().catch((error) => {
    const notice = document.getElementById("snackbar");

    if (notice) {
        notice.textContent = String(error);
        notice.dataset.error = "true";
        notice.dataset.open = "true";
    }
});
