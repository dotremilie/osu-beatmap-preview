import { openZipArchive } from "./ZipArchive";

export interface BeatmapArchiveDifficulty {
    readonly path: string;
    readonly title: string;
    readonly artist: string;
    readonly creator: string;
    readonly version: string;
    readonly text: string;
}

export interface BeatmapArchive {
    readonly archiveName: string;
    readonly difficulties: readonly BeatmapArchiveDifficulty[];
    getFileBlob(relativePath: string, mimeType?: string): Promise<Blob | null>;
}

const utf8 = new TextDecoder("utf-8");

function parseOsuHeaderMetadata(text: string, fallbackName: string): Omit<BeatmapArchiveDifficulty, "path" | "text"> {
    const read = (key: string): string => {
        const match = text.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));

        return match?.[1]?.trim() ?? "";
    };

    const isStandardMode = (read("Mode") || "0") === "0";
    const rawVersion = read("Version") || fallbackName.replace(/\.osu$/i, "");

    return {
        title: read("Title") || fallbackName.replace(/\.osu$/i, ""),
        artist: read("Artist"),
        creator: read("Creator"),
        version: isStandardMode ? rawVersion : `${rawVersion} (non-standard)`,
    };
}

/** Extracts standard .osu difficulties, audio, and background images from a consumer-supplied .osz ZIP buffer. */
export async function loadBeatmapArchive(buffer: ArrayBuffer, archiveName: string): Promise<BeatmapArchive> {
    const zip = openZipArchive(buffer, archiveName);
    const osuEntries = [...zip.entries.values()].filter((entry) => entry.normalizedName.endsWith(".osu"));

    if (osuEntries.length === 0) {
        throw new Error(`No .osu beatmaps found inside ${archiveName}`);
    }

    const decoded: { entry: BeatmapArchiveDifficulty; standard: boolean }[] = [];

    for (const record of osuEntries) {
        const raw = await zip.readEntryBytes(record);
        const text = utf8.decode(raw);
        const modeMatch = text.match(/^Mode:\s*(\d+)/m);
        const standard = !modeMatch || modeMatch[1] === "0";
        const meta = parseOsuHeaderMetadata(text, record.name);
        decoded.push({
            standard,
            entry: { path: record.name, text, ...meta },
        });
    }

    const standardOnly = decoded.filter((item) => item.standard);
    const selected = (standardOnly.length > 0 ? standardOnly : decoded)
        .map((item) => item.entry)
        .sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));

    return {
        archiveName,
        difficulties: selected,
        getFileBlob: (relativePath, mimeType) => zip.getFileBlob(relativePath, mimeType),
    };
}
