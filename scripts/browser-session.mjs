import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";

export const sleep = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));

async function withTimeout(promise, milliseconds, message) {
    let timer;

    try {
        return await Promise.race([
            promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error(message)), milliseconds);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

export async function browserSession({ timeoutMs = 30_000 } = {}) {
    const chrome = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const profile = await mkdtemp(join(tmpdir(), "osu-preview-benchmark-"));
    let browser;
    let socket;
    let processError;
    let closed = false;
    let nextId = 0;
    const pending = new Map();
    const eventWaiters = new Map();
    let processExited = Promise.resolve();

    function rejectPending(error) {
        for (const request of pending.values()) {
            clearTimeout(request.timer);
            request.reject(error);
        }

        pending.clear();

        for (const waiters of eventWaiters.values()) {
            for (const waiter of waiters) {
                clearTimeout(waiter.timer);
                waiter.reject(error);
            }
        }

        eventWaiters.clear();
    }

    async function close() {
        if (closed) return;
        closed = true;
        rejectPending(new Error("Chrome session closed"));
        socket?.close();
        browser?.kill();
        await withTimeout(processExited, 1000, "Chrome did not exit").catch(() => {});
        const target = resolve(profile);
        if (!target.startsWith(resolve(tmpdir()) + sep)) throw new Error("Invalid temporary profile");

        for (let attempt = 0; attempt < 10; attempt++) {
            try {
                await rm(target, { recursive: true, force: true });

                return;
            } catch (error) {
                if (attempt === 9) {
                    console.warn(`Warning: failed to remove temporary Chrome profile ${target}: ${error instanceof Error ? error.message : String(error)}`);

                    return;
                }

                await sleep(100);
            }
        }
    }

    function waitForEvent(method) {
        if (closed || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Chrome debugging connection is closed"));

        return new Promise((resolve, reject) => {
            let list = eventWaiters.get(method);

            if (!list) {
                list = new Set();
                eventWaiters.set(method, list);
            }

            const waiter = {
                resolve,
                reject,
                timer: setTimeout(() => {
                    list.delete(waiter);
                    reject(new Error(`${method} timed out after ${timeoutMs} ms`));
                }, timeoutMs),
            };
            list.add(waiter);
        });
    }

    async function navigate(url) {
        const loaded = waitForEvent("Page.loadEventFired");

        try {
            await send("Page.navigate", { url });
        } catch (error) {
            loaded.catch(() => {});

            throw error;
        }

        await loaded;
    }

    function send(method, params = {}) {
        if (closed || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Chrome debugging connection is closed"));

        return new Promise((resolve, reject) => {
            const id = ++nextId;
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error(`${method} timed out after ${timeoutMs} ms`));
            }, timeoutMs);
            pending.set(id, { resolve, reject, timer });

            try {
                socket.send(JSON.stringify({ id, method, params }));
            } catch (error) {
                pending.delete(id);
                clearTimeout(timer);
                reject(error);
            }
        });
    }

    try {
        browser = spawn(
            chrome,
            [
                "--headless=new",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-extensions",
                "--remote-debugging-port=0",
                `--user-data-dir=${profile}`,
                "about:blank",
            ],
            { windowsHide: true, stdio: "ignore" }
        );

        processExited = new Promise((done) => {
            browser.once("exit", () => {
                processError ??= new Error("Chrome exited");
                rejectPending(processError);
                done();
            });
            browser.once("error", (error) => {
                processError = error;
                rejectPending(error);
                done();
            });
        });
        let port;
        const deadline = Date.now() + Math.min(timeoutMs, 10_000);

        while (Date.now() < deadline) {
            if (processError) throw processError;

            try {
                port = Number((await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]);
                if (port) break;
            } catch {
                /* Chrome is still starting. */
            }

            await sleep(100);
        }

        if (processError) throw processError;
        if (!port) throw new Error("Chrome did not start its debugging endpoint");
        const targets = await withTimeout(
            fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(timeoutMs) }).then((response) => response.json()),
            timeoutMs,
            "Chrome target discovery timed out"
        );
        const page = targets.find((target) => target.type === "page");
        if (!page) throw new Error("Chrome opened no page target");
        socket = new WebSocket(page.webSocketDebuggerUrl);
        socket.addEventListener("close", () => rejectPending(new Error("Chrome debugging connection closed")));
        socket.addEventListener("error", () => rejectPending(new Error("Chrome debugging connection failed")));
        socket.addEventListener("message", (event) => {
            const message = JSON.parse(event.data);

            if (!message.id) {
                const waiters = message.method ? eventWaiters.get(message.method) : undefined;

                if (waiters && waiters.size > 0) {
                    eventWaiters.delete(message.method);

                    for (const waiter of waiters) {
                        clearTimeout(waiter.timer);
                        waiter.resolve(message.params);
                    }
                }

                return;
            }

            const request = pending.get(message.id);
            if (!request) return;
            pending.delete(message.id);
            clearTimeout(request.timer);
            if (message.error) request.reject(new Error(message.error.message));
            else request.resolve(message.result);
        });
        await withTimeout(
            new Promise((done, fail) => {
                socket.addEventListener("open", done, { once: true });
                socket.addEventListener("error", () => fail(new Error("Chrome debugging connection failed")), { once: true });
                socket.addEventListener("close", () => fail(new Error("Chrome debugging connection closed")), { once: true });
            }),
            timeoutMs,
            "Chrome debugging connection timed out"
        );
        await send("Page.enable");
        await send("Runtime.enable");

        return { send, navigate, close };
    } catch (error) {
        await close();

        throw error;
    }
}
