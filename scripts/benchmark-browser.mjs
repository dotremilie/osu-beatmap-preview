import { browserSession, sleep } from "./browser-session.mjs";

const server = process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? "http://127.0.0.1:5173";
const browser = await browserSession();

try {
    const { send, navigate } = browser;
    const cases = [
        ["renatus", 800, 600],
        ["renatus", 2560, 1440],
        ["aspire", 800, 600],
        ["aspire", 2560, 1440],
        ["neto", 800, 600],
        ["neto", 2560, 1440],
    ];
    const body = process.argv.find((arg) => arg.startsWith("--body="))?.split("=")[1] ?? "argon";
    const dpr = process.argv.find((arg) => arg.startsWith("--dpr="))?.split("=")[1] ?? "1";

    for (const [map, width, height] of cases) {
        const url = new URL("/benchmark.html", server);
        url.searchParams.set("map", map);
        url.searchParams.set("body", body);
        url.searchParams.set("dpr", dpr);
        url.searchParams.set("width", String(width));
        url.searchParams.set("height", String(height));
        if (process.argv.includes("--full")) url.searchParams.set("full", "1");
        await navigate(url.href);
        let result;

        for (let attempt = 0; attempt < 1200; attempt++) {
            const response = await send("Runtime.evaluate", {
                expression: "JSON.stringify({href: location.href, text: document.querySelector('#results')?.textContent ?? ''})",
                returnByValue: true,
            });
            const payload = response.result?.value ? JSON.parse(response.result.value) : null;

            if (payload && payload.href === url.href && payload.text && payload.text !== "Running…") {
                result = JSON.parse(payload.text);
                break;
            }

            await sleep(100);
        }

        if (!result) throw new Error(`Timed out on ${map} ${width}x${height}`);
        if (result.error) throw new Error(result.error);
        console.log(JSON.stringify(result));
    }
} finally {
    await browser.close();
}
