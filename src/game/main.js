import {parseLevel} from '../engine/engine.js'
import {Session,letters,route} from './session.js'
import {input} from './input.js'
import {read,write} from './storage.js'
import {ui} from '../ui/ui.js'
import {audio} from '../audio/audio.js'

const params=new URLSearchParams(location.search)
const flag=k=>params.get(k)==='1'
const manual=flag('manual'),dev=flag('dev')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const json=async path=>{
  const response=await fetch(path)
  if(!response.ok) throw Error(path)
  return response.json()
}
const files=await json('./levels/index.json')
const boards={}
const levels=await Promise.all(files.map(async name=>{
  const j=await json('./levels/'+encodeURIComponent(name)+'.json'),l=parseLevel(j)
  l.id??=name
  boards[l.id]=JSON.stringify([j.terrain,j.ice,j.start])
  return l
}))
const titleLevel=await json('./levels/title.json').then(parseLevel).catch(()=>null)
const find=id=>levels.findIndex((l,i)=>l.id===id||files[i]===id)
const data=read(levels.map(l=>l.id),boards),settings=data.settings
const muted=settings.mute
if(flag('mute')) settings.mute=true
const persist=()=>write({...data,settings:{...settings,mute:flag('mute')?muted:settings.mute}})
const sound=audio(settings)
const canvas=document.querySelector('canvas')
const {createRenderer}=await (flag('stub')?import('../render/stub.js'):import('../render/renderer.js'))
let renderer=await createRenderer(canvas,{scale:settings.scale})
let game,index=0,lastFrame,clock=0,grid=0,age=0,stamp=null,undoTime=null,repeat=0
let nextAt=0,playback=null,loading=false,titlePlate=false,practice=false,far=false,turning=false
const menu=ui(levels,data,action)
const controls=input(canvas,menu,action,sound.wake)
const less=()=>settings.reduced||reduced.matches
const apply=()=>document.body.classList.toggle('reduced',less())
apply()
reduced.addEventListener('change',apply)
window.addEventListener('resize',()=>renderer.resize())
document.addEventListener('visibilitychange',()=>{
  controls.release();stamp=null;sound.pause(document.hidden)
})
function cancelPlay() {
  playback?.resolve()
  playback=null
}
function save(s) {
  if(practice) return
  const id=s.level.id
  if(s.win) {
    if(!data.done.includes(id)) data.done.push(id)
    delete data.paths[id]
    data.last=levels[index+1]?.id??id
  } else {
    data.paths[id]=s.path
    data.last=id
  }
  persist()
}
async function plate() {
  const l=game.level
  if(titlePlate) {
    try {await renderer.loadPlate('title',l);return} catch(e) {console.warn(e)}
  }
  const id=l.plate??l.id
  await renderer.loadPlate(far?id+'/top':id,l)
  if(manual) return
  // the other viewpoint first, then the next board, once this one is on screen
  const n=levels[index+1]
  setTimeout(()=>{
    if(game.level!==l) return
    Promise.resolve(renderer.preload(far?id:id+'/top',l)).catch(()=>{}).then(()=>{if(game.level===l&&n) return renderer.preload(n.plate??n.id,n)}).catch(()=>{})
  },400)
}
// The board seen from the other side and higher up: V, or the button.
async function turn() {
  if(turning||loading||titlePlate) return
  turning=true
  const l=game.level,id=l.plate??l.id
  try {
    await renderer.loadPlate(far?id:id+'/top',l,!less())
    if(game.level===l) far=!far
  } catch(e) {console.warn(e)}
  finally {turning=false}
}
async function load(i,title=false,debug=false) {
  if(!levels[i]) throw Error('Unknown level '+i)
  loading=true
  controls.release();cancelPlay();sound.cancel()
  menu.show('loading')
  index=i;titlePlate=title;practice=debug;far=false
  const l=title&&titleLevel||levels[i]
  game=new Session(l,title||debug?'':data.paths[l.id]??'',save,sound.play)
  try {
    await plate()
    renderer.resize()
    sound.scene(l,i)
    if(!title&&!debug) save(game)
    menu.show(title?'title':'play',l)
    age=0;grid=0;stamp=null
    if(manual) clock=0
    draw(0)
  } catch(e) {menu.show('error');console.error(e)}
  finally {loading=false}
}
function undo() {
  cancelPlay();sound.cancel()
  if(menu.mode==='next') menu.show('play')
  game.undo()
}
function action(a,v) {
  if(a==='release') {undoTime=null;return}
  if(loading||!game) return
  if(typeof a==='number') return load(a)
  switch(a) {
    case 'move':
      if(menu.mode==='play') {cancelPlay();game.press(v)}
      break
    case 'pick': {
      if(menu.mode!=='play') return
      if(game.win) return game.skip()
      const p=renderer.pick(...v)
      if(p) {
        cancelPlay()
        const path=route(game.level,game.state,p)
        if(path.length) {game.press(path.shift());game.auto=path}
      }
      break
    }
    case 'hold':undoTime=0;repeat=.31;undo();break
    case 'undo':undo();break
    case 'reset':cancelPlay();sound.cancel();game.restart();menu.show('play',game.level);break
    case 'skip':if(game.win) game.skip();break
    case 'view':if(['play','next'].includes(menu.mode)) turn();break
    case 'hint':menu.hint();break
    case 'escape': {
      const target=menu.mode==='play'?'menu':menu.cancel()
      if(target) action(target)
      break
    }
    case 'm':settings.mute=!settings.mute;sound.update();persist();break
    case 'f':
      if(document.fullscreenElement) document.exitFullscreen()?.catch(()=>{})
      else document.documentElement.requestFullscreen?.().catch(()=>{})
      break
    case 'n':case 'p':
      if(dev) load((index+(a==='n'?1:-1)+levels.length)%levels.length,false,true)
      break
    case 'change':
      apply();sound.update();persist()
      if(v==='scale') rebuild()
      break
    case 'title':return load(0,true)
    case 'start':return load(Math.max(0,find(data.last)))
    case 'nextLevel':
      if(clock-nextAt<.5&&menu.mode==='next') return
      if(index+1<levels.length) return load(index+1,false,practice)
      menu.show('ending');break
    case 'cancel':menu.show('settings');break
    case 'delete':
      data.last=null;data.paths=Object.create(null);data.done=[];data.open=0;persist()
      return load(0,true)
    default:controls.release();menu.show(a)
  }
}
async function rebuild() {
  loading=true
  try {
    renderer=await createRenderer(canvas,{scale:settings.scale})
    await plate()
    renderer.resize();draw(0)
  } catch(e) {console.error(e);menu.show('error')}
  finally {loading=false}
}
function draw(dt) {
  lastFrame={...game.view(less()),t:clock,dt,fade:less()||manual||practice?1:Math.min(1,age/.36),grid}
  renderer.draw(lastFrame)
  return lastFrame
}
function advance(seconds) {
  if(loading||document.hidden||menu.mode==='error') return lastFrame
  const dt=Math.min(.05,Math.max(0,Number(seconds)||0))
  controls.poll()
  if(loading) return lastFrame
  clock+=dt;age+=dt
  sound.tick()
  const target=+(controls.grid&&menu.mode==='play')
  grid=less()?target:grid+(target-grid)*(1-Math.exp(-dt*14))
  if(menu.mode==='play') {
    menu.tick(dt)
    if(undoTime!==null) {
      undoTime+=dt
      if(undoTime>=repeat) {
        undo();repeat+=Math.max(.062,.17-undoTime*.067)
      }
    }
    const speed=playback?.speed??(less()?2:1)
    game.tick(dt*speed,undoTime===null&&!playback?controls.held:null,playback?.keys)
    if(playback&&!playback.keys.length&&!game.anim) cancelPlay()
    if(game.win&&!game.anim) {cancelPlay();controls.release();nextAt=clock;menu.show('next')}
  }
  sound.slide(menu.mode==='play'?game.slideSpeed:0)
  return draw(dt)
}
function loop(now) {
  if(!document.hidden&&!loading) advance(stamp===null?0:(now-stamp)/1000)
  stamp=now
  requestAnimationFrame(loop)
}
function press(k) {
  if(menu.mode==='title') menu.show('play',game.level)
  if(k==='Z') {sound.cancel();game.undo();if(menu.mode==='next') menu.show('play')}
  else if(letters.includes(k)) game.press(letters.indexOf(k))
}
function play(seq,{speed=1}={}) {
  cancelPlay()
  const keys=[...seq].filter(k=>'RULDZ'.includes(k))
  if(menu.mode==='title') menu.show('play',game.level)
  game.pending=[];game.auto=[]
  if(speed===Infinity) {
    game.skip()
    for(const k of keys) {press(k);game.skip()}
    draw(0)
    return Promise.resolve()
  }
  if(!keys.length||menu.mode!=='play') return Promise.resolve()
  return new Promise(resolve=>{playback={keys,speed:Math.max(.01,Number(speed)||1),resolve}})
}
const initial=find(params.get('level'))
await load(Math.max(0,initial),initial<0&&!params.has('play'),initial>=0||params.has('play'))
window.__game={r:renderer,
  load:id=>load(find(id),false,true),press,play,
  turn,get busy(){return !!game.anim},get win(){return game.win},
  state:()=>structuredClone(game.state),frame:()=>lastFrame,
  skipAnim(){game.skip();sound.slide(0);return draw(0)},
  step(dt){if(manual) return advance(dt)}
}
if(params.has('play')) play(params.get('play'),{speed:flag('fast')?Infinity:1})
if(!manual) requestAnimationFrame(loop)
