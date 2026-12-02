import type {
    ClassicTrackTint,
    DemoSkinConfig,
    PalettePresetKey,
    SkinPresetKey,
    SliderBodyMode,
} from "../DemoState";

export interface SkinControlCallbacks {
    onPreset(preset: SkinPresetKey): void;
    onSliderBody(body: SliderBodyMode): void;
    onClassicTrack(tint: ClassicTrackTint): void;
    onDefaultBorderSize(size: number): void;
    onAppearanceToggle(
        key: "showSliderTail" | "showFollowPoints" | "showSliderTicks" | "showReverseArrows" | "showApproachCircles",
        enabled: boolean
    ): void;
    onPalette(palette: PalettePresetKey): void;
    onImportSkinArchive(file: File): void;
    onClearSkinArchive(): void;
}

export function syncSliderFill(input: HTMLInputElement): void {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const val = Number(input.value);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty("--slider-progress", `${pct}%`);
}

/** Manages the Skins tab controls (presets, .osk import, slider styles, appearance switches, palettes). */
export default class SkinControls {
    private readonly presetButtons: HTMLButtonElement[];
    private readonly bodyButtons: HTMLButtonElement[];
    private readonly classicTrackButtons: HTMLButtonElement[];
    private readonly paletteButtons: HTMLButtonElement[];
    private readonly classicOpts: HTMLElement;
    private readonly defaultOpts: HTMLElement;
    private readonly borderSlider: HTMLInputElement;
    private readonly borderValue: HTMLElement;
    private readonly oskBanner: HTMLElement;
    private readonly oskBannerMeta: HTMLElement;
    private readonly oskBannerSub: HTMLElement;
    private readonly switches: Record<
        "showSliderTail" | "showFollowPoints" | "showSliderTicks" | "showReverseArrows" | "showApproachCircles",
        HTMLButtonElement
    >;

    constructor(
        root: HTMLElement,
        callbacks: SkinControlCallbacks,
        signal: AbortSignal
    ) {
        this.presetButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-preset]"));
        this.bodyButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-body]"));
        this.classicTrackButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-classic-track]"));
        this.paletteButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-palette]"));
        this.classicOpts = root.querySelector<HTMLElement>("#opts-classic")!;
        this.defaultOpts = root.querySelector<HTMLElement>("#opts-default")!;
        this.borderSlider = root.querySelector<HTMLInputElement>("#border-size-slider")!;
        this.borderValue = root.querySelector<HTMLElement>("#border-size-val")!;
        this.oskBanner = root.querySelector<HTMLElement>("#osk-banner")!;
        this.oskBannerMeta = root.querySelector<HTMLElement>("#osk-banner-meta")!;
        this.oskBannerSub = root.querySelector<HTMLElement>("#osk-banner-sub")!;

        this.switches = {
            showSliderTail: root.querySelector<HTMLButtonElement>("#sw-tails")!,
            showFollowPoints: root.querySelector<HTMLButtonElement>("#sw-follow")!,
            showSliderTicks: root.querySelector<HTMLButtonElement>("#sw-ticks")!,
            showReverseArrows: root.querySelector<HTMLButtonElement>("#sw-arrows")!,
            showApproachCircles: root.querySelector<HTMLButtonElement>("#sw-approach")!,
        };

        for (const btn of this.presetButtons) {
            btn.addEventListener("click", () => callbacks.onPreset(btn.dataset.preset as SkinPresetKey), { signal });
        }

        for (const btn of this.bodyButtons) {
            btn.addEventListener("click", () => callbacks.onSliderBody(btn.dataset.body as SliderBodyMode), { signal });
        }

        for (const btn of this.classicTrackButtons) {
            btn.addEventListener("click", () => callbacks.onClassicTrack(btn.dataset.classicTrack as ClassicTrackTint), { signal });
        }

        for (const btn of this.paletteButtons) {
            btn.addEventListener("click", () => callbacks.onPalette(btn.dataset.palette as PalettePresetKey), { signal });
        }

        this.borderSlider.addEventListener(
            "input",
            () => {
                syncSliderFill(this.borderSlider);
                const val = Number(this.borderSlider.value);
                this.borderValue.textContent = val.toFixed(1);
                callbacks.onDefaultBorderSize(val);
            },
            { signal }
        );

        for (const [key, btn] of Object.entries(this.switches) as [keyof SkinControls["switches"], HTMLButtonElement][]) {
            btn.addEventListener(
                "click",
                () => {
                    const next = btn.getAttribute("aria-checked") !== "true";
                    callbacks.onAppearanceToggle(key, next);
                },
                { signal }
            );
        }

        const importInput = root.querySelector<HTMLInputElement>("#skin-file-input")!;
        importInput.addEventListener(
            "change",
            () => {
                const file = importInput.files?.[0];
                importInput.value = "";
                if (file) callbacks.onImportSkinArchive(file);
            },
            { signal }
        );

        root.querySelector<HTMLButtonElement>("#btn-close-osk")!.addEventListener(
            "click",
            () => callbacks.onClearSkinArchive(),
            { signal }
        );
    }

    public sync(config: DemoSkinConfig): void {
        for (const btn of this.presetButtons) {
            btn.setAttribute("aria-pressed", String(config.preset === btn.dataset.preset));
        }

        for (const btn of this.bodyButtons) {
            btn.setAttribute("aria-checked", String(config.sliderBody === btn.dataset.body));
        }

        this.classicOpts.hidden = config.sliderBody !== "classic";
        this.defaultOpts.hidden = config.sliderBody !== "default";

        for (const btn of this.classicTrackButtons) {
            btn.setAttribute("aria-pressed", String(config.classicTrackTint === btn.dataset.classicTrack));
        }

        this.borderSlider.value = String(config.defaultBorderSize);
        this.borderValue.textContent = config.defaultBorderSize.toFixed(1);
        syncSliderFill(this.borderSlider);

        for (const [key, btn] of Object.entries(this.switches) as [keyof SkinControls["switches"], HTMLButtonElement][]) {
            btn.setAttribute("aria-checked", String(config[key]));
        }

        for (const btn of this.paletteButtons) {
            btn.setAttribute("aria-pressed", String(config.palette === btn.dataset.palette));
        }

        const osk = config.circleArtwork === "osk" ? config.osk : null;

        if (osk) {
            this.oskBanner.hidden = false;
            this.oskBannerMeta.textContent = osk.displayName;
            const details = [
                osk.author ? `by ${osk.author}` : "",
                `${osk.spriteCount} ${osk.spriteCount === 1 ? "sprite" : "sprites"}`,
                osk.hitSoundCount > 0 ? `${osk.hitSoundCount} hitsounds` : "",
                osk.hasSkinIni ? "skin.ini" : "",
            ].filter(Boolean);
            this.oskBannerSub.textContent = details.join(" · ");
        } else {
            this.oskBanner.hidden = true;
        }
    }
}
