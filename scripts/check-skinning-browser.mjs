import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { browserSession } from "./browser-session.mjs";

const server = process.argv[2] ?? "http://127.0.0.1:5173";
const mode = process.argv[5] ?? "argon";
const output = resolve(process.argv[3] ?? "skinning.local/current");
await mkdir(output, { recursive: true });
const root = resolve(".").replaceAll("\\", "/");
const sourceRoot = resolve(process.argv[4] ?? ".").replaceAll("\\", "/");
const fixture = await readFile("tests/fixtures/timeline.osu", "utf8");
const browser = await browserSession();

try {
    await browser.navigate(server);
    const response = await browser.send("Runtime.evaluate", {
        expression: `(async () => {
            const api = await import(${JSON.stringify(`/@fs/${sourceRoot}/src/index.ts`)});
            await import(${JSON.stringify(`/@fs/${root}/assets/fonts/torus.css`)});
            await document.fonts.ready;
            const skin = ${JSON.stringify(mode)} === "argon" ? undefined : await (await import("/skins.ts")).loadDemoSkin(${JSON.stringify(mode)});
            const prepared = new api.BeatmapLoader().loadBeatmapText(${JSON.stringify(fixture)});
            const images = [];
            document.body.innerHTML = '';
            document.body.style.cssText = 'margin:0;background:#171923;color:white;display:grid;grid-template-columns:repeat(3,320px);gap:8px';
            for (const dpr of [1, 2]) {
                for (const time of [800, 1100, 2200, 3400, 4800, 13080, 20050, 25000, 30080]) {
                    const canvas = document.createElement('canvas');
                    const view = new api.StandardBeatmapPreviewer(canvas, {width:640,height:480,devicePixelRatio:dpr,autoplay:true,skin});
                    view.loadPreparedBeatmap(prepared);
                    view.render(time);
                    const png = canvas.toDataURL();
                    images.push({name:'playfield-'+dpr+'-'+time, png});
                    const img = document.createElement('img'); img.src=png; img.style.width='320px';document.body.append(img);
                    view.dispose();
                }
                const canvas=document.createElement('canvas');
                const view=new api.StandardTimelinePreviewer(canvas,{width:640,height:46,devicePixelRatio:dpr,timeRange:30000,skin});
                view.loadPreparedBeatmap(prepared);view.render(13000);
                images.push({name:'timeline-'+dpr,png:canvas.toDataURL()});view.dispose();
            }
            const checks=[];
            if(api.ClassicSliderBody){
                for(const name of ['ClassicSliderBody','DefaultSliderBody']){
                    const body=new api[name]();
                    const paint=(setup)=>{
                        const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
                        const ctx=canvas.getContext('2d');setup(ctx);
                        body.draw(ctx,{points:[{x:-20,y:0},{x:20,y:0}],position:{x:32,y:32},style:body.getStyle(8,{red:100,green:160,blue:200,alpha:1}),bodyAlpha:1});
                        return (x,y)=>ctx.getImageData(x,y,1,1).data[3];
                    };
                    const normal=paint(()=>{}), translated=paint(ctx=>ctx.translate(40,20));
                    if(translated(72,52)!==normal(32,32) || translated(32,32)!==0)throw Error(name+' ignores translation');
                    const rotated=paint(ctx=>{ctx.translate(64,16);ctx.rotate(Math.PI/2);});
                    if(rotated(32,48)===0 || rotated(52,48)!==0)throw Error(name+' ignores rotation');
                    const faded=paint(ctx=>{ctx.globalAlpha=0.5;});
                    if(Math.abs(faded(32,32)-normal(32,32)/2)>1)throw Error(name+' ignores global alpha');
                    const clipped=paint(ctx=>{ctx.beginPath();ctx.rect(0,0,32,128);ctx.clip();});
                    if(clipped(24,32)===0 || clipped(40,32)!==0)throw Error(name+' ignores clipping');
                    const masked=paint(ctx=>{ctx.fillRect(0,0,128,128);ctx.globalCompositeOperation='destination-in';});
                    if(masked(32,32)!==normal(32,32) || masked(100,100)!==0)throw Error(name+' ignores compositing');
                    checks.push({name,canvasState:true,translatedAlpha:translated(72,52),rotatedAlpha:rotated(32,48),fadedAlpha:faded(32,32)});
                }
                for(const dpr of [1,2]){
                    const canvas=document.createElement('canvas');canvas.width=128*dpr;canvas.height=128*dpr;
                    const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
                    const body=new api.DefaultSliderBody({borderSize:8});
                    body.draw(ctx,{points:[{x:-40,y:0},{x:40,y:0}],position:{x:64,y:64.25},style:body.getStyle(16,{red:100,green:160,blue:200,alpha:1}),bodyAlpha:1});
                    const edge=(64.25-16)*dpr;
                    const pixel=Array.from(ctx.getImageData(64*dpr,Math.floor(edge),1,1).data);
                    const expected=Math.round((1-(edge-Math.floor(edge)))*255);
                    if(pixel[0]!==255 || Math.abs(pixel[3]-expected)>1)throw Error('Antialiasing pixel mismatch '+JSON.stringify({dpr,pixel,expected}));
                    checks.push({name:'antialiasing',dpr,pixel});
                }
                for(const name of ['ClassicSliderBody','DefaultSliderBody']){
                    const body=new api[name]();
                    const render=points=>{const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;const ctx=canvas.getContext('2d');body.draw(ctx,{points,position:{x:64,y:64},style:body.getStyle(16,{red:100,green:160,blue:200,alpha:1}),bodyAlpha:1});return ctx;};
                    const line=[{x:-40,y:0},{x:40,y:0}];
                    const normal=render(line), retraced=render([...line,line[0],line[0]]);
                    const a=normal.getImageData(0,0,128,128).data,b=retraced.getImageData(0,0,128,128).data;
                    if(!a.every((value,index)=>value===b[index]))throw Error(name+' retraced shading differs');
                    const centre=Array.from(normal.getImageData(64,64,1,1).data);
                    const border=Array.from(normal.getImageData(64,50,1,1).data);
                    if(name==='ClassicSliderBody' && !(centre[0]>100 && centre[3]>=177 && centre[3]<=180 && border[0]===255))throw Error('Classic profile pixel mismatch '+JSON.stringify({centre,border}));
                    if(name==='DefaultSliderBody' && !(centre[3]>75 && centre[3]<90))throw Error('Default profile pixel mismatch '+centre);
                    checks.push({name,centre,border,retracedPixelsIdentical:true});
                    for(const dpr of [1,2]){
                        const canvas=document.createElement('canvas');canvas.width=320*dpr;canvas.height=240*dpr;
                        const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
                        const arc=Array.from({length:65},(_,i)=>({x:Math.cos(i*Math.PI/48)*65,y:Math.sin(i*Math.PI/48)*65}));
                        const points=[...arc,{x:75,y:-55},{x:-75,y:55},{x:75,y:55},{x:-75,y:-55}];
                        body.draw(ctx,{points,position:{x:160,y:120},style:body.getStyle(14,{red:100,green:160,blue:200,alpha:1}),bodyAlpha:1});
                        const crossing=Array.from(ctx.getImageData(160*dpr,120*dpr,1,1).data);
                        if(crossing[3]>185 || crossing[3]<70)throw Error(name+' crossing accumulated alpha '+crossing);
                        const png=canvas.toDataURL();
                        images.push({name:name+'-curves-crossings-'+dpr,png});
                        const img=document.createElement('img');img.src=png;img.style.width='320px';document.body.append(img);
                        checks.push({name,dpr,crossing});
                    }
                }
            }
            globalThis.__skinningImages=images;
            return {names:images.map(image=>image.name),checks};
        })()`,
        awaitPromise: true,
        returnByValue: true,
    });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    const { names, checks } = response.result.value;
    const manifest = [];

    // Keep individual protocol responses bounded even when filtered PNGs grow.
    for (let index = 0; index < names.length; index++) {
        const captured = await browser.send("Runtime.evaluate", {
            expression: `globalThis.__skinningImages[${index}]`,
            returnByValue: true,
        });
        if (captured.exceptionDetails) throw new Error(JSON.stringify(captured.exceptionDetails));
        const { name, png } = captured.result.value;
        await writeFile(resolve(output, `${name}.png`), Buffer.from(png.split(",")[1], "base64"));
        manifest.push(name);
    }

    const screenshot = await browser.send("Page.captureScreenshot", { captureBeyondViewport: true });
    await writeFile(resolve(output, "overview.png"), Buffer.from(screenshot.data, "base64"));
    await writeFile(resolve(output, "manifest.json"), JSON.stringify(manifest, null, 2));
    console.log(JSON.stringify({ images: names.length, output, checks }));
} finally {
    await browser.close();
}
