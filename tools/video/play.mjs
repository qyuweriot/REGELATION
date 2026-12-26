// play.mjs 01:DLLURRRRU …   plays each board from its first move to the lit bowl, 60 frames a second
//  -> $VID_WORK/play/<id>.v.mp4  and  <id>.json (sound cues, for playsfx.mjs)
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {once} from 'node:events'
import {ROOT,WORK,serve,chrome,MUTE,encoder} from './lib.mjs'
import {parseLevel,initialState,step} from '../../src/engine/engine.js'
const FPS=60,out=WORK+'/play',TRY=+process.env.TRY||0
mkdirSync(out,{recursive:true})
const css=`main[data-mode=next]{visibility:hidden!important}
#ov{position:fixed;inset:0;pointer-events:none;z-index:9;color:#f5f5f3;font-family:"Hiragino Mincho ProN",serif;text-shadow:0 0 10px #08131dcc,0 0 3px #08131d99}
#ov .n{position:absolute;left:56px;top:40px;font-size:27px;letter-spacing:.16em}#ov .n b{font-weight:400;font-size:21px;opacity:.72;margin-right:1em;letter-spacing:.06em}
#ov .k{position:absolute;right:56px;bottom:52px;display:grid;grid-template-columns:repeat(3,50px);gap:7px;justify-content:end}
#ov .k i{height:50px;border:1.5px solid #f5f5f38c;border-radius:9px;background:#0a192680;display:grid;place-items:center;font:400 22px "Hiragino Sans";text-shadow:none}
#ov .k i.on{background:#ffb469;border-color:#ffd2a2;color:#1b1206;box-shadow:0 0 22px #ffb46988}
#ov .x{position:absolute;right:240px;bottom:52px;display:none;height:50px;min-width:50px;padding:0 14px;border:1.5px solid #ffd2a2;border-radius:9px;background:#ffb469;color:#1b1206;place-items:center;font:400 20px "Hiragino Sans";text-shadow:none;box-shadow:0 0 22px #ffb46988}
#ov .c{position:absolute;right:56px;bottom:172px;font-size:21px;letter-spacing:.08em}#ov .c span{font-size:30px}`
const site=await serve(),b=await chrome()
for(const a of process.argv.slice(2)) {
  const [id,moves]=a.split(':'),raw=JSON.parse(readFileSync(`${ROOT}/levels/${id}.json`)),L=parseLevel(readFileSync(`${ROOT}/levels/${id}.json`,'utf8')),errs=[],t0=Date.now()
  // how long a person would look before the next key: hardly at all while walking, longer once something has happened
  const rest=[]
  { let s=initialState(L)
    for(let i=0;i<moves.length;i++) {
      const r=step(L,s,'RULD'.indexOf(moves[i])),e=r.events,act=e.filter(x=>x.type!=='walk'); s=r.state
      const big=act.some(x=>x.type==='melt'||x.frozenWith?.length||(x.path?.at(-1)?.dz??x.dz)<0),same=moves[i+1]===moves[i]
      rest.push(big?.75:act.length?.42:e.some(x=>x.fall)?.38:same?.06:.2)
    } }
  const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:4/3})
  p.on('pageerror',e=>errs.push(e.message.slice(0,150)));p.on('console',m=>m.type()==='error'&&errs.push(m.text().slice(0,150)))
  await p.addInitScript(()=>{window.__cues=[];window.__fr=0;localStorage.setItem('fukuhyo.v1',JSON.stringify({settings:{scale:1}}))})
  await p.route('**/src/audio/audio.js',r=>r.fulfill(MUTE))
  await p.goto(`${site.url}/?level=${id}&manual=1`);await p.waitForFunction(()=>window.__game,null,{timeout:40000})
  await p.addStyleTag({content:css})
  await p.evaluate(([n,name,N])=>{const o=document.createElement('div');o.id='ov';o.innerHTML=`<div class=n><b>${n}</b>${name}</div><div class=c><span>0</span> / ${N}</div><div class=k><u></u><i data-k=U>↑</i><u></u><i data-k=L>←</i><i data-k=D>↓</i><i data-k=R>→</i></div><div class=x></div>`;document.body.append(o)
    window.__key=(k,n)=>{for(const e of o.querySelectorAll('i')) e.className=e.dataset.k===k?'on':'';if(n!=null) o.querySelector('.c span').textContent=n}
    window.__extra=t=>{const x=o.querySelector('.x');x.style.display=t?'grid':'none';x.textContent=t}
    window.__go=n=>{for(let i=0;i<n;i++){window.__fr++;window.__game.step(1/60)}}},[id,raw.name,moves.length])
  const ff=encoder(`${out}/${id}.v.mp4`,FPS,{vf:'scale=1920:1080:flags=lanczos',crf:18,preset:'faster'})
  let i=0
  const frame=async()=>{await p.evaluate(()=>window.__go(1));const f=await p.screenshot({type:'jpeg',quality:94,scale:'device'});if(!ff.stdin.write(f)) await once(ff.stdin,'drain');i++}
  const run=async s=>{for(let n=Math.round(s*FPS);n>0;n--) await frame()}
  // the fade-in of the board belongs to the video, not to the game's manual mode
  await p.evaluate(()=>{for(let j=0;j<90;j++) window.__game.step(1/60);window.__cues.length=0;window.__fr=0})
  await p.evaluate(([look,n])=>window.__cues.push([0,'scene',look,n]),[raw.look,+id-1])
  await run(raw.tip?2.9:1.9)
  if(id==='04') {      // the board that teaches V: look down from above, and back
    for(const s of [1.9,1.0]) {await p.evaluate(()=>window.__extra('V'));await p.evaluate(()=>window.__game.turn());await run(.25);await p.evaluate(()=>window.__extra(''));await run(s)}
  }
  if(id==='05') {await p.evaluate(()=>window.__extra('G'));await p.keyboard.down('g');await run(1.7);await p.keyboard.up('g');await p.evaluate(()=>window.__extra(''));await run(.7)}
  let win=null
  for(let k=0;k<moves.length&&!(TRY&&k>=TRY);k++) {
    await p.evaluate(([m,n])=>{window.__key(m,n);window.__game.press(m)},[moves[k],k+1])
    if(await p.evaluate(()=>window.__game.win)) win=i
    let n=0
    while(await p.evaluate(()=>window.__game.busy)&&!(win!==null&&n>40)) {if(n++===9) await p.evaluate(()=>window.__key(''));await frame()}
    if(win!==null) break
    if(moves[k+1]!==moves[k]||rest[k]>.1) await p.evaluate(()=>window.__key(''))
    await run(rest[k])
  }
  await run(TRY?0:4.6)
  ff.stdin.end();await once(ff,'close')
  const cues=(await p.evaluate(()=>window.__cues)).map(c=>[c[0]/FPS,...c.slice(1)])
  writeFileSync(`${out}/${id}.json`,JSON.stringify({id,name:raw.name,chapter:raw.chapter,look:raw.look,moves,fps:FPS,win:win===null?null:win/FPS,frames:i,cues}))
  console.log(id,win===null?'NOT CLEARED':'WIN',(i/FPS).toFixed(1)+'s',`(${((Date.now()-t0)/1000).toFixed(0)}s)`,errs.join('|'));await p.close()
}
await b.close();site.close()
