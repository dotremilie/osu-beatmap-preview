import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), mkdtemp: vi.fn(), readFile: vi.fn(), rm: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn }));
vi.mock("node:fs/promises", () => ({ mkdtemp: mocks.mkdtemp, readFile: mocks.readFile, rm: mocks.rm }));
import { browserSession } from "../scripts/browser-session.mjs";

const profile = join(tmpdir(), "osu-preview-benchmark-test");
let child;
let socket;
let openSocket;
let silentMethods;

class FakeWebSocket extends EventTarget {
    static OPEN = 1;
    readyState = 0;
    constructor() {
        super();
        socket = this;

        if (openSocket) {
            queueMicrotask(() => {
                this.readyState = 1;
                this.dispatchEvent(new Event("open"));
            });
        }
    }

    send(text) {
        const { id, method } = JSON.parse(text);

        if (!silentMethods.has(method)) {
            queueMicrotask(() => {
                this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify({ id, result: {} }) }));
            });
        }
    }

    close() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.dispatchEvent(new Event("close"));
    }
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    openSocket = true;
    silentMethods = new Set();
    child = new EventEmitter();
    child.kill = vi.fn(() => child.emit("exit", 0));
    mocks.spawn.mockReturnValue(child);
    mocks.mkdtemp.mockResolvedValue(profile);
    mocks.readFile.mockResolvedValue("9222\n");
    mocks.rm.mockResolvedValue(undefined);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => [{ type: "page", webSocketDebuggerUrl: "ws://localhost/test" }] }));
    vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("browser session failure handling", () => {
    it("releases its process and temporary profile when target discovery fails", async () => {
        fetch.mockResolvedValue({ json: async () => [] });
        await expect(browserSession()).rejects.toThrow("no page target");
        expect(child.kill).toHaveBeenCalledOnce();
        expect(mocks.rm).toHaveBeenCalledWith(profile, { recursive: true, force: true });
    });

    it("handles executable startup errors and still removes the profile", async () => {
        mocks.spawn.mockImplementation(() => {
            queueMicrotask(() => child.emit("error", new Error("executable missing")));

            return child;
        });
        await expect(browserSession()).rejects.toThrow("executable missing");
        expect(mocks.rm).toHaveBeenCalledOnce();
    });

    it("bounds endpoint startup waits and cleans up after timeout", async () => {
        mocks.readFile.mockRejectedValue(new Error("not written"));
        const failure = expect(browserSession({ timeoutMs: 50 })).rejects.toThrow("did not start");
        await vi.advanceTimersByTimeAsync(100);
        await failure;
        expect(child.kill).toHaveBeenCalledOnce();
        expect(mocks.rm).toHaveBeenCalledOnce();
    });

    it("bounds socket connection waits and cleans up after timeout", async () => {
        openSocket = false;
        const failure = expect(browserSession({ timeoutMs: 50 })).rejects.toThrow("connection timed out");
        await vi.advanceTimersByTimeAsync(51);
        await failure;
        expect(child.kill).toHaveBeenCalledOnce();
        expect(mocks.rm).toHaveBeenCalledOnce();
    });

    it("rejects unanswered commands and clears their timers", async () => {
        const session = await browserSession({ timeoutMs: 50 });
        silentMethods.add("Runtime.evaluate");
        const failure = expect(session.send("Runtime.evaluate")).rejects.toThrow("Runtime.evaluate timed out");
        await vi.advanceTimersByTimeAsync(51);
        await failure;
        await session.close();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("rejects pending commands when the connection closes and disposes only once", async () => {
        const session = await browserSession();
        silentMethods.add("Runtime.evaluate");
        const failure = expect(session.send("Runtime.evaluate")).rejects.toThrow("connection closed");
        socket.close();
        await failure;
        await session.close();
        await session.close();
        await expect(session.send("Page.enable")).rejects.toThrow("closed");
        expect(child.kill).toHaveBeenCalledOnce();
        expect(mocks.rm).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
    });
});
