// One empty row and column on each side prevent wraparound on unit moves.
/** @typedef {[number,number,number]} Cell */
/** @typedef {{ball:Cell, ice:Cell[]}} State */
/** @typedef {{dx:number,dy:number,dz:number}} Offset */
/** @typedef {{cells:Cell[],rider:boolean,lost:boolean,frozenWith:[Cell,Cell][]}} Motion */
/** @typedef {(Motion & {type:'push'|'recoil',dir:number,path:Offset[]}) |
 * (Motion & {type:'fall',dz:number}) | {type:'walk',from:Cell,to:Cell,fall:number} |
 * {type:'melt',cells:Cell[]} | {type:'win'}} GameEvent */
/** @typedef {{terrain:string[],ice:Cell[],start:Cell,id?:string,name?:string}} LevelJSON */
export const delta = [1,16,-1,-16]
const neighbors = [...delta,256,-256]
export const pack = ([x,y,z]) => x+16*y+256*z
export const height = p => Math.floor(p/256)
export const cell = p => [p&15,(p>>4)&15,height(p)]
const order = (a,b) => a-b
export const walkable = k => k !== 'W' && k !== 'V'
const supported = (l,p) => l.k[p&255] !== 'V' && l.h[p&255] === height(p)

/** @param {LevelJSON|string} json */
export function parseLevel(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json
  const rows = data.terrain.map(r=>r.trim().split(/\s+/)).reverse()
  const w=rows[0]?.length, h=[], k=[]
  if (!w || w>14 || rows.length>14) throw Error('invalid dimensions')
  rows.forEach((row,y)=>{
    if(row.length!==w) throw Error('ragged terrain')
    row.forEach((s,x)=>{
      if(!/^(V|[SIWGHR]-?\d+)$/.test(s)) throw Error('bad terrain '+s)
      const i=x+16*y
      k[i]=s[0]
      h[i]=s==='V' ? -99 : Number(s.slice(1))
      if(!Number.isSafeInteger(h[i]*256+255)) throw Error('bad height')
    })
  })
  const l={...data,w,rows:rows.length,k,h}
  validate(l)
  return l
}

/** @param {number[]} ice */
export function groups(ice) {
  const owner=new Map(ice.map(p=>[p,null])), list=[]
  for(const root of ice) {
    if(owner.get(root)) continue
    const g=[root]
    owner.set(root,g)
    list.push(g)
    for(const p of g) for(const d of neighbors) {
      if(owner.get(p+d)===null) {
        owner.set(p+d,g)
        g.push(p+d)
      }
    }
  }
  return {owner,list}
}

export function validate(l) {
  if(!l.k.includes('G')) throw Error('missing goal')
  for(const c of [l.start,...l.ice]) {
    if(!Array.isArray(c)||c.length!==3||!c.every(Number.isSafeInteger)||
       c[0]<0||c[0]>=l.w||c[1]<0||c[1]>=l.rows||
       !Number.isSafeInteger(pack(c))||solid(l,pack(c))) throw Error('invalid cell')
  }
  const ice=l.ice.map(pack), b=pack(l.start)
  const {owner,list}=groups(ice)
  if(owner.size!==ice.length||owner.has(b)) throw Error('overlap')
  if(ice.some(p=>hot(l,p))||list.some(g=>!g.some(p=>supported(l,p)))) throw Error('unsettled ice')
  if(!foot(l,owner,b)) throw Error('unsupported ball')
  return true
}

/** @returns {State} */
export function initialState(l) {
  return {ball:[...l.start],ice:l.ice.map(pack).sort(order).map(cell)}
}
const hot=(l,p)=>l.k[p&255]==='H' && supported(l,p)
const solid=(l,p)=>!l.k[p&255] || (l.k[p&255]!=='V' && height(p)<l.h[p&255])
const foot=(l,set,p)=>set.has(p-256)||(supported(l,p)&&walkable(l.k[p&255]))
export const won=(l,p)=>l.k[p&255]==='G'&&supported(l,p)

function land(l,ice,p) {
  const i=p&255
  let z=l.k[i]==='V' ? -Infinity : l.h[i]
  for(const a of ice) if((a&255)===i && a<p) z=Math.max(z,height(a)+1)
  if(z===-Infinity) return 'void'
  if(z===l.h[i] && l.k[i]==='W') return 'water'
  return i+z*256
}
function walk(events,b,t) {
  events?.push({type:'walk',from:cell(b),to:cell(t),fall:height(b)-height(t)})
}

// Translation is relative to the original component. Test contact before friction.
function translate(l,g,other,b,dir,rider,events) {
  const falling=dir===null, path=[], start=events&&g.map(cell)
  let off=0, distance=0, dz=0, down=falling, lost=false, brake=false
  const frozenWith=[]
  const blocked=p=>solid(l,p)||other.has(p)||(!rider&&p===b)
  while(true) {
    const next=off+(down?-256:delta[dir])
    if((rider&&blocked(b+next))||g.some(p=>blocked(p+next))) {
      if(down) return 'stuck'
      if(!distance) return null
      brake=true
      break
    }
    off=next
    if(down) dz--
    else distance++
    if(events&&!falling) path.push({dx:[1,0,-1,0][dir]*distance,dy:[0,1,0,-1][dir]*distance,dz})
    let support=false, rough=false, gone=true
    for(const a of g) {
      const p=a+off, k=l.k[p&255]
      if(height(p)>=-8) gone=false
      for(const d of neighbors) if(other.has(p+d)) frozenWith.push([cell(p),cell(p+d)])
      if(supported(l,p)) {
        support=true
        if(k!=='I'&&k!=='W') rough=true
      }
    }
    if(frozenWith.length) break
    if(down&&gone) {
      if(rider) return 'void'
      lost=true
      break
    }
    if(!support) down=true
    else if(down||rough) break
  }
  const moved=lost?[]:g.map(p=>p+off)
  events?.push(falling ? {type:'fall',cells:start,dz,frozenWith,lost,rider} :
    {type:rider?'recoil':'push',cells:start,dir,path,rider,frozenWith,lost})
  return {b:rider?b+off:b,moved,freeze:!!frozenWith.length,brake:brake||distance>1,drop:rider&&dz<0}
}

export const flags={push:1,recoil:2,freeze:4,drop:8,carry:16,hot:32,bridge:64,brake:128,overhang:256,tower:512}
export function features(l,owner,b) {
  const g=owner.get(b-256)
  if(!g) return 0
  const i=b&255
  return ((!walkable(l.k[i])||l.h[i]<height(b)-1)?flags.bridge:0) |
    (!supported(l,b-256)?flags.overhang:0) | (owner.has(b-512)?flags.tower:0)
}

// Rebuild after each fall because it may join another unsupported component.
function settle(l,ice,b,mask,events) {
  let falling=false
  while(true) {
    ice.sort(order)
    const melt=falling?[]:ice.filter(p=>hot(l,p))
    if(melt.length) {
      mask|=flags.hot
      events?.push({type:'melt',cells:melt.map(cell)})
      ice=ice.filter(p=>!hot(l,p))
      if(melt.includes(b-256)) {
        const t=land(l,ice,b)
        if(typeof t==='string') return t
        walk(events,b,t)
        b=t
        mask|=flags.drop
      }
    }
    const {list,owner}=groups(ice)
    const g=list.find(a=>!a.some(p=>supported(l,p)))
    if(!g) {
      if(falling&&ice.some(p=>hot(l,p))) {
        falling=false
        continue
      }
      return {ice,b,mask:mask|features(l,owner,b)}
    }
    falling=true
    const other=new Set(ice.filter(p=>owner.get(p)!==g))
    const r=translate(l,g,other,b,null,owner.get(b-256)===g,events)
    if(typeof r==='string') return r
    ice=[...other,...r.moved]
    b=r.b
    if(r.freeze) mask|=flags.freeze
    if(r.drop) mask|=flags.drop|flags.carry
  }
}

/** Shared rigid body kernel. A null event sink skips recording animation paths. */
export function shove(l,ice,owner,b,d,events) {
  const t=b+delta[d], base=owner.get(b-256), target=owner.get(t)
  if(target&&target===base) return 'self'
  const attempt=(g,rider)=>{
    const other=new Set(ice.filter(p=>owner.get(p)!==g))
    const r=translate(l,g,other,b,rider?(d+2)%4:d,rider,events)
    if(!r||typeof r==='string') return r
    let mask=rider?flags.recoil|flags.carry:flags.push
    if(r.freeze) mask|=flags.freeze
    if(r.drop) mask|=flags.drop
    if(r.brake) mask|=flags.brake
    for(const p of r.moved) other.add(p)
    if(!rider&&!other.has(t)&&foot(l,other,t)) {
      walk(events,b,t)
      r.b=t
    }
    return settle(l,[...other],r.b,mask,events)
  }
  if(target) {
    const r=attempt(target,false)
    if(r!==null) return r
  }
  if(base) return attempt(base,true)??'stuck'
  return target?'stuck':'wall'
}

function move(l,s,d) {
  if(delta[d]===undefined) throw RangeError('bad direction')
  const b=pack(s.ball), ice=s.ice.map(pack), t=b+delta[d], events=[]
  if(!l.k[t&255]) return 'edge'
  const {owner}=groups(ice)
  let dest=b, result=ice
  if(solid(l,t)||owner.has(t)) {
    const r=shove(l,ice,owner,b,d,events)
    if(typeof r==='string') return r
    dest=r.b
    result=r.ice
  } else {
    dest=land(l,ice,t)
    if(typeof dest==='string') return dest
    walk(events,b,dest)
  }
  const win=won(l,dest)
  if(win) events.push({type:'win'})
  return {state:{ball:cell(dest),ice:result.sort(order).map(cell)},win,events}
}
/** @param {ReturnType<typeof parseLevel>} level
 * @param {State} state
 * @param {number} dir
 * @returns {{state:State,win:boolean,events:GameEvent[]}|null} */
export function step(level,state,dir) {
  const r=move(level,state,dir)
  return typeof r==='string'?null:r
}
export function explainInvalid(level,state,dir) {
  const r=move(level,state,dir)
  return typeof r==='string'?r:null
}
