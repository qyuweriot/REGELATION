// The slow camera behind the cards of the full run: the first board of each chapter from the game's own viewpoint, drifting. FPS=60
import {readFileSync} from 'node:fs'
import {ROOT,WORK} from './lib.mjs'
const ch=JSON.parse(readFileSync(WORK+'/play/chapters.json')),shots={}
const drift=(id,o={})=>{const c=JSON.parse(readFileSync(`${ROOT}/plates/${id}/meta.json`)).cam,f=c.fovy*180/Math.PI,q=(m,t)=>({t,pos:c.pos.map((x,i)=>x+c.right[i]*m*.28+c.fwd[i]*(m*.5+.6)),tgt:c.pos.map((x,i)=>x+c.fwd[i]*12-c.right[i]*(o.shift??.55)),fov:f*.8});return {level:id,cams:['/'+id],dur:4,path:[q(-1,0),q(1,4)],n:4}}
ch.forEach((c,i)=>shots['card_'+(i+1)]=drift(String(c.a).padStart(2,'0')))
shots.card_0=drift('title',{shift:0})
export {shots}
