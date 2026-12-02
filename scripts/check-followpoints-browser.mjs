import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { browserSession } from "./browser-session.mjs";

const server = process.argv[2] ?? "http://127.0.0.1:5173";
const output = resolve(process.argv[3] ?? "followpoints.local/current");
const root = resolve(".").replaceAll("\\", "/");
const glyph = await readFile("tests/fixtures/lazer-chevron-right.png");
await mkdir(output, { recursive: true });
const browser = await browserSession();

try {
    await browser.navigate(server);
    const response = await browser.send("Runtime.evaluate", {
        expression: `(async () => {
            const {default: ArgonFollowPoint} = await import(${JSON.stringify(`/@fs/${root}/src/skinning/argon/ArgonFollowPoint.ts`)});
            const glyph = new Image();
            glyph.src = 'data:image/png;base64,${glyph.toString("base64")}';
            await glyph.decode();
            const component = new ArgonFollowPoint();
            const linear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            const srgb = c => c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
            const tint = rgb => 'rgb(' + rgb.map(c => srgb(linear(c / 255) * linear(0.2)) * 255).join(',') + ')';
            const textures = [true, false].map(dimmed => {
                const canvas = document.createElement('canvas'); canvas.width=49; canvas.height=81;
                const ctx = canvas.getContext('2d'); ctx.drawImage(glyph,0,0);
                ctx.globalCompositeOperation='source-in';
                const gradient=ctx.createLinearGradient(0,0,0,81);
                gradient.addColorStop(0,dimmed ? tint([252,97,143]) : '#FC618F');
                gradient.addColorStop(1,dimmed ? tint([187,26,65]) : '#BB1A41');
                ctx.fillStyle=gradient; ctx.fillRect(0,0,49,81);
                return canvas;
            });
            const checks=[], images=[];
            const cases=[
                {name:'settled',time:400,rotation:0,scale:1,opacity:1,x:32},
                {name:'entrance',time:200,rotation:0,scale:1.125,opacity:0.5,x:29.5},
                {name:'fade-out',time:1000,rotation:0,scale:1,opacity:0.5,x:32},
                {name:'vertical',time:400,rotation:Math.PI/2,scale:1,opacity:1,x:32},
                {name:'diagonal',time:400,rotation:Math.PI/4,scale:1,opacity:1,x:32},
                {name:'high-ar',time:300,fadeOut:200,rotation:0,scale:1.03125,opacity:0.375,x:31.375},
            ];
            for(const dpr of [1,2]) for(const zoom of [1,8]) for(const background of ['transparent','#171923']) for(const scenario of cases){
                const paint=reference=>{
                    // Minify the reference with area coverage, avoiding Canvas's bilinear
                    // sampling of a 49x81 atlas glyph directly into an eight-pixel icon.
                    const sampling=reference && zoom===1 ? 8 : 1;
                    const canvas=document.createElement('canvas');canvas.width=64*dpr*zoom*sampling;canvas.height=canvas.width;
                    const ctx=canvas.getContext('2d');ctx.scale(dpr*zoom*sampling,dpr*zoom*sampling);
                    if(background!=='transparent'){ctx.fillStyle=background;ctx.fillRect(0,0,64,64);}
                    ctx.globalAlpha=0.8;
                    const point={startX:22,startY:32,endX:32,endY:32,rotationRadians:scenario.rotation,scale:1,fadeInTimeMs:0,fadeOutTimeMs:scenario.fadeOut??800};
                    if(reference){
                        ctx.translate(scenario.x,32);ctx.rotate(scenario.rotation);ctx.scale(scenario.scale,scenario.scale);
                        ctx.globalAlpha*=scenario.opacity;ctx.globalCompositeOperation='lighter';ctx.translate(-6,-4);
                        const width=8*49/81;
                        textures.forEach((texture,index)=>ctx.drawImage(texture,index*4+(8-width)/2,0,width,8));
                    }else component.draw(ctx,point,scenario.time);
                    if(sampling===1)return canvas;
                    const result=document.createElement('canvas');result.width=canvas.width/sampling;result.height=result.width;
                    const target=result.getContext('2d');
                    const source=ctx.getImageData(0,0,canvas.width,canvas.height).data;
                    const pixels=target.createImageData(result.width,result.height);
                    for(let y=0;y<result.height;y++)for(let x=0;x<result.width;x++){
                        let alpha=0;const rgb=[0,0,0];
                        for(let sy=0;sy<sampling;sy++)for(let sx=0;sx<sampling;sx++){
                            const index=((y*sampling+sy)*canvas.width+x*sampling+sx)*4;
                            alpha+=source[index+3];
                            for(let c=0;c<3;c++)rgb[c]+=source[index+c]*source[index+3];
                        }
                        const index=(y*result.width+x)*4;
                        pixels.data[index+3]=alpha/(sampling*sampling);
                        for(let c=0;c<3;c++)pixels.data[index+c]=alpha ? rgb[c]/alpha : 0;
                    }
                    target.putImageData(pixels,0,0);return result;
                };
                const actual=paint(false),reference=paint(true);
                const a=actual.getContext('2d').getImageData(0,0,actual.width,actual.height).data;
                const b=reference.getContext('2d').getImageData(0,0,reference.width,reference.height).data;
                let error=0,alpha=0,referenceAlpha=0;
                for(let i=0;i<a.length;i+=4){
                    for(let c=0;c<3;c++)error+=Math.abs(a[i+c]*a[i+3]/255-b[i+c]*b[i+3]/255);
                    alpha+=a[i+3];referenceAlpha+=b[i+3];
                }
                // Normalize over the icon's 12x8 box; premultiplication ignores transparent RGB.
                const meanError=error/(3*12*8*(dpr*zoom*scenario.scale)**2);
                const alphaRatio=alpha/referenceAlpha;
                const name=[scenario.name,dpr,zoom,background==='transparent'?'alpha':'dark'].join('-');
                checks.push({name,zoom,meanError,alphaRatio});
                if(dpr===2 && zoom===8){
                    images.push({name,png:actual.toDataURL()},{name:name+'-reference',png:reference.toDataURL()});
                }
            }
            return {checks,images};
        })()`,
        awaitPromise: true,
        returnByValue: true,
    });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    const { checks, images } = response.result.value;
    for (const image of images) await writeFile(resolve(output, `${image.name}.png`), Buffer.from(image.png.split(",")[1], "base64"));
    await writeFile(resolve(output, "checks.json"), JSON.stringify(checks, null, 2));
    console.log(JSON.stringify({ cases: checks.length, maxMeanError: Math.max(...checks.map(check => check.meanError)),minAlphaRatio: Math.min(...checks.map(check => check.alphaRatio)), maxAlphaRatio: Math.max(...checks.map(check => check.alphaRatio)) }, null, 2));

    // Vector coverage and the baked atlas differ slightly, especially at native size.
    // The tighter enlarged limits catch padding, tint and gradient regressions.
    if (checks.some(check => !Number.isFinite(check.meanError)
        || !Number.isFinite(check.alphaRatio)
        || check.meanError > (check.zoom === 1 ? 4 : 1.5)
        || Math.abs(check.alphaRatio - 1) > (check.zoom === 1 ? 0.08 : 0.04))) {
        throw new Error("Follow points differ from the upstream glyph reference; inspect checks.json and captures");
    }
} finally {
    await browser.close();
}
