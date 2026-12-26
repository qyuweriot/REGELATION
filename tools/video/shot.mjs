// shot.mjs <shots.mjs> name[,name…]            films shots of the game with a moving camera -> $VID_WORK/shots/<name>.mp4, .json (sound cues)
//   STILL=0,1.2   only these moments, as $VID_WORK/shots/<name>_<t>.png    N=8 samples a frame   RES=2560x1440   FPS=30
// A shot: {level, pre:'moves already made', keys:[[t,'R'],…], rate:t=>speed, dur, cams:['01_a',…] (folders of $VID_WORK/plates, or '/01' = the game's own plate),
//          path:[{t,pos,tgt,fov,roll}…], focus:[x,y,z]|t=>…, lens:radius, setup:fn run in the page, warm:seconds, lead:[['L',.3]…] keys played before the first frame,
//          rate:t=>game seconds per second, each:fn(plate,t) run in the page before every frame,
//          bare:true = the scenery alone, no ice and no lantern}
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {WORK,serve,chrome,MUTE,encoder} from './lib.mjs'
const {shots}=await import(pathToFileURL(resolve(process.argv[2]))),out=WORK+'/shots',FPS=+process.env.FPS||30
const [RW,RH]=(process.env.RES||'2560x1440').split('x').map(Number)
mkdirSync(out,{recursive:true})
const site=await serve(),b=await chrome()
// a curve through the keys that stops for nothing: monotone in time, smooth in speed, eased only at the ends that ask for it
export function along(keys,t) {
  if(keys.length===1) return keys[0]
  let i=0;while(i<keys.length-2&&t>keys[i+1].t) i++
  const a=keys[i],c=keys[i+1],h=c.t-a.t,u=Math.min(1,Math.max(0,(t-a.t)/h)),K=k=>keys[Math.max(0,Math.min(keys.length-1,k))]
  const vel=(k,f)=>{const p=K(k-1),q=K(k+1);return K(k).hold?0:(f(q)-f(p))/Math.max(1e-6,q.t-p.t)}
  const f=g=>{const m0=vel(i,g)*h,m1=vel(i+1,g)*h,x=g(a),y=g(c);return x*(2*u**3-3*u*u+1)+m0*(u**3-2*u*u+u)+y*(3*u*u-2*u**3)+m1*(u**3-u*u)}
  return {pos:[0,1,2].map(j=>f(k=>k.pos[j])),tgt:[0,1,2].map(j=>f(k=>k.tgt[j])),fov:Math.exp(f(k=>Math.log(k.fov??30))),roll:f(k=>k.roll??0)}
}
const halton=(i,q)=>{let f=1,r=0;while(i>0){f/=q;r+=f*(i%q);i=Math.floor(i/q)}return r}
for(const name of process.argv[3].split(',')) {
  const s=shots[name],still=process.env.STILL?.split(',').map(Number),N=+process.env.N||s.n||16,errs=[],t0=Date.now()
  const p=await b.newPage({viewport:{width:RW*.75,height:RH*.75},deviceScaleFactor:4/3})
  p.on('pageerror',e=>errs.push(e.message.slice(0,600)));p.on('console',m=>['error','warning'].includes(m.type())&&errs.push(m.text().slice(0,300)))
  await p.addInitScript(bare=>{window.__cues=[];window.__fr=0;if(bare) window.__fix=f=>({...f,cubes:[],dust:[],ball:{...f.ball,p:[0,0,-60]}});localStorage.setItem('fukuhyo.v1',JSON.stringify({settings:{scale:1}}))},!!s.bare)
  await p.route('**/src/audio/audio.js',r=>r.fulfill(MUTE))
  await p.route('**/vp/**',r=>{const f=new URL(r.request().url()).pathname.replace(/^\/vp\//,'');try {r.fulfill({body:readFileSync(`${WORK}/plates/${f}`),contentType:f.endsWith('json')?'application/json':'image/webp'})} catch {r.fulfill({status:404})}})
  // the hooks must be in place before the game makes its renderer
  await p.route('**/src/game/main.js',async r=>{const q=await r.fetch();r.fulfill({response:q,body:`import {installHooks} from '/tools/video/cine.js';installHooks();\n`+(await q.text()).replace('renderer.draw(lastFrame)','renderer.draw(window.__fix?window.__fix(lastFrame):lastFrame)')})})
  await p.goto(`${site.url}/?level=${s.level}&manual=1`);await p.waitForFunction(()=>window.__game,null,{timeout:40000})
  await p.addStyleTag({content:'body>*:not(canvas):not(main),main>*:not(canvas),#ui{visibility:hidden!important}canvas{visibility:visible!important}'})
  await p.evaluate(async([pre,cams,RW,RH,setup,warm,lead,eachSrc])=>{
    const {createCine,lookAt}=await import('/tools/video/cine.js'),G=window.__game,canvas=document.querySelector('canvas')
    for(let i=0;i<30;i++) G.step(1/60)
    if(pre) {await G.play(pre,{speed:Infinity})}
    const C=window.__C=await createCine(canvas,{width:RW,height:RH}),src=[]
    for(const c of cams) src.push(await C.addSource(c[0]==='/'?`/plates${c}/`:`/vp/${c}/`))
    const pl=G.r._cur();C.attach(pl);if(setup) (0,eval)('('+setup+')')(pl,G)
    const len=v=>Math.hypot(...v),sub=(a,b)=>a.map((x,i)=>x-b[i])
    window.__cam=k=>{const c=lookAt([...k.pos],k.tgt,k.fov,RW/RH,k.roll)
      if(k.lens) {for(let i=0;i<3;i++) c.pos[i]+=c.right[i]*k.lens[0]+c.up[i]*k.lens[1]
        const f=sub(k.focus,c.pos),l=len(f),old=sub(k.focus,k.pos),lo=len(old),d=c.fwd.map((x,i)=>x+f[i]/l-old[i]/lo);Object.assign(c,lookAt(c.pos,c.pos.map((x,i)=>x+d[i]),k.fov,RW/RH,k.roll))}
      const w=src.map(q=>1/(.02+len(sub(q.cam.pos,c.pos))**2+(4*len(sub(q.cam.fwd,c.fwd)))**2)),m=Math.max(...w)
      C.render(pl,c,src,w.map(x=>x/m))}
    const each=eachSrc&&(0,eval)('('+eachSrc+')');window.__frame=(subs)=>{each?.(pl,subs[0].at);window.__cineHooks.noHistory=true;C.clear();for(const q of subs){for(const k of q.press||[]) G.press(k);__cam(q);if(q.dt>0||q.first) G.step(q.dt);else G.step(0);C.accumulate(1)}C.present();window.__fr++}
    __cam(subs0(cams));function subs0(){return {pos:src[0].cam.pos,tgt:src[0].cam.pos.map((x,i)=>x+src[0].cam.fwd[i]),fov:src[0].cam.fovy*180/Math.PI,roll:0}}
    G.r.resize();for(let i=0;i<Math.round((warm??1.5)*60);i++) G.step(1/60);for(const [k,t] of lead||[]) {if(k) G.press(k);for(let i=0;i<Math.round(t*120);i++) G.step(1/120)}
    window.__cues.length=0;window.__fr=0
  },[s.pre||'',s.cams,RW,RH,s.setup?.toString(),s.warm,s.lead,s.each?.toString()])
  const ff=still?null:encoder(`${out}/${name}.mp4`,FPS,{crf:10,preset:'faster'}),frames=Math.round(s.dur*FPS),done=new Set(),shutter=s.shutter??.5
  let last=0
  for(let i=0;i<frames;i++) {
    const want=!still||still.some(t=>Math.round(t*FPS)===i),n=want?N:1,subs=[]
    for(let j=0;j<n;j++) {
      const t=(i+(want?shutter*(j+.5)/n:0))/FPS,k=along(s.path,t),press=(s.keys||[]).filter((q,z)=>q[0]<=t&&!done.has(z)&&done.add(z)).map(q=>q[1])
      const a=2*Math.PI*halton(j+1,2),r=Math.sqrt(halton(j+1,3))*(typeof s.lens==='function'?s.lens(t):s.lens||0)
      const F=typeof s.focus==='function'?s.focus(t):s.focus||k.tgt
      subs.push({...k,at:i/FPS,press,dt:Math.max(0,t-last)*(s.rate?s.rate(t):1),focus:F,lens:r?[r*Math.cos(a),r*Math.sin(a)]:null});last=t
    }
    await p.evaluate(q=>window.__frame(q),subs)
    if(!want) continue
    if(still) {await p.screenshot({path:`${out}/${name}_${(i/FPS).toFixed(2)}.png`,scale:'device',timeout:240000});continue}
    const f=await p.screenshot({type:'jpeg',quality:98,scale:'device',timeout:240000});if(!ff.stdin.write(f)) await once(ff.stdin,'drain')
  }
  if(ff) {ff.stdin.end();await once(ff,'close');writeFileSync(`${out}/${name}.json`,JSON.stringify({name,fps:FPS,frames,cues:(await p.evaluate(()=>window.__cues)).map(c=>[c[0]/FPS,...c.slice(1)])}))}
  console.log(name,`${((Date.now()-t0)/1000).toFixed(0)}s`,[...new Set(errs)].slice(0,4).join('\n'));await p.close()
}
await b.close();site.close()
