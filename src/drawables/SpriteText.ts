import Drawable from "./Drawable";
import { getTextureRect } from "./Sprite";
import type { SkinContext } from "../skinning/SkinComponent";
import { snapshotSpriteFont, type ResolvedSpriteFont, type SpriteAsset, type SpriteFont } from "../skinning/SpriteAsset";

const MAX_GLYPH_SIZE = 256;

/** Construction options for {@link SpriteText}. */
export interface SpriteTextOptions {
    /** Optional sprite glyph font; falls back to Canvas text when omitted or when any glyph is missing. */
    readonly font?: SpriteFont;

    /**
     * Fallback Canvas font pixel size as a ratio of {@link SpriteText.radius}.
     * @default 0.7
     */
    readonly fallbackFontScale?: number;
}

/**
 * Drawable rendering centred text via {@link SpriteFont} texture glyphs (with kerning overlap)
 * or measured-bounds Canvas 2D text fallback.
 */
export default class SpriteText extends Drawable {
    /** String to render; empty strings cause {@link isPresent} to return `false`. */
    public text = "";

    /** Reference circle radius in playfield units used to scale glyph and fallback font sizes. */
    public radius = 64;

    /** Fallback Canvas font pixel size as a ratio of {@link radius}. */
    public fallbackFontScale: number;
    private readonly font?: Readonly<ResolvedSpriteFont>;

    /**
     * Creates a new sprite text drawable.
     *
     * @param options - Optional sprite glyph font and fallback font scale.
     * @throws {RangeError} If `options.font` contains invalid overlap, scale, or glyph dimensions.
     */
    constructor(options: SpriteTextOptions = {}) {
        super();
        this.font = options.font ? snapshotSpriteFont(options.font) : undefined;
        this.fallbackFontScale = options.fallbackFontScale ?? 0.7;
    }

    /** Returns `true` only when the base transform/opacity are valid, {@link text} is non-empty, and {@link radius} is positive. */
    public override get isPresent(): boolean {
        return super.isPresent && this.text.length > 0 && Number.isFinite(this.radius) && this.radius > 0;
    }

    /**
     * Draws {@link text} centred on `(x, y)` using sprite glyphs when every character is present in `font`,
     * otherwise falling back to Canvas 2D text centred by measured glyph bounds.
     *
     * @param ctx - Target 2D canvas rendering context.
     * @param _time - Unused; kept for {@link Drawable.draw} signature compatibility.
     */
    public override draw(ctx: SkinContext, _time = 0): void {
        if (!this.isPresent) return;

        const opacity = this.drawAlpha;
        if (this.font && this.drawTexturedGlyphs(ctx, this.font, opacity)) return;
        this.drawFallbackText(ctx, opacity);
    }

    private drawTexturedGlyphs(ctx: SkinContext, font: Readonly<ResolvedSpriteFont>, opacity: number): boolean {
        const glyphs: Readonly<SpriteAsset>[] = [];

        for (const ch of this.text) {
            const glyph = font.glyphs[ch];
            if (!glyph) return false;
            glyphs.push(glyph);
        }

        const glyphScale = (this.radius / 64) * font.scale * Math.abs(this.scaleX);
        const widths = glyphs.map((glyph) => Math.min(glyph.width, MAX_GLYPH_SIZE));
        const totalLogicalWidth =
            widths.reduce((sum, width) => sum + width, 0) - font.overlap * Math.max(0, glyphs.length - 1);
        let cursorX = this.x - (totalLogicalWidth * glyphScale) / 2;

        ctx.save();

        try {
            if (this.blending !== "source-over") ctx.globalCompositeOperation = this.blending;
            ctx.globalAlpha *= opacity;

            for (let index = 0; index < glyphs.length; index++) {
                const glyph = glyphs[index];
                const logicalWidth = widths[index];
                const logicalHeight = Math.min(glyph.height, MAX_GLYPH_SIZE);
                const destWidth = logicalWidth * glyphScale;
                const destHeight = logicalHeight * glyphScale;
                const destY = this.y - destHeight / 2;

                if (logicalWidth !== glyph.width || logicalHeight !== glyph.height) {
                    const rect = getTextureRect(glyph, logicalWidth, logicalHeight, true);
                    ctx.drawImage(glyph.image, rect.sx, rect.sy, rect.sw, rect.sh, cursorX, destY, destWidth, destHeight);
                } else {
                    ctx.drawImage(glyph.image, cursorX, destY, destWidth, destHeight);
                }

                cursorX += (logicalWidth - font.overlap) * glyphScale;
            }
        } finally {
            ctx.restore();
        }

        return true;
    }

    private drawFallbackText(ctx: SkinContext, opacity: number): void {
        ctx.save();

        try {
            if (this.blending !== "source-over") ctx.globalCompositeOperation = this.blending;
            ctx.font = `700 ${this.radius * this.fallbackFontScale * Math.abs(this.scaleX)}px "Torus"`;
            ctx.textAlign = "center";
            ctx.fillStyle = `rgba(255,255,255,${opacity})`;
            const bounds = ctx.measureText(this.text);
            const hasBox =
                Number.isFinite(bounds.actualBoundingBoxLeft) &&
                Number.isFinite(bounds.actualBoundingBoxRight) &&
                Number.isFinite(bounds.actualBoundingBoxAscent) &&
                Number.isFinite(bounds.actualBoundingBoxDescent);

            if (hasBox) {
                ctx.textBaseline = "alphabetic";
                ctx.fillText(
                    this.text,
                    this.x + (bounds.actualBoundingBoxLeft - bounds.actualBoundingBoxRight) / 2,
                    this.y + (bounds.actualBoundingBoxAscent - bounds.actualBoundingBoxDescent) / 2
                );
            } else {
                ctx.textBaseline = "middle";
                ctx.fillText(this.text, this.x, this.y);
            }
        } finally {
            ctx.restore();
        }
    }
}
