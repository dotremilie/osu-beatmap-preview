/** Fit integer backing dimensions without exceeding the pixel budget, even for thin rasters. */
export function fitRasterSize(pixelWidth: number, pixelHeight: number, pixelBudget: number): { pixelWidth: number; pixelHeight: number } {
    if (pixelWidth * pixelHeight <= pixelBudget) return { pixelWidth, pixelHeight };
    const scale = Math.sqrt(pixelBudget / (pixelWidth * pixelHeight));
    pixelWidth = Math.max(1, Math.floor(pixelWidth * scale));
    pixelHeight = Math.max(1, Math.floor(pixelHeight * scale));

    if (pixelWidth * pixelHeight > pixelBudget) {
        if (pixelWidth >= pixelHeight) pixelWidth = Math.floor(pixelBudget / pixelHeight);
        else pixelHeight = Math.floor(pixelBudget / pixelWidth);
    }

    return { pixelWidth, pixelHeight };
}
