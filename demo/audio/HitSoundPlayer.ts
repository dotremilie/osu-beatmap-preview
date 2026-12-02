import type { PreparedBeatmap } from "../../src";

export interface HitSoundEvent {
    readonly timeMs: number;
    readonly kind: "hit" | "accent" | "tick";
    readonly sampleKeys: readonly string[];
    readonly volume: number;
}

type SampleSetName = "normal" | "soft" | "drum";

interface RawHitSample {
    readonly sampleSet?: string;
    readonly hitSound?: string;
    readonly volume?: number;
}

function normalizeSampleSet(raw: string | number | undefined, fallback: SampleSetName): SampleSetName {
    if (typeof raw === "number") {
        if (raw === 2) return "soft";
        if (raw === 3) return "drum";
        if (raw === 1) return "normal";

        return fallback;
    }

    const lower = (raw ?? "").toLowerCase();
    if (lower === "soft") return "soft";
    if (lower === "drum") return "drum";
    if (lower === "normal") return "normal";

    return fallback;
}

function normalizeSoundName(raw: string | undefined): string {
    const lower = (raw ?? "normal").toLowerCase();
    if (lower === "whistle") return "hitwhistle";
    if (lower === "finish") return "hitfinish";
    if (lower === "clap") return "hitclap";

    return "hitnormal";
}

function resolveSamples(
    samples: readonly RawHitSample[] | undefined,
    defaultSet: SampleSetName,
    defaultVolume: number
): { keys: string[]; hasAccent: boolean; volume: number } {
    if (!samples || samples.length === 0) {
        return { keys: [`${defaultSet}-hitnormal`], hasAccent: false, volume: defaultVolume };
    }

    const keys: string[] = [];
    let hasAccent = false;
    let maxVolume = 0;

    for (const s of samples) {
        const set = normalizeSampleSet(s.sampleSet, defaultSet);
        const sound = normalizeSoundName(s.hitSound);
        if (sound !== "hitnormal") hasAccent = true;
        const key = `${set}-${sound}`;
        if (!keys.includes(key)) keys.push(key);
        if (s.volume && s.volume > 0) maxVolume = Math.max(maxVolume, s.volume / 100);
    }

    return {
        keys: keys.length > 0 ? keys : [`${defaultSet}-hitnormal`],
        hasAccent,
        volume: maxVolume > 0 ? maxVolume : defaultVolume,
    };
}

/** Collects musical hit-sound timestamps and sample keys from a prepared beatmap (using slider.endTime). */
export function collectHitSoundEvents(prepared: PreparedBeatmap): HitSoundEvent[] {
    const collected: HitSoundEvent[] = [];
    const beatmap = prepared.beatmap;
    const generalSet = normalizeSampleSet(beatmap.general.sampleSet, "normal");

    const contextAt = (timeMs: number): { set: SampleSetName; volume: number } => {
        const sp = beatmap.controlPoints.samplePointAt(timeMs);
        const set = normalizeSampleSet(sp?.sampleSet, generalSet);
        const vol = sp?.volume && sp.volume > 0 ? Math.min(1, sp.volume / 100) : 0.7;

        return { set, volume: vol };
    };

    for (const circle of beatmap.circles) {
        const ctx = contextAt(circle.startTime);
        const resolved = resolveSamples(circle.samples, ctx.set, ctx.volume);
        collected.push({
            timeMs: circle.startTime,
            kind: resolved.hasAccent || circle.hitSound > 1 ? "accent" : "hit",
            sampleKeys: resolved.keys,
            volume: resolved.volume,
        });
    }

    for (const slider of beatmap.sliders) {
        const nodeSamples = slider.nodeSamples ?? [];
        const headCtx = contextAt(slider.startTime);
        const headResolved = resolveSamples(nodeSamples[0] ?? slider.samples, headCtx.set, headCtx.volume);
        collected.push({
            timeMs: slider.startTime,
            kind: headResolved.hasAccent || slider.hitSound > 1 ? "accent" : "hit",
            sampleKeys: headResolved.keys,
            volume: headResolved.volume,
        });

        let repeatIdx = 1;

        // Skip index 0 (SliderHead) and the last entry (SliderTail, which is offset by -36 ms legacy leniency).
        for (let i = 1; i < slider.nestedHitObjects.length - 1; i++) {
            const nested = slider.nestedHitObjects[i];
            const ctx = contextAt(nested.startTime);

            if ("repeatIndex" in nested) {
                const repResolved = resolveSamples(nodeSamples[repeatIdx], ctx.set, ctx.volume);
                repeatIdx++;
                collected.push({
                    timeMs: nested.startTime,
                    kind: repResolved.hasAccent ? "accent" : "hit",
                    sampleKeys: repResolved.keys,
                    volume: repResolved.volume,
                });
            } else {
                collected.push({
                    timeMs: nested.startTime,
                    kind: "tick",
                    sampleKeys: [`${ctx.set}-slidertick`],
                    volume: ctx.volume,
                });
            }
        }

        const tailCtx = contextAt(slider.endTime);
        const tailNode = nodeSamples.length > 1 ? nodeSamples[nodeSamples.length - 1] : undefined;
        const tailResolved = resolveSamples(tailNode, tailCtx.set, tailCtx.volume);
        collected.push({
            timeMs: slider.endTime,
            kind: tailResolved.hasAccent ? "accent" : "hit",
            sampleKeys: tailResolved.keys,
            volume: tailResolved.volume,
        });
    }

    for (const spinner of beatmap.spinners) {
        const ctx = contextAt(spinner.endTime);
        const resolved = resolveSamples(spinner.samples, ctx.set, ctx.volume);
        collected.push({
            timeMs: spinner.endTime,
            kind: "accent",
            sampleKeys: resolved.keys,
            volume: resolved.volume,
        });
    }

    collected.sort((a, b) => a.timeMs - b.timeMs);

    return collected;
}

/** Web Audio hit-sound engine supporting skinned .osk audio samples with a zero-asset procedural fallback. */
export default class HitSoundPlayer {
    private ctx: AudioContext | null = null;
    private noiseBuffer: AudioBuffer | null = null;
    private rawSkinSamples: ReadonlyMap<string, ArrayBuffer> | null = null;
    private decodedSamples = new Map<string, AudioBuffer>();
    private decodeSeq = 0;
    private events: HitSoundEvent[] = [];
    private enabled = true;
    private muted = false;
    private volume = 0.75;
    private lastBeatmapTimeMs: number | null = null;
    private disposed = false;

    public loadPreparedBeatmap(prepared: PreparedBeatmap): void {
        this.events = collectHitSoundEvents(prepared);
        this.lastBeatmapTimeMs = null;
    }

    /** Supplies raw hitsound buffers from an imported .osk skin (or null to restore procedural synth). */
    public setSkinSamples(samples: ReadonlyMap<string, ArrayBuffer> | null): void {
        this.rawSkinSamples = samples && samples.size > 0 ? samples : null;
        this.decodedSamples.clear();
        this.decodeSeq++;

        if (this.rawSkinSamples && this.ctx) {
            void this.decodeSkinSamples(this.ctx, this.rawSkinSamples, this.decodeSeq);
        }
    }

    public setEnabled(enabled: boolean): void {
        this.enabled = enabled;
        if (!enabled) this.lastBeatmapTimeMs = null;
    }

    public setVolume(volume: number): void {
        this.volume = Math.max(0, Math.min(1, volume));
    }

    public setMuted(muted: boolean): void {
        this.muted = muted;
    }

    public resetCursor(): void {
        this.lastBeatmapTimeMs = null;
    }

    public unlock(): void {
        if (this.disposed || typeof AudioContext === "undefined") return;

        if (!this.ctx) {
            try {
                this.ctx = new AudioContext();
                this.noiseBuffer = this.createNoiseBuffer(this.ctx);

                if (this.rawSkinSamples) {
                    void this.decodeSkinSamples(this.ctx, this.rawSkinSamples, this.decodeSeq);
                }
            } catch {
                return;
            }
        }

        if (this.ctx.state === "suspended") {
            void this.ctx.resume().catch(() => {});
        }
    }

    public advance(playbackTimeMs: number, clockRate: number, playing: boolean): void {
        if (this.disposed || !playing || !this.enabled || this.muted || this.volume <= 0) {
            this.lastBeatmapTimeMs = null;

            return;
        }

        const beatmapTimeMs = playbackTimeMs * clockRate;
        const previous = this.lastBeatmapTimeMs;
        this.lastBeatmapTimeMs = beatmapTimeMs;

        if (previous === null || beatmapTimeMs <= previous || beatmapTimeMs - previous > 120 * clockRate) {
            return;
        }

        if (!this.ctx || this.ctx.state !== "running" || this.events.length === 0) return;

        let idx = this.lowerBound(previous);
        let fired = 0;

        while (idx < this.events.length && this.events[idx].timeMs <= beatmapTimeMs) {
            if (this.events[idx].timeMs > previous && fired < 6) {
                this.trigger(this.events[idx]);
                fired++;
            }

            idx++;
        }
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.decodeSeq++;
        this.events = [];
        this.rawSkinSamples = null;
        this.decodedSamples.clear();
        const ctx = this.ctx;
        this.ctx = null;
        this.noiseBuffer = null;
        if (ctx) void ctx.close().catch(() => {});
    }

    private async decodeSkinSamples(
        ctx: AudioContext,
        rawSamples: ReadonlyMap<string, ArrayBuffer>,
        seq: number
    ): Promise<void> {
        for (const [key, data] of rawSamples) {
            if (this.disposed || seq !== this.decodeSeq) return;

            try {
                const decoded = await ctx.decodeAudioData(data.slice(0));

                if (!this.disposed && seq === this.decodeSeq) {
                    this.decodedSamples.set(key, decoded);
                }
            } catch {
                // Skip undecodable audio samples cleanly.
            }
        }
    }

    private lookupSampleBuffer(key: string): AudioBuffer | undefined {
        const exact = this.decodedSamples.get(key);
        if (exact) return exact;
        const dash = key.indexOf("-");

        if (dash >= 0) {
            const sound = key.slice(dash + 1);

            return this.decodedSamples.get(`normal-${sound}`) ?? this.decodedSamples.get(`soft-${sound}`);
        }

        return undefined;
    }

    private lowerBound(timeMs: number): number {
        let low = 0;
        let high = this.events.length;

        while (low < high) {
            const mid = (low + high) >> 1;
            if (this.events[mid].timeMs <= timeMs) low = mid + 1;
            else high = mid;
        }

        return low;
    }

    private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
        const length = Math.floor(ctx.sampleRate * 0.04);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < length; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.25));
        }

        return buffer;
    }

    private trigger(event: HitSoundEvent): void {
        const ctx = this.ctx;
        if (!ctx) return;

        // Play skinned .osk hitsound samples when available.
        if (this.decodedSamples.size > 0) {
            let playedAny = false;

            for (const key of event.sampleKeys) {
                const buffer = this.lookupSampleBuffer(key);
                if (!buffer) continue;
                const source = ctx.createBufferSource();
                source.buffer = buffer;
                const gain = ctx.createGain();
                gain.gain.value = Math.min(1, this.volume * event.volume * 0.85);
                source.connect(gain);
                gain.connect(ctx.destination);
                source.start(ctx.currentTime);
                playedAny = true;
            }

            if (playedAny) return;
        }

        this.triggerSynth(ctx, event.kind);
    }

    private triggerSynth(ctx: AudioContext, kind: HitSoundEvent["kind"]): void {
        const now = ctx.currentTime;
        const gain = ctx.createGain();
        const profiles: Record<HitSoundEvent["kind"], { gain: number; startFreq: number; endFreq: number; duration: number; type: OscillatorType }> = {
            tick: { gain: 0.14, startFreq: 1320, endFreq: 780, duration: 0.025, type: "triangle" },
            accent: { gain: 0.3, startFreq: 640, endFreq: 210, duration: 0.055, type: "sine" },
            hit: { gain: 0.24, startFreq: 460, endFreq: 140, duration: 0.055, type: "sine" },
        };
        const profile = profiles[kind];
        const level = this.volume * profile.gain;

        const osc = ctx.createOscillator();
        osc.type = profile.type;
        const { startFreq, endFreq, duration } = profile;

        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(level, now + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.005);

        if (kind !== "tick" && this.noiseBuffer) {
            const noise = ctx.createBufferSource();
            noise.buffer = this.noiseBuffer;
            const filter = ctx.createBiquadFilter();
            filter.type = "bandpass";
            filter.frequency.value = kind === "accent" ? 3200 : 2100;
            filter.Q.value = 1.4;
            const nGain = ctx.createGain();
            nGain.gain.setValueAtTime(this.volume * (kind === "accent" ? 0.2 : 0.12), now);
            nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
            noise.connect(filter);
            filter.connect(nGain);
            nGain.connect(ctx.destination);
            noise.start(now);
        }
    }
}
