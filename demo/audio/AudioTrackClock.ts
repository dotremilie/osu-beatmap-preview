/** Consumer-owned HTMLAudioElement clock synchronized with beatmap playback time and clockRate. */
export default class AudioTrackClock {
    private readonly audio: HTMLAudioElement;
    private objectUrl: string | null = null;
    private cancelPendingLoad: (() => void) | null = null;
    private clockRate = 1;
    private preservesPitch = false;
    private offsetMs = 0;
    private volume = 0.75;
    private muted = false;
    private loaded = false;
    private disposed = false;

    constructor(private readonly onEnded?: () => void) {
        this.audio = new Audio();
        this.audio.preload = "auto";
        this.audio.addEventListener("ended", this.handleEnded);
        this.applyAudioSettings();
    }

    public get hasTrack(): boolean {
        return this.loaded && this.objectUrl !== null;
    }

    public async loadBlob(blob: Blob): Promise<void> {
        if (this.disposed) return;
        this.clear();
        const url = URL.createObjectURL(blob);
        this.objectUrl = url;
        this.audio.src = url;
        this.applyAudioSettings();

        await new Promise<void>((resolve, reject) => {
            const cleanup = () => {
                if (this.cancelPendingLoad === onCancel) this.cancelPendingLoad = null;
                this.audio.removeEventListener("loadedmetadata", onReady);
                this.audio.removeEventListener("canplay", onReady);
                this.audio.removeEventListener("error", onError);
            };

            const onReady = () => {
                cleanup();

                if (!this.disposed && this.objectUrl === url) {
                    this.loaded = true;
                }

                resolve();
            };

            const onError = () => {
                cleanup();
                if (this.objectUrl === url) this.clear();
                reject(new Error("Could not decode beatmap audio"));
            };

            const onCancel = () => {
                cleanup();
                resolve();
            };

            this.cancelPendingLoad = onCancel;
            this.audio.addEventListener("loadedmetadata", onReady, { once: true });
            this.audio.addEventListener("canplay", onReady, { once: true });
            this.audio.addEventListener("error", onError, { once: true });
            this.audio.load();
        });
    }

    public clear(): void {
        const cancel = this.cancelPendingLoad;
        this.cancelPendingLoad = null;
        cancel?.();
        this.audio.pause();
        this.loaded = false;
        this.audio.removeAttribute("src");
        this.audio.load();

        if (this.objectUrl) {
            URL.revokeObjectURL(this.objectUrl);
            this.objectUrl = null;
        }
    }

    public setClockRate(rate: number): void {
        if (!Number.isFinite(rate) || rate <= 0) return;
        this.clockRate = rate;
        this.applyAudioSettings();
    }

    public setPreservesPitch(preserve: boolean): void {
        this.preservesPitch = preserve;
        this.applyAudioSettings();
    }

    public setVolume(volume: number): void {
        this.volume = Math.max(0, Math.min(1, volume));
        this.applyAudioSettings();
    }

    public setMuted(muted: boolean): void {
        this.muted = muted;
        this.applyAudioSettings();
    }

    public setOffsetMs(offsetMs: number): void {
        if (!Number.isFinite(offsetMs)) return;
        this.offsetMs = offsetMs;
    }

    public seek(playbackTimeMs: number): void {
        if (!this.hasTrack || !Number.isFinite(playbackTimeMs)) return;
        // Audio element currentTime is in unscaled beatmap seconds; playbackTimeMs = beatmapMs / clockRate.
        const beatmapSec = ((playbackTimeMs - this.offsetMs) * this.clockRate) / 1000;
        const maxSec = Number.isFinite(this.audio.duration) ? Math.max(0, this.audio.duration - 0.01) : Number.POSITIVE_INFINITY;
        this.audio.currentTime = Math.max(0, Math.min(beatmapSec, maxSec));
    }

    public async play(playbackTimeMs: number): Promise<boolean> {
        if (!this.hasTrack || this.disposed) return false;
        this.seek(playbackTimeMs);
        this.applyAudioSettings();

        try {
            await this.audio.play();

            return true;
        } catch {
            // Browser autoplay policy blocked unmuted playback before a user gesture; caller falls back to wall clock.
            return false;
        }
    }

    public pause(): void {
        if (!this.audio.paused) this.audio.pause();
    }

    /** Returns current playback time in scaled playback ms while audio is actively playing, else null. */
    public getPlaybackTimeMs(): number | null {
        if (!this.hasTrack || this.audio.paused || this.audio.ended) return null;
        const beatmapMs = this.audio.currentTime * 1000;

        return Math.max(0, beatmapMs / this.clockRate + this.offsetMs);
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.audio.removeEventListener("ended", this.handleEnded);
        this.clear();
    }

    private readonly handleEnded = (): void => {
        if (!this.disposed) this.onEnded?.();
    };

    private applyAudioSettings(): void {
        this.audio.playbackRate = this.clockRate;
        this.audio.volume = this.volume;
        this.audio.muted = this.muted;
        const pitchTarget = this.audio as HTMLAudioElement & {
            preservesPitch?: boolean;
            webkitPreservesPitch?: boolean;
            mozPreservesPitch?: boolean;
        };
        if ("preservesPitch" in pitchTarget) pitchTarget.preservesPitch = this.preservesPitch;
        if ("webkitPreservesPitch" in pitchTarget) pitchTarget.webkitPreservesPitch = this.preservesPitch;
        if ("mozPreservesPitch" in pitchTarget) pitchTarget.mozPreservesPitch = this.preservesPitch;
    }
}
