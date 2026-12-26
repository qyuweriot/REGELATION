// The shots of the 30-second trailer. One beat of the music is .8333 s = 25 frames at 30 fps. Cameras: cams/<level>.json, solutions: sols.txt
import {readFileSync} from 'node:fs'
import {ROOT} from './lib.mjs'
export const B=5/6
const sol=Object.fromEntries(readFileSync(ROOT+'/tools/video/sols.txt','utf8').trim().split('\n').map(l=>l.split(':')))
const C=id=>JSON.parse(readFileSync(`${ROOT}/tools/video/cams/${id}.json`)),k=(id,n,t,o={})=>({t,...C(id)[n],...o})
// the board's own plate, closer: look at p from the game's viewpoint, a little nearer and lower
const near=(id,p,fov,[dx=0,dy=0,dz=0]=[],t=0)=>{const c=JSON.parse(readFileSync(`${ROOT}/plates/${id}/meta.json`)).cam;return {t,pos:[c.pos[0]+dx,c.pos[1]+dy,c.pos[2]+dz],tgt:p,fov}}
const cut=(id,n,p,beats,o={})=>({level:id,pre:sol[id].slice(0,n-1),keys:[[.02,sol[id][n-1]]],cams:['/'+id],dur:beats*B,path:[near(id,p,o.f0??15,o.a??[0,0,0],0),near(id,o.q??p,o.f1??13.6,o.b??[.25,.35,-.25],beats*B)],lens:.05,focus:p,n:20,...o.x})
export const shots={
  s1:{level:'24',cams:['24_a','24_b'],dur:5*B,path:[k('24','a',0),k('24','b',5*B)],keys:[[2.95,'U']],lens:.035,focus:[3.5,1.5,2.31],n:24},
  s2:{level:'14',cams:['14_a','14_f','14_b','14_c'],pre:sol['14'].slice(0,9),dur:4.5*B,path:[k('14','a',0),k('14','a',1.6,{pos:[4.9,-2.45,1.45],tgt:[3.45,1.6,.4]}),k('14','b',3*B),k('14','c',4.5*B)],keys:[[.45,'D'],[1.72,'L']],rate:t=>t<1.72?1:t<3*B?.46:.6,lens:.026,focus:t=>t<1.72?[4.2,1.5,.35]:[Math.max(2,4.2-3*(t-1.72)),1.5+.4*Math.min(1,Math.max(0,t-2)),.4],n:24},
  s3:{level:'14',cams:['14_d','14_e'],pre:sol['14'].slice(0,14),dur:2.5*B,path:[k('14','d',0),k('14','e',2.5*B)],keys:[[.1,'U'],[1.02,'U']],rate:()=>.85,lens:.022,focus:[1.9,2.2,.4],n:24},
  s4:{level:'06',cams:['06_a','06_b'],pre:sol['06'].slice(0,7),dur:4*B,path:[k('06','a',0),k('06','b',4*B)],keys:[[.12,'U'],[1.3,'U'],[1.78,'R']],rate:t=>t<1.8?1:.62,lens:.02,focus:[2.8,2,0],n:20},
  s5:{level:'20',cams:['20_a','20_b'],pre:sol['20'].slice(0,14),dur:4*B,path:[k('20','a',0),k('20','b',4*B)],keys:[[.02,'L'],[.42,'U']],rate:t=>t<.95?1:t<2.3?.6:.9,lens:.03,focus:[1.3,2.1,.4],n:20},
  m1:cut('13',7,[3,2,0],1),m2:cut('16',10,[2.5,2,0],1),m3:cut('26',6,[2.5,2,.5],.5),m4:cut('31',4,[3,2.5,.5],.5),m5:cut('22',14,[3,1.5,0],.5),m6:cut('27',6,[2.5,2,.5],.5),
  s7:{level:'29',cams:['29_a','29_m','29_b'],pre:sol['29'].slice(0,10),dur:4*B,path:[k('29','a',0),k('29','b',4*B)],keys:[[.1,sol['29'][10]],[1.9,sol['29'][11]],[2.15,sol['29'][12]],[2.45,sol['29'][13]]],n:16},
  s8:{level:'29',cams:['29_c','29_d'],pre:sol['29'].slice(0,23),dur:4*B,path:[k('29','c',0),k('29','d',4*B)],keys:[[0,'D']],lens:.03,focus:[6.5,1.5,.35],n:20},
  s9:{level:'34',cams:['34_a','34_b'],pre:sol['34'],dur:4*B+.6,path:[k('34','a',0),k('34','b',4*B+.6)],n:12}
}
