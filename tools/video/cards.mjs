// cards.mjs : transparent title and chapter cards for the full run -> $VID_WORK/play/card_<n>.png ; and the slow camera behind them is cards_shots below, for shot.mjs
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {ROOT,WORK,chrome} from './lib.mjs'
const ch=[];for(let i=1;i<=99;i++) {let l;try {l=JSON.parse(readFileSync(`${ROOT}/levels/${String(i).padStart(2,'0')}.json`))} catch {break};if(ch.at(-1)?.name!==l.chapter) ch.push({name:l.chapter,a:i});ch.at(-1).b=i}
mkdirSync(WORK+'/play',{recursive:true});writeFileSync(WORK+'/play/chapters.json',JSON.stringify(ch))
const css='*{margin:0}body{width:1920px;height:1080px;position:relative;font-family:"Hiragino Mincho ProN";font-weight:300;color:#f3f5f5;text-shadow:0 0 30px #08131d,0 2px 10px #08131dcc;background:linear-gradient(90deg,#08131dd8,#08131d90 38%,#08131d00 72%)}div{position:absolute;left:150px}'
const card=(a,b,c)=>`<style>${css}</style><div style="top:404px;font-size:30px;letter-spacing:.3em;color:#ccd8e0">${a}</div><div style="top:452px;font-size:118px;letter-spacing:.2em;line-height:1.2">${b}</div><div style="top:620px;font-size:29px;letter-spacing:.14em;color:#ccd8e0">${c}</div>`
const b=await chrome(),p=await b.newPage({viewport:{width:1920,height:1080}})
const all=[card('雪と氷の3Dパズル','復氷',`全${ch.at(-1).b}面　プレイ映像`),...ch.map((c)=>card(...c.name.split(/\s+/),`${String(c.a).padStart(2,'0')} – ${String(c.b).padStart(2,'0')}`))]
for(const [i,h] of all.entries()) {await p.setContent(h);await p.screenshot({path:`${WORK}/play/card_${i}.png`,omitBackground:true})}
await b.close();console.log(JSON.stringify(ch))
