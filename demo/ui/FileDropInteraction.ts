export interface FileDropHandlers {
    onBeatmapFile(file: File): void;
    onSkinArchive(file: File): void;
    onUnsupported(): void;
}

/** Window-level drag-and-drop router for .osu, .osz, and .osk files. */
export default class FileDropInteraction {
    private readonly events = new AbortController();
    private depth = 0;

    constructor(
        private readonly scrim: HTMLElement,
        private readonly handlers: FileDropHandlers
    ) {
        const signal = this.events.signal;
        window.addEventListener("dragenter", this.onDragEnter, { signal });
        window.addEventListener("dragover", this.onDragOver, { signal });
        window.addEventListener("dragleave", this.onDragLeave, { signal });
        window.addEventListener("drop", this.onDrop, { signal });
    }

    public dispose(): void {
        this.depth = 0;
        this.scrim.dataset.visible = "false";
        this.events.abort();
    }

    private readonly onDragEnter = (event: DragEvent): void => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        this.depth++;
        this.scrim.dataset.visible = "true";
    };

    private readonly onDragOver = (event: DragEvent): void => {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
    };

    private readonly onDragLeave = (): void => {
        this.depth = Math.max(0, this.depth - 1);
        if (this.depth === 0) this.scrim.dataset.visible = "false";
    };

    private readonly onDrop = (event: DragEvent): void => {
        event.preventDefault();
        this.depth = 0;
        this.scrim.dataset.visible = "false";
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (files.length === 0) return;

        const beatmapFile = files.find((f) => /\.(osz|osu)$/i.test(f.name));
        const oskFile = files.find((f) => /\.osk$/i.test(f.name));

        if (!beatmapFile && !oskFile) {
            this.handlers.onUnsupported();

            return;
        }

        if (beatmapFile) this.handlers.onBeatmapFile(beatmapFile);
        if (oskFile) this.handlers.onSkinArchive(oskFile);
    };
}
