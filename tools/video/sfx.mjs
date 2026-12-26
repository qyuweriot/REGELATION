// sfx.mjs out.wav cues.json [out.wav cues.json …]   plays a list of cues through the game's own src/audio/audio.js, offline
//  cues.json: {seconds, cues:[[t,'scene',look,index],[t,'play',event],[t,'slide',speed]], volume?:{master,ambient,effects,music}, tail?:fade-out seconds}
import {readFileSync,writeFileSync} from 'node:fs'
import {serve,chrome} from './lib.mjs'
const jobs=[];for(let i=2;i<process.argv.length;i+=2) jobs.push([process.argv[i],JSON.parse(readFileSync(process.argv[i+1]))])
const site=await serve(),b=await chrome(),SR=48000
async function one([file,j]) {
  const p=await b.newPage();p.on('pageerror',e=>console.log(file,e.message));await p.goto(site.url+'/CREDITS.md')
  const [n,peak,got]=await p.evaluate(async([j,SR])=>{
    const off=new OfflineAudioContext(2,Math.ceil(SR*j.seconds),SR),dec=off.decodeAudioData.bind(off),go=off.resume.bind(off),wait=ms=>new Promise(r=>setTimeout(r,ms));let got=0
    off.decodeAudioData=x=>dec(x).then(v=>{got++;return v})
    window.AudioContext=function(){return new Proxy(off,{get(t,k){if(k==='resume') return ()=>Promise.resolve();const v=t[k];return typeof v==='function'?v.bind(t):v}})}
    const {audio}=await import('/src/audio/audio.js'),au=audio({master:.75,ambient:.5,effects:.8,music:.35,mute:false,...j.volume})
    const first=j.cues.find(c=>c[1]==='scene')||[0,'scene',{},0];au.scene({look:first[2]},first[3]);au.wake()
    const files=9+(j.volume?.music===0?0:1);for(let n=0;n<150&&got<files;n++) await wait(100);await wait(200)
    const at=new Map(),add=(t,c)=>{t=Math.round(t*SR/128)*128/SR;if(t>=j.seconds) return;at.has(t)?at.get(t).push(c):at.set(t,[c])}
    for(const c of j.cues) if(c!==first) add(c[0],c)
    for(let t=1;t<j.seconds;t++) add(t,[t,'tick'])                       // the ice groans far away, now and then
    let music=first[2].music??0
    for(const [t,cs] of at) off.suspend(t).then(async()=>{
      let slow=false
      for(const c of cs) {if(c[1]==='play') au.play(c[2]);else if(c[1]==='slide') au.slide(c[2]);else if(c[1]==='tick') au.tick();else {au.scene({look:c[2]},c[3]);if((c[2].music??0)!==music) {music=c[2].music??0;slow=true}}}
      if(slow) await wait(1500);go()                                       // time stands still while the next piece is loaded
    })
    const x=await off.startRendering(),L=x.getChannelData(0),R=x.getChannelData(1),o=new Int16Array(L.length*2),f=(j.tail??0)*SR;let peak=0
    for(let i=0;i<L.length;i++) {const g=f?Math.min(1,(L.length-i)/f):1;peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));o[2*i]=L[i]*g*32767;o[2*i+1]=R[i]*g*32767}
    window.__u=new Uint8Array(o.buffer);return [window.__u.length,peak,got]
  },[j,SR])
  const parts=[];for(let i=0;i<n;i+=6e6) parts.push(Buffer.from(await p.evaluate(i=>{const u=window.__u.subarray(i,i+6e6);let t='';for(let k=0;k<u.length;k+=32768) t+=String.fromCharCode(...u.subarray(k,k+32768));return btoa(t)},i),'base64'))
  const h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(36+n,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(2,22);h.writeUInt32LE(SR,24);h.writeUInt32LE(SR*4,28);h.writeUInt16LE(4,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(n,40)
  writeFileSync(file,Buffer.concat([h,...parts]));console.log(file.split('/').pop(),'peak',peak.toFixed(3),'files',got);await p.close()
}
for(let i=0;i<jobs.length;i+=4) await Promise.all(jobs.slice(i,i+4).map(one))
await b.close();site.close()
