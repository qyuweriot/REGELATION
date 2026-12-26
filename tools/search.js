import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {appendFileSync,mkdirSync,readFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {parseArgs} from 'node:util'
import {initialState,parseLevel,step} from '../src/engine/engine.js'
import {solve,directions} from '../src/engine/fast.js'

const options=Object.fromEntries('w h theme terrains ice zmax seconds seed out seedlevel workers'.split(' ').map(k=>[k,{type:'string'}]))
const {values:o}=parseArgs({options})
const seed=o.seedlevel?JSON.parse(readFileSync(o.seedlevel,'utf8')):null
const w=+(o.w??seed?.terrain[0].trim().split(/\s+/).length??7), h=+(o.h??seed?.terrain.length??7)
const theme=o.theme??'bridge', z=+(o.zmax??2), seconds=+(o.seconds??60), workers=+(o.workers??4)
const [lo,hi=lo]=(o.ice??(seed?String(seed.ice.length):'2-4')).split('-').map(Number)
const kinds={snow:'S',water:'W',slick:'I',void:'V',hot:'H',rock:'R'}
const palette=(o.terrains??'snow,slick,water,void,hot,rock').split(',').map(k=>kinds[k])
if(![w,h,z,lo,hi,workers].every(Number.isInteger)||Math.min(w,h)<1||w*h<3||Math.max(w,h)>12||
   lo<0||hi<lo||hi>w*h*6||z<0||z>5||workers<1||!(seconds>0)||palette.includes(undefined)||
   !'bridge brake recoil overhang tower hot mix'.split(' ').includes(theme)) throw Error('Invalid options')
if(seed&&(seed.terrain.length!==h||parseLevel(seed).w!==w)) throw Error('seed dimensions')
const themes=['bridge','brake','recoil','overhang','tower','hot']
let rng=(+(o.seed??1)+Math.imul(workerData??0,2654435761))>>>0
function rand() {
  rng=(Math.imul(rng,1664525)+1013904223)>>>0
  return rng/4294967296
}
const int=n=>Math.floor(rand()*n)
const pick=a=>a[int(a.length)]
const key=c=>c.join(',')
const floor=t=>t==='V'?-99:+t.slice(1)
const allowed=t=>palette.includes(t[0])||t[0]==='G'
function terrain() {
  const k=pick(palette)
  return k==='V'?k:k+(k==='W'?-1:k==='R'?z:rand()<.8?0:int(z+1))
}
const index=([x,y])=>y*w+x
const point=(i,a)=>[i%w,Math.floor(i/w),a]
function unpack(l) {
  return {grid:l.terrain.slice().reverse().flatMap(r=>r.trim().split(/\s+/)),ice:l.ice,start:l.start}
}
function json({grid,ice,start}) {
  return {terrain:Array.from({length:h},(_,i)=>grid.slice(i*w,i*w+w).join(' ')).reverse(),ice,start}
}
function addIce(a) {
  for(let n=0;n<50;n++) {
    const i=int(w*h), t=a.grid[i]
    if('VHG'.includes(t[0])||index(a.start)===i) continue
    const top=Math.max(floor(t),...a.ice.filter(c=>index(c)===i).map(c=>c[2]+1))
    if(top>z||top>floor(t)&&rand()<.8) continue
    a.ice.push(point(i,top))
    return
  }
}
function fresh() {
  const mode=theme==='mix'?pick(themes):theme
  const grid=Array.from({length:w*h},()=>rand()<.65&&allowed('S')?'S0':terrain())
  const a={grid,start:[0,0,0],ice:[]}
  const y=int(h), p=y*w
  if(w>=5&&allowed('S')&&hi>=2) {
    for(let i=0;i<w;i++) grid[p+i]='S0'
    a.start=[0,y,0]
    grid[p+w-1]='G0'
    a.ice=[[1,y,0],[2,y,0]]
    if(mode==='recoil'&&z>=2) {
      a.start=[1,y,1]
      grid[p]='S2'
      grid[p+w-1]='G1'
      for(let i=2;i<w-1;i++) grid[p+i]='I0'
    } else if(mode==='tower'&&z>=1) {
      a.ice=[[1,y,0],[1,y,1]]
      for(let i=0;i<h;i++) grid[i*w+2]='W-2'
    } else if(mode==='hot') {
      grid[p+3]='H0'
      if(w>5) grid[p+4]='H0'
    } else if(mode==='brake'&&w>=6) {
      grid[p+2]=grid[p+3]='I0'
      grid[p+4]=grid[p+5]='W-1'
      if(w===6) grid[p+5]='G0'
    } else {
      for(let i=0;i<h;i++) grid[i*w+2]=grid[i*w+3]='W-1'
      if(mode==='overhang') grid[p+3]='V'
    }
    for(let i=0;i<grid.length;i++) if(!allowed(grid[i])) grid[i]=terrain()
  } else {
    const i=int(w*h), j=(i+1+int(w*h-1))%(w*h)
    grid[i]=terrain()
    grid[j]='G0'
    a.start=point(i,floor(grid[i]))
  }
  const count=Math.max(a.ice.length,lo+int(hi-lo+1))
  for(let i=a.ice.length;i<count;i++) addIce(a)
  return a
}
function mutate(base) {
  const a=structuredClone(base),i=int(w*h),g=a.grid,t=g[i],r=rand()
  if(r<.51) {
    if(t[0]!=='G') g[i]=terrain()
  } else if(r<.8) {
    if(a.ice.length&&(rand()<.65||a.ice.length>=hi)) a.ice.splice(int(a.ice.length),1)
    if(a.ice.length<lo||a.ice.length<hi&&rand()<.8) addIce(a)
  } else if(r<.9) a.start=point(i,floor(t))
  else {
    const j=g.findIndex(x=>x[0]==='G')
    g[j]=terrain()
    g[i]='G'+(floor(t)<0?0:floor(t))
  }
  return a
}

// Track material identity through joins, cuts and translations.
function tactics(l,path) {
  let s=initialState(l), away=0
  const ids=new Map(s.ice.map((c,i)=>[key(c),i])),uses=s.ice.map(()=>new Set())
  const goal=l.k.indexOf('G')
  const dist=([x,y])=>Math.abs(x-goal%16)+Math.abs(y-(goal>>4))
  for(const c of path) {
    const r=step(l,s,directions.indexOf(c))
    for(const e of r.events) {
      if(e.type==='melt') for(const p of e.cells) ids.delete(key(p))
      if(!e.path&&e.type!=='fall') continue
      const moved=e.cells.map(p=>ids.get(key(p)))
      for(const p of e.cells) ids.delete(key(p))
      const {dx,dy,dz}=e.path?.at(-1)??{dx:0,dy:0,dz:e.dz}
      if(e.path&&dist(e.cells[0])<dist([e.cells[0][0]+dx,e.cells[0][1]+dy])) away++
      e.cells.forEach(([x,y,z],i)=>{
        if(!e.lost) ids.set(key([x+dx,y+dy,z+dz]),moved[i])
        if(e.path) uses[moved[i]].add(e.frozenWith.length?'freeze':e.rider?'carry':dz?'lower':'push'+e.dir)
      })
    }
    s=r.state
  }
  return {away:Math.min(3,away)*3,reuse:uses.filter(u=>u.size>=2).length*4}
}
function evaluate(a,limit=15000,audit=false) {
  if(!audit&&(a.ice.length<lo||a.ice.length>hi)) return null
  let l
  try {l=parseLevel(json(a))} catch {return null}
  const r=solve(l,{maxStates:limit})
  if(r.truncated) return audit?{incomplete:true}:null
  if(!r.steps) return null
  const mandatory=themes.filter(k=>!r.solvableWithout[k])
  const required=theme==='mix'?mandatory.length>0:mandatory.includes(theme)
  const m=r.minPushes
  const parts={theme:required?70:0,mechanisms:mandatory.length*3,
    pushes:Math.min(m,6)*7+Math.min(14,Math.max(0,m-6))-Math.max(0,m-20)*3,
    uniqueness:20/Math.sqrt(r.eventOrders),walk:-.45*(r.steps-r.events.push-r.events.recoil),
    size:-w*h*.15-a.ice.length*2-a.grid.filter(t=>!['S0','V'].includes(t)).length*.25,
    reach:Math.min(10,r.states/20),...tactics(l,r.path),order:r.orderTrap?10:0}
  return {a,r,parts,required,score:Object.values(parts).reduce((x,y)=>x+y,0)}
}
function polish(v,end) {
  // Lower complexity monotonically. Restart after each accepted deletion.
  const same=(p,q)=>p.path===q.path&&p.minPushes===q.minPushes&&p.eventOrders===q.eventOrders&&
    p.shortestCount===q.shortestCount&&JSON.stringify(p.events)===JSON.stringify(q.events)
  // Void is absence. With a restricted palette use the simplest available floor.
  const empty=['V','S0','I0','W-1','H0','R0'].find(allowed)
  const wall=z>0&&allowed('S')?'S'+z:null
  let checked=0
  outer:while(true) {
    const a=v.a
    checked=0
    for(let i=-a.ice.length;i<w*h;i++) {
      const t=a.grid[i]
      if(i>=0&&(t[0]==='G'||t===empty)) continue
      const alternatives=i<0?[null]:[empty]
      if(i>=0&&allowed('S')&&t!=='S0') {
        alternatives.push('S0')
        if(wall&&t!==wall) alternatives.push(wall)
      }
      for(const alt of new Set(alternatives)) {
        if(Date.now()>end) return null
        const b=structuredClone(a)
        if(i<0) b.ice.splice(-i-1,1)
        else b.grid[i]=alt
        checked++
        const q=evaluate(b,200000,true)
        if(q?.incomplete) return null
        if(q&&q.required&&same(v.r,q.r)) {
          if(b.ice.length<lo) return null
          v=q
          continue outer
        }
      }
    }
    return {...json(a),score:v.score,breakdown:v.parts,solution:v.r,checked}
  }
}
function run() {
  const end=Date.now()+seconds*1000
  let cur=null,top=-Infinity,n=0,base=null
  while(Date.now()<end) {
    if(n%180===0) {
      base=seed?unpack(seed):fresh()
      cur=null
    }
    const a=n%180?mutate(cur?.a??base):base
    const v=evaluate(a,n%180?15000:200000)
    n++
    if(!v) {
      if(!cur&&rand()<.25) {
        try {parseLevel(json(a));base=a} catch { /* discard illegal starts */ }
      }
      continue
    }
    if(!cur||v.score>cur.score||rand()<Math.exp((v.score-cur.score)/(6-5*(n%180)/180))) cur=v
    if(v.required&&v.score>top) {
      const result=polish(v,end)
      if(result) {
        top=v.score
        parentPort.postMessage(result)
      }
    }
  }
}
// Normalize translation around the start, then compare all eight orientations.
function shape(a,orientation) {
  const cells=new Set()
  function insert([x,y,z],t) {
    x-=a.start[0]
    y-=a.start[1]
    if(orientation&1) [x,y]=[y,x]
    cells.add([orientation&2?-x:x,orientation&4?-y:y,z,t].join(','))
  }
  insert(a.start,'@')
  a.ice.forEach(c=>insert(c,'#'))
  a.grid.forEach((t,i)=>{if(t!=='V') insert(point(i,0),t)})
  return cells
}
function similar(a,b) {
  if(Math.abs(a.size-b.size)>2) return false
  let diff=0
  for(const c of a) if(!b.has(c)&&++diff>2) return false
  return diff+b.size-a.size<=2
}
if(!isMainThread) run()
else {
  if(o.out) mkdirSync(dirname(o.out),{recursive:true})
  const seen=[]
  for(let i=0;i<workers;i++) new Worker(new URL(import.meta.url),{workerData:i,argv:process.argv.slice(2)}).on('message',line=>{
    const a=unpack(line)
    const shapes=Array.from({length:8},(_,i)=>shape(a,i))
    if(seen.some(b=>shapes.some(c=>similar(b,c)))) return
    seen.push(shapes[0])
    const data=JSON.stringify({id:theme+'-'+seen.length,name:theme,...line})+'\n'
    if(o.out) appendFileSync(o.out,data)
    else process.stdout.write(data)
  })
}
