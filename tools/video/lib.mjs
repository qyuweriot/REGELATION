// Shared by the video tools: where the temporary files go, a server for the game, a Chrome that draws frame by frame.
// VID_WORK = folder for frames and clips. playwright-core is taken from $GAME_TOOLS/playwright (see tools/env.sh).
import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
export const ROOT=fileURLToPath(new URL('../..',import.meta.url)).replace(/\/$/,'')
export const WORK=process.env.VID_WORK
if(!WORK) throw Error('VID_WORK を指定してください')
const {chromium}=createRequire((process.env.GAME_TOOLS||ROOT+'/../game-tools')+'/playwright/')('playwright-core')
export async function serve(root=ROOT) {
  const port=20000+Math.floor(Math.random()*20000)
  const s=spawn('node',[root+'/tools/serve.js',String(port)],{stdio:'ignore'})
  for(let i=0;i<60;i++) {
    if(await fetch(`http://127.0.0.1:${port}/index.html`).then(r=>r.ok,()=>false)) break
    await new Promise(r=>setTimeout(r,150))
  }
  return {url:`http://127.0.0.1:${port}`,close:()=>s.kill()}
}
export const chrome=()=>chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio']})
// the game's audio replaced by a list of cues, to be played back offline by playsfx.mjs
export const MUTE={contentType:'text/javascript',body:`export function audio(){let l=0;const c=window.__cues,at=()=>window.__fr;return {wake(){},update(){},scene(l,i){c.push([at(),'scene',l.look||{},i])},cancel(){},tick(){},pause(){},play(e){c.push([at(),'play',e])},slide(v){if(v!==l){l=v;c.push([at(),'slide',v])}}}}`}
export const TV=['-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709']
export function encoder(file,fps,{vf='',crf=18,preset='veryfast',input='mjpeg'}={}) {
  const color='scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709'
  return spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-c:v',input,'-framerate',String(fps),'-i','-','-vf',(vf?vf+',':'')+color,'-c:v','libx264','-preset',preset,'-crf',String(crf),'-pix_fmt','yuv420p',...TV,'-video_track_timescale','15360',file],{stdio:['pipe','inherit','inherit']})
}
