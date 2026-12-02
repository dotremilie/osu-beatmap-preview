import Sprite from "../../drawables/Sprite";
import type { CursorInput, CursorPress, SkinComponent, SkinContext } from "../SkinComponent";
import type { SpriteSource } from "../SpriteAsset";
import { clamp01 } from "../argon/Animation";
import { outQuad } from "../../internal/autoplay/CursorEasing";

/** osu! classic/legacy cursor textures are authored for 1024x768; playfield space is 640x480 (480 / 768 = 0.625). */
export const DEFAULT_SPRITE_CURSOR_SCALE = 1 / 1.6;
const EXPAND_SCALE = 1.3;
const EXPAND_DURATION_MS = 100;
const ROTATION_PERIOD_MS = 10_000;

/**
 * Computes the deterministic osu! classic cursor press/release scale (`1.0 <-> 1.3` over 100 ms `outQuad`).
 *
 * @param press - Most recent cursor press/release transition, if any.
 * @param timeMs - Current beatmap time in milliseconds.
 * @param clockRate - Playback clock rate (e.g. `1.5` for Double Time).
 * @param expand - Whether click expansion (`CursorExpand`) is enabled.
 * @returns Scale multiplier in `[1, 1.3]`.
 */
export function spriteCursorScale(press: CursorPress | undefined, timeMs: number, clockRate: number, expand: boolean): number {
    if (!expand || !press) return 1;

    if (!Number.isFinite(timeMs) || !Number.isFinite(clockRate) || clockRate <= 0) {
        return press.pressed ? EXPAND_SCALE : 1;
    }

    const duration = EXPAND_DURATION_MS * clockRate;
    const pressProgress = clamp01(((press.pressed ? timeMs : press.timeMs) - press.pressTimeMs) / duration);
    const expanded = 1 + (EXPAND_SCALE - 1) * outQuad(pressProgress);
    if (press.pressed) return expanded;
    const releaseProgress = clamp01((timeMs - press.timeMs) / duration);

    return expanded + (1 - expanded) * outQuad(releaseProgress);
}

/** Construction options for {@link SpriteCursor}. */
export interface SpriteCursorOptions {
    /** Optional static or animated centre overlay (`cursormiddle`), rendered unrotated and unexpanded. */
    readonly middle?: SpriteSource;

    /**
     * Anchor cursor at its centre instead of top-left (osu! `CursorCentre`).
     * @default true
     */
    readonly centre?: boolean;

    /**
     * Expand cursor to `1.3x` on click (osu! `CursorExpand`).
     * @default true
     */
    readonly expand?: boolean;

    /**
     * Continuously rotate cursor every 10 seconds when `centre` is enabled (osu! `CursorRotate`).
     * @default false
     */
    readonly rotate?: boolean;

    /**
     * Logical-to-playfield scale factor.
     * @default 1 / 1.6
     */
    readonly scale?: number;
}

/**
 * Sprite-based gameplay cursor supporting click expansion, continuous rotation,
 * centre or top-left anchoring, animated frames, and an optional `cursormiddle` overlay.
 */
export default class SpriteCursor implements SkinComponent<CursorInput> {
    private readonly cursor: Sprite;
    private readonly middle?: Sprite;
    private readonly centre: boolean;
    private readonly expand: boolean;
    private readonly rotate: boolean;
    private readonly baseScale: number;

    /**
     * @param source - Static sprite or animated frame sequence (`cursor`).
     * @param options - Optional middle overlay, anchor, expansion, rotation, and scale settings.
     * @throws {RangeError} If `options.scale` is not positive/finite, or any supplied sprite/sequence is invalid.
     */
    constructor(source: SpriteSource, options: SpriteCursorOptions = {}) {
        const scale = options.scale ?? DEFAULT_SPRITE_CURSOR_SCALE;

        if (!Number.isFinite(scale) || scale <= 0) {
            throw new RangeError("Sprite cursor scale must be a positive finite number");
        }

        this.centre = options.centre ?? true;
        this.expand = options.expand ?? true;
        this.rotate = options.rotate ?? false;
        this.baseScale = scale;
        this.cursor = new Sprite(source, {
            origin: this.centre ? "centre" : "top-left",
            maximumSize: Number.POSITIVE_INFINITY,
        });
        this.middle = options.middle
            ? new Sprite(options.middle, { maximumSize: Number.POSITIVE_INFINITY })
            : undefined;
    }

    public scale(input: CursorInput, timeMs: number): number {
        return spriteCursorScale(input.press, timeMs, input.clockRate ?? 1, this.expand);
    }

    public draw(ctx: SkinContext, input: CursorInput, timeMs: number): void {
        if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) return;
        const totalScale = this.baseScale * this.scale(input, timeMs);

        this.cursor.setPosition(input).setScale(totalScale);
        this.cursor.rotation =
            this.rotate && this.centre && Number.isFinite(timeMs)
                ? ((timeMs % ROTATION_PERIOD_MS) / ROTATION_PERIOD_MS) * Math.PI * 2
                : 0;
        this.cursor.draw(ctx, timeMs);

        if (this.middle) {
            this.middle.setPosition(input).setScale(this.baseScale);
            this.middle.draw(ctx, timeMs);
        }
    }
}
