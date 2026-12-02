import type { PreparedBeatmap } from "../../src";
import { activeModKeys, type DemoState } from "../DemoState";

export interface BeatmapInfoElements {
    readonly title: HTMLElement;
    readonly version: HTMLElement;
    readonly subtitle: HTMLElement;
    readonly cs: HTMLElement;
    readonly ar: HTMLElement;
    readonly od: HTMLElement;
    readonly hp: HTMLElement;
    readonly bpm: HTMLElement;
    readonly bpmPill: HTMLElement;
    readonly objects: HTMLElement;
    readonly objectsPill: HTMLElement;
    readonly stageBadges: HTMLElement;
    readonly modsSummary: HTMLElement;
    readonly audioSourceHint: HTMLElement;
    readonly bookmarksRow: HTMLElement;
}

function formatShortTime(ms: number): string {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;

    return `${min}:${String(sec).padStart(2, "0")}`;
}

/** Updates beatmap metadata, difficulty stats, stage status badges, and bookmark jump chips. */
export default class BeatmapInfoView {
    constructor(
        private readonly el: BeatmapInfoElements,
        private readonly onJumpToPlaybackMs: (playbackMs: number) => void
    ) {}

    public update(prepared: PreparedBeatmap, state: DemoState): void {
        const beatmap = prepared.beatmap;
        const clockRate = prepared.clockRate;

        this.el.title.textContent = beatmap.metadata.title || "Untitled beatmap";
        this.el.version.textContent = beatmap.metadata.version || "Standard";
        const artist = beatmap.metadata.artist || "Unknown artist";
        const creator = beatmap.metadata.creator ? `mapped by ${beatmap.metadata.creator}` : "";
        this.el.subtitle.textContent = [artist, creator].filter(Boolean).join(" · ");

        this.el.cs.textContent = beatmap.difficulty.circleSize.toFixed(1);
        this.el.ar.textContent = beatmap.difficulty.approachRate.toFixed(1);
        this.el.od.textContent = beatmap.difficulty.overallDifficulty.toFixed(1);
        this.el.hp.textContent = beatmap.difficulty.drainRate.toFixed(1);
        this.el.bpm.textContent = String(Math.round(beatmap.bpm));
        this.el.bpmPill.classList.toggle("stat-pill--accent", clockRate !== 1);

        const totalObjects = beatmap.hitObjects.length;
        this.el.objects.textContent = String(totalObjects);
        this.el.objectsPill.title = `${beatmap.circles.length} circles · ${beatmap.sliders.length} sliders · ${beatmap.spinners.length} spinners`;

        this.updateStatusBadges(state, clockRate);
        this.updateBookmarks(prepared);
    }

    public updateStatusBadges(state: DemoState, clockRate: number): void {
        const mods = activeModKeys(state.mods);
        this.el.modsSummary.textContent = mods.length > 0 ? mods.join(" + ") : "No mods";

        const badges = document.createDocumentFragment();

        for (const mod of mods) {
            const pill = document.createElement("span");
            pill.className = "stage-pill stage-pill--mod";
            pill.textContent = mod === "DT" || mod === "HT" ? `${mod} · ${clockRate}×` : mod;
            badges.appendChild(pill);
        }

        if (!state.audio.muted && (state.audio.hasBeatmapAudio || state.audio.hitSynthEnabled)) {
            const audioPill = document.createElement("span");
            audioPill.className = "stage-pill stage-pill--audio";
            audioPill.textContent = state.audio.hasBeatmapAudio ? "♪ Beatmap audio" : "♪ Hit sounds";
            badges.appendChild(audioPill);
        }

        this.el.stageBadges.replaceChildren(badges);
        let audioHint = "Muted";

        if (!state.audio.muted) {
            if (state.audio.hasBeatmapAudio) {
                audioHint = "From .osz";
            } else if (state.audio.hitSynthEnabled) {
                audioHint = "Hit sounds";
            }
        }

        this.el.audioSourceHint.textContent = audioHint;
    }

    private updateBookmarks(prepared: PreparedBeatmap): void {
        const beatmap = prepared.beatmap;
        const clockRate = prepared.clockRate;
        const previewMs = beatmap.general.previewTime;
        const rawBookmarks = beatmap.editor.bookmarks ?? [];

        const hasPreview = Number.isFinite(previewMs) && previewMs > 0;

        if (!hasPreview && rawBookmarks.length === 0) {
            this.el.bookmarksRow.hidden = true;
            this.el.bookmarksRow.replaceChildren();

            return;
        }

        const frag = document.createDocumentFragment();
        const label = document.createElement("span");
        label.className = "bookmarks-row__label";
        label.textContent = "Bookmarks";
        frag.appendChild(label);

        if (hasPreview) {
            const playbackMs = previewMs / clockRate;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "bookmark-chip bookmark-chip--preview tabular";
            btn.textContent = `★ Preview · ${formatShortTime(playbackMs)}`;
            btn.addEventListener("click", () => this.onJumpToPlaybackMs(playbackMs));
            frag.appendChild(btn);
        }

        // Sample up to 8 evenly spaced bookmarks so long maps stay clean and scannable.
        const maxBookmarks = 8;
        const step = rawBookmarks.length > maxBookmarks ? rawBookmarks.length / maxBookmarks : 1;
        const seen = new Set<number>();

        for (let i = 0; i < Math.min(rawBookmarks.length, maxBookmarks); i++) {
            const bmMs = rawBookmarks[Math.floor(i * step)];
            if (!Number.isFinite(bmMs) || bmMs < 0) continue;
            const playbackMs = bmMs / clockRate;
            const secBucket = Math.floor(playbackMs / 1000);
            if (seen.has(secBucket)) continue;
            seen.add(secBucket);

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "bookmark-chip tabular";
            btn.textContent = formatShortTime(playbackMs);
            btn.addEventListener("click", () => this.onJumpToPlaybackMs(playbackMs));
            frag.appendChild(btn);
        }

        this.el.bookmarksRow.replaceChildren(frag);
        this.el.bookmarksRow.hidden = false;
    }
}
