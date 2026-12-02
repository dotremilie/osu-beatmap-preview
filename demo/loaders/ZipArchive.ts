export interface ZipEntryRecord {
    readonly name: string;
    readonly normalizedName: string;
    readonly compressionMethod: number;
    readonly compressedSize: number;
    readonly uncompressedSize: number;
    readonly localHeaderOffset: number;
}

export interface ZipArchive {
    readonly archiveName: string;
    readonly entries: ReadonlyMap<string, ZipEntryRecord>;
    readEntryBytes(entry: ZipEntryRecord): Promise<Uint8Array>;
    findEntry(relativePath: string): ZipEntryRecord | null;
    getFileBlob(relativePath: string, mimeType?: string): Promise<Blob | null>;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;
const MAX_DECOMPRESSED_ENTRY_BYTES = 64 * 1024 * 1024;
const ZIP64_COUNT_SENTINEL = 0xffff;
const ZIP64_SIZE_SENTINEL = 0xffffffff;

const utf8 = new TextDecoder("utf-8");

export function normalizeZipPath(path: string): string {
    return path.trim().replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "").toLowerCase();
}

function isIgnoredMetadataPath(normalizedPath: string): boolean {
    if (!normalizedPath || normalizedPath.endsWith("/")) return true;
    if (normalizedPath.startsWith("__macosx/") || normalizedPath.includes("/__macosx/")) return true;
    const baseName = normalizedPath.slice(normalizedPath.lastIndexOf("/") + 1);

    return baseName.startsWith("._");
}

export function guessMimeType(path: string): string {
    const ext = path.split(".").pop()?.toLowerCase() ?? "";

    switch (ext) {
        case "mp3": return "audio/mpeg";
        case "ogg": return "audio/ogg";
        case "wav": return "audio/wav";
        case "m4a": return "audio/mp4";
        case "jpg":
        case "jpeg": return "image/jpeg";
        case "png": return "image/png";
        case "webp": return "image/webp";
        case "svg": return "image/svg+xml";
        default: return "application/octet-stream";
    }
}

function findEndOfCentralDirectory(view: DataView): number {
    const minOffset = Math.max(0, view.byteLength - 65557);

    for (let offset = view.byteLength - 22; offset >= minOffset; offset--) {
        if (view.getUint32(offset, true) !== EOCD_SIGNATURE) continue;
        const commentLength = view.getUint16(offset + 20, true);
        if (offset + 22 + commentLength === view.byteLength) return offset;
    }

    return -1;
}

function parseZipDirectory(bytes: Uint8Array, archiveName: string): Map<string, ZipEntryRecord> {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const eocdOffset = findEndOfCentralDirectory(view);
    if (eocdOffset < 0) throw new Error(`Not a valid ZIP archive: ${archiveName}`);

    const entryCount = view.getUint16(eocdOffset + 10, true);
    const centralDirOffset = view.getUint32(eocdOffset + 16, true);

    if (entryCount === ZIP64_COUNT_SENTINEL || centralDirOffset === ZIP64_SIZE_SENTINEL) {
        throw new Error(`ZIP64 archives are not supported: ${archiveName}`);
    }

    if (centralDirOffset > view.byteLength) {
        throw new Error(`Corrupted ZIP central directory: ${archiveName}`);
    }

    const entries = new Map<string, ZipEntryRecord>();
    let cursor = centralDirOffset;

    for (let i = 0; i < entryCount; i++) {
        if (cursor + 46 > view.byteLength || view.getUint32(cursor, true) !== CENTRAL_DIR_SIGNATURE) {
            throw new Error(`Corrupted ZIP central directory entry: ${archiveName}`);
        }

        const flags = view.getUint16(cursor + 8, true);
        const compressionMethod = view.getUint16(cursor + 10, true);
        const compressedSize = view.getUint32(cursor + 20, true);
        const uncompressedSize = view.getUint32(cursor + 24, true);
        const fileNameLength = view.getUint16(cursor + 28, true);
        const extraLength = view.getUint16(cursor + 30, true);
        const commentLength = view.getUint16(cursor + 32, true);
        const localHeaderOffset = view.getUint32(cursor + 42, true);

        const nameStart = cursor + 46;
        const nameEnd = nameStart + fileNameLength;
        const nextCursor = nameEnd + extraLength + commentLength;

        if (nextCursor > view.byteLength) {
            throw new Error(`Truncated ZIP central directory entry: ${archiveName}`);
        }

        const name = utf8.decode(bytes.subarray(nameStart, nameEnd));
        const normalizedName = normalizeZipPath(name);

        if (!isIgnoredMetadataPath(normalizedName)) {
            if ((flags & 0x1) !== 0) {
                throw new Error(`Encrypted ZIP entries are not supported: ${name}`);
            }

            if (
                compressedSize === ZIP64_SIZE_SENTINEL ||
                uncompressedSize === ZIP64_SIZE_SENTINEL ||
                localHeaderOffset === ZIP64_SIZE_SENTINEL
            ) {
                throw new Error(`ZIP64 entry is not supported: ${name}`);
            }

            entries.set(normalizedName, {
                name,
                normalizedName,
                compressionMethod,
                compressedSize,
                uncompressedSize,
                localHeaderOffset,
            });
        }

        cursor = nextCursor;
    }

    return entries;
}

async function inflateRaw(compressed: Uint8Array, entryName: string, maxBytes: number): Promise<Uint8Array> {
    if (typeof DecompressionStream === "undefined") {
        throw new Error("This browser does not support DecompressionStream for compressed archives");
    }

    const stream = new Blob([compressed as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            totalBytes += value.byteLength;

            if (totalBytes > maxBytes) {
                await reader.cancel();

                throw new Error(`Archive entry exceeds size limit (${Math.round(maxBytes / 1024 / 1024)} MiB): ${entryName}`);
            }

            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }

    const result = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.byteLength;
    }

    return result;
}

async function extractEntryBytes(bytes: Uint8Array, entry: ZipEntryRecord): Promise<Uint8Array> {
    if (entry.uncompressedSize > MAX_DECOMPRESSED_ENTRY_BYTES) {
        throw new Error(`Archive entry exceeds size limit (${Math.round(MAX_DECOMPRESSED_ENTRY_BYTES / 1024 / 1024)} MiB): ${entry.name}`);
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const offset = entry.localHeaderOffset;

    if (offset + 30 > view.byteLength || view.getUint32(offset, true) !== LOCAL_FILE_SIGNATURE) {
        throw new Error(`Corrupted archive entry: ${entry.name}`);
    }

    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > bytes.byteLength) throw new Error(`Truncated archive entry: ${entry.name}`);

    const slice = bytes.subarray(dataStart, dataEnd);
    if (entry.compressionMethod === 0) return slice.slice();
    if (entry.compressionMethod === 8) return inflateRaw(slice, entry.name, MAX_DECOMPRESSED_ENTRY_BYTES);

    throw new Error(`Unsupported compression method (${entry.compressionMethod}) in entry: ${entry.name}`);
}

/** Zero-dependency ZIP reader shared by .osz beatmapsets and .osk skin packages. */
export function openZipArchive(buffer: ArrayBuffer, archiveName: string): ZipArchive {
    const bytes = new Uint8Array(buffer);
    const entries = parseZipDirectory(bytes, archiveName);
    const blobCache = new Map<string, Blob>();

    function findEntry(relativePath: string): ZipEntryRecord | null {
        const key = normalizeZipPath(relativePath);
        if (!key) return null;
        const direct = entries.get(key);
        if (direct) return direct;

        for (const entry of entries.values()) {
            if (entry.normalizedName.endsWith(`/${key}`)) return entry;
        }

        return null;
    }

    return {
        archiveName,
        entries,
        readEntryBytes: (entry) => extractEntryBytes(bytes, entry),
        findEntry,
        async getFileBlob(relativePath: string, mimeType?: string): Promise<Blob | null> {
            const key = normalizeZipPath(relativePath);
            if (!key) return null;
            const cached = blobCache.get(key);
            if (cached) return cached;

            const record = findEntry(key);
            if (!record) return null;

            const data = await extractEntryBytes(bytes, record);
            const blob = new Blob([data as BlobPart], { type: mimeType ?? guessMimeType(record.name) });
            blobCache.set(key, blob);

            return blob;
        },
    };
}
