import {delta,groups,pack,cell,height,shove,flags,features,won,walkable,step,initialState} from './engine.js'
export const directions='RULD'
const cap=1000000
const layout=ice=>({ice,owner:groups(ice).owner,positions:new Map()})
function transition(l,a,b,d) {
  const t=b+delta[d], i=t&255, k=l.k[i], z=height(t)
  if(!k) return null
  if((k!=='V'&&l.h[i]>z)||a.owner.has(t)) {
    const r=shove(l,a.ice,a.owner,b,d,null)
    return typeof r==='string'?null:r
  }
  let p=t
  if(!a.owner.has(t-256)) {
    if(k==='V'||l.h[i]<z) {
      let top=k==='V'?-Infinity:l.h[i]
      for(const q of a.ice) if((q&255)===i&&q<t) top=Math.max(top,height(q)+1)
      if(!Number.isFinite(top)||(!walkable(k)&&top===l.h[i])) return null
      p=i+256*top
    } else if(k==='W') return null
  }
  return {b:p,ice:a.ice,mask:(p<t?flags.drop:0)|features(l,a.owner,p)}
}

/** Numeric transition adapter for differential testing. */
export function stepFast(l,s,d) {
  const r=transition(l,layout(s.ice.map(pack).sort((a,b)=>a-b)),pack(s.ball),d)
  return r?{state:{ball:cell(r.b),ice:r.ice.map(cell)},win:won(l,r.b)}:null
}
function countEvents(l,path) {
  const counts={push:0,recoil:0,freeze:0,fall:0,melt:0}
  let s=initialState(l)
  for(const c of path) {
    const r=step(l,s,directions.indexOf(c))
    for(const e of r.events) {
      if(e.type in counts) counts[e.type]++
      if(e.frozenWith?.length) counts.freeze++
      if(e.fall||e.path?.at(-1)?.dz) counts.fall++
    }
    s=r.state
  }
  return counts
}

// A layer consists of the full walking closure at a fixed push cost.
function minCost(nodes) {
  let layer=[0],cost=0
  const seen=new Uint8Array(nodes.length)
  while(layer.length) {
    const next=[]
    for(const i of layer) {
      if(seen[i]) continue
      seen[i]=1
      const v=nodes[i]
      if(v.win) return cost
      for(let j=0;j<v.edges.length;j+=2) {
        const id=v.edges[j]
        if(!seen[id]) (v.edges[j+1]&3?next:layer).push(id)
      }
    }
    layer=next
    cost++
  }
  return null
}

// Intern action histories on the shortest-path DAG. Ignore ordinary walking.
function histories(l,nodes,best,wins) {
  const queue=wins.filter(i=>nodes[i].depth===best)
  const shortest=new Uint8Array(nodes.length)
  for(const i of queue) shortest[i]=1
  for(const i of queue) for(const j of nodes[i].back) {
    if(!shortest[j]&&nodes[j].depth+1===nodes[i].depth) {
      shortest[j]=1
      queue.push(j)
    }
  }
  const pool=new Map(), solutions=new Set()
  nodes[0].seq=new Set([0])
  for(const v of nodes) {
    if(v.depth>best) break
    if(!v.seq) continue
    if(v.win) {
      for(const x of v.seq) solutions.add(x)
      if(solutions.size>=64) return 64
    }
    for(let j=0;j<v.edges.length;j+=2) {
      const w=nodes[v.edges[j]], m=v.edges[j+1]
      if(w.depth!==v.depth+1||!shortest[v.edges[j]]) continue
      const set=w.seq??=new Set()
      // Replay only pushes on shortest paths for exact melt/fall/contact order.
      const d=v.dirs[j/2]
      let token=m&flags.drop?'drop':''
      if(m&3) {
        const s={ball:cell(v.b),ice:v.a.ice.map(cell)}
        const {events}=step(l,s,d)
        token=JSON.stringify(events.filter(e=>e.type!=='walk'||e.fall))
      }
      for(const x of v.seq) {
        if(set.size>=64) break
        if(!token) set.add(x)
        else {
          const key=x+':'+token
          if(!pool.has(key)) pool.set(key,pool.size+1)
          set.add(pool.get(key))
        }
      }
    }
    v.seq=null
  }
  return solutions.size
}

/**
 * @param {ReturnType<import('./engine.js').parseLevel>} l
 * @param {{maxStates?:number,forbid?:Record<string,boolean|string>}} options
 * Counts saturate at 1e6 paths and 64 distinct action histories.
 */
export function solve(l,{maxStates=200000,forbid={},graph=false}={}) {
  if(l.w>12||l.rows>12||!(maxStates>=1)) throw RangeError('search limits')
  let banned=0
  for(const [k,v] of Object.entries(forbid)) if(v) banned|=flags[k]
  const nodes=[], layouts=new Map(), wins=[]
  function intern(ice) {
    const key=ice.join(',')
    let a=layouts.get(key)
    if(!a) layouts.set(key,a=layout(ice))
    return a
  }
  let truncated=false,best=null,paths=0
  function add(a,b,parent,d,depth,n) {
    const id=nodes.length,win=won(l,b)
    a.positions.set(b,id)
    nodes.push({a,b,parent,d,depth,n,win,edges:[],dirs:[],back:[],live:win})
    if(win) wins.push(id)
    return id
  }
  add(intern(initialState(l).ice.map(pack)),pack(l.start),-1,-1,0,1)
  for(let i=0;i<nodes.length;i++) {
    const v=nodes[i]
    if(v.win) {
      best??=v.depth
      if(best===v.depth) paths=Math.min(cap,paths+v.n)
      continue
    }
    for(let d=0;d<4;d++) {
      const r=transition(l,v.a,v.b,d)
      if(!r||(r.mask&banned)) continue
      const a=r.ice===v.a.ice?v.a:intern(r.ice)
      let j=a.positions.get(r.b)
      if(j===undefined) {
        if(nodes.length>=maxStates) {truncated=true;continue}
        j=add(a,r.b,i,d,v.depth+1,v.n)
      } else if(nodes[j].depth===v.depth+1) nodes[j].n=Math.min(cap,nodes[j].n+v.n)
      v.edges.push(j,r.mask)
      v.dirs.push(d)
      nodes[j].back.push(i)
    }
  }
  const live=wins.slice()
  for(const i of live) for(const j of nodes[i].back) if(!nodes[j].live) {
    nodes[j].live=true
    live.push(j)
  }
  let path=best===null?null:'',used=0
  for(let i=wins[0];i>0;) {
    const v=nodes[i], p=nodes[v.parent]
    used|=p.edges[p.dirs.indexOf(v.d)*2+1]
    path=directions[v.d]+path
    i=v.parent
  }
  function without(bit) {
    if(best!==null&&!(used&bit)) return true
    if(best!==null) {
      const seen=new Uint8Array(nodes.length), q=[0]
      seen[0]=1
      for(const i of q) {
        const v=nodes[i]
        if(v.win) return true
        for(let k=0;k<v.edges.length;k+=2) {
          const j=v.edges[k]
          if(!seen[j]&&nodes[j].live&&!(v.edges[k+1]&bit)) {
            seen[j]=1
            q.push(j)
          }
        }
      }
    }
    return truncated?null:false
  }
  // From the same ice layout, can one first join win while another
  // pair of components can only lead to dead states?
  let orderTrap=false
  if(used&flags.freeze) {
    const todo=[0], seen=new Set(todo), choices=new Map()
    for(const i of todo) {
      const v=nodes[i]
      if(!v.live) continue
      for(let j=0;j<v.edges.length;j+=2) {
        const id=v.edges[j], mask=v.edges[j+1]
        if(mask&flags.freeze) {
          if(v.a.ice.length<3||mask&flags.hot) continue
          const g=v.a.owner.get(v.b+(mask&1?delta[v.dirs[j/2]]:-256))
          const after=nodes[id].a.owner
          const pair=new Set([g[0]])
          for(const p of v.a.ice) {
            const old=v.a.owner.get(p)
            if(old!==g&&after.get(p).length>old.length) pair.add(old[0])
          }
          if(!choices.has(v.a)) choices.set(v.a,new Map())
          const pairs=choices.get(v.a), key=[...pair].sort().join(',')
          pairs.set(key,nodes[id].live||pairs.get(key)===true)
        } else if(!seen.has(id)) {
          seen.add(id)
          todo.push(id)
        }
      }
    }
    for(const pairs of choices.values()) if(new Set(pairs.values()).size>1) orderTrap=true
  }
  const solvableWithout={}
  for(const [key,bit] of Object.entries(flags)) solvableWithout[key]=without(bit)
  return {orderTrap,steps:best,path,minPushes:best===null?null:minCost(nodes),states:nodes.length,
    shortestCount:paths,eventOrders:best===null?0:histories(l,nodes,best,wins),
    solvableRatio:live.length/nodes.length,deadRatio:(nodes.length-live.length)/nodes.length,
    events:countEvents(l,path??''),solvableWithout,truncated,...(graph?{nodes}:{})}
}
