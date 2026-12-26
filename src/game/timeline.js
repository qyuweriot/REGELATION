import {pack,groups,delta} from '../engine/engine.js'

const faces=[1,-1,16,-16,256,-256]
const axes=[[1,0],[0,1],[-1,0],[0,-1]]
const r=.31, gap=.5-r
const clamp=x=>Math.max(0,Math.min(1,x))
const mix=(a,b,u)=>a.map((v,i)=>v+(b[i]-v)*u)
const add=(p,[x,y,z=0],s=1)=>[p[0]+x*s,p[1]+y*s,p[2]+z*s]
const center=p=>add(p,[.5,.5,r])
const kind=(l,[x,y,z])=>l.h[x+16*y]===z?l.k[x+16*y]:null
const key=p=>p.join()
function roll([x,y,z,w],[dx,dy],distance) {
  const h=distance/(2*r), a=-dy*Math.sin(h), b=dx*Math.sin(h), c=Math.cos(h)
  return [c*x+a*w+b*z,c*y+b*w-a*z,c*z+a*y-b*x,c*w-a*x-b*y]
}
function connect(cubes) {
  const {list}=groups(cubes.map(c=>pack(c.p)))
  const ids=new Map()
  list.forEach((g,i)=>g.forEach(p=>ids.set(p,i)))
  for(const c of cubes) {
    const p=pack(c.p)
    c.g=ids.get(p)
    c.nb=faces.reduce((n,d,i)=>ids.has(p+d)?n|(1<<i):n,0)
  }
}
export function pose(state) {
  const cubes=state.ice.map((p,id)=>({p,id,fr:Array(6).fill(0),m:0}))
  connect(cubes)
  return {cubes,ball:{p:center(state.ball),q:[0,0,0,1],r},trail:[],lamp:1,fire:0,dust:[],shake:[0,0]}
}
function copy(p) {
  return {...p,ball:{...p.ball},cubes:p.cubes.map(c=>({...c,fr:c.fr.slice()}))}
}

// Compile engine events into absolute intervals. Each track writes only its own
// coordinates, so the follower and the moving slab can finish independently.
export function timeline(l,start,events,dir,reason) {
  const tracks=[], sounds=[], bursts=[]
  let time=0, slideEnd=0, winAt=null, sunk=0
  const model=copy(start)
  const track=(at,d,fn)=>{
    tracks.push({at,d,fn})
    fn(model,1,d)
  }
  const sound=(at,name,options={})=>sounds.push({at,name,...options})
  const turn=(at,d,axis,distance,curve=u=>u)=>{
    const {p,q}=model.ball
    track(at,d,(f,u)=>{
      const s=distance*curve(u)
      f.ball.p=add(p,axis,s)
      f.ball.q=roll(q,axis,s)
    })
  }
  // A groove is a list of half-cell strokes [x,y,z,dir,1] starting at (x,y); dir+4 is a whole-cell scrape left by a block.
  function stroke(at,x,y,z,d) {
    const a=model.trail
    for(let i=0;i<a.length;i+=5)
      if(a[i]===x&&a[i+1]===y&&a[i+2]===z&&a[i+3]===d) return
    const trail=[...a,x,y,z,d,1]
    track(at,0,f=>{f.trail=trail})
    model.trail=trail
  }
  function mark(at,p,entering) {
    if(kind(l,p)!=='S') return
    const k=entering?.5:0, v=axes[dir]
    stroke(at,p[0]+.5-v[0]*k,p[1]+.5-v[1]*k,p[2],dir)
  }
  const axis=axes[dir]
  if(reason) {
    sound(0,'invalid',{reason})
    turn(0,.12,axis,.07,u=>u===1?0:Math.sin(Math.PI*u))
    if(reason==='water') track(0,.12,(f,u)=>{f.ball.p=add(f.ball.p,[0,0,-.035],Math.sin(Math.PI*u))})
    // the bank is soft: it swallows the shove in a puff of powder instead of pushing back
    if(reason==='edge') bursts.push({at:.05,p:add(add(start.ball.p,[-.5,-.5,-r]),axis,.55),snow:true,dir:axis})
    time=.12
  }
  for(let i=0;i<events.length;i++) {
    const e=events[i]
    if(e.type==='walk') {
      if(e.from[0]!==e.to[0]||e.from[1]!==e.to[1]) {
        sound(time,kind(l,e.from)==='S'?'snow':'brass')
        mark(time,e.from)
        if(e.fall) {
          // slows as it tips over the lip, leaves it the moment its weight is past, and keeps turning through the air
          const {p,q}=model.ball, h=e.fall, d=Math.sqrt(2*h/26), v=3.8, a=.108, n=Math.max(1.2,v*d/.5), hop=Math.min(.085,.05*h+.02), b=.17
          sunk=0
          const lip=time+a
          track(time,a,(f,u)=>{const x=.5*(u*1.18-.18*u*u);f.ball.p=add(p,axis,x);f.ball.q=roll(q,axis,x)})
          track(lip,d,(f,u)=>{const x=.5+.5*(1-(1-u)**n)*.94;f.ball.p=add(add(p,axis,x),[0,0,-h],u*u);f.ball.q=roll(q,axis,.5+u*d*v*.8)})
          const spun=.5+d*v*.8
          if(h>.1) sound(lip,'fall',{d})
          time=lip+d
          sound(time,'land')
          if(kind(l,e.to)==='S') bursts.push({at:time,p:e.to,snow:true,dir:axis})
          track(time,b,(f,u)=>{const x=.97+.03*u;f.ball.p=add(add(p,axis,u===1?1:x),[0,0,-h+hop*4*u*(1-u)*(1-.35*u)]);f.ball.q=roll(q,axis,spun+.16*(1-(1-u)**2))})
          time+=b
          continue
        }
        turn(time,.165,axis,1)
        mark(time+.0825,e.to,true)
        time+=.165
      }
      if(e.fall) {
        // a block that melted under the lantern has already carried it most of the way down
        const p=model.ball.p, h=e.fall-sunk, d=Math.sqrt(2*Math.max(h,.01)/26)
        sunk=0
        if(h>.1) sound(time,'fall',{d})
        track(time,d,(f,u)=>{f.ball.p=add(p,[0,0,-h],u*u)})
        time+=d
        sound(time,'land')
        track(time,.1,(f,u)=>{f.ball.p=add(f.ball.p,[0,0,-.05],Math.sin(Math.PI*u))})
        time+=.1
      }
      continue
    }
    if(e.type==='win') {
      winAt=time
      sound(time,'quiet')
      turn(time,.32,axis,.055,u=>Math.sin(3*Math.PI*u)*(1-u))
      time+=.67
      sound(time,'fire')
      track(time,.9,(f,u)=>{
        f.lamp=1+.6*Math.sin(Math.PI*u)
        f.fire=u<.55?1.3*Math.sin(u/.55*Math.PI/2):1+.3*Math.cos((u-.55)/.45*Math.PI/2)
      })
      time+=3.1
      continue
    }
    const keys=new Set(e.cells.map(key))
    const selected=c=>keys.has(key(c.p))
    const ids=new Set(model.cubes.filter(selected).map(c=>c.id))
    const each=(f,fn)=>f.cubes.forEach(c=>{if(ids.has(c.id)) fn(c)})
    const keys2=c=>model.cubes.some(q=>ids.has(q.id)&&q.p[0]===c.p[0]&&q.p[1]===c.p[1]&&Math.abs(q.p[2]-c.p[2]-1)<.01)
    const remove=()=>track(time,0,f=>{f.cubes=f.cubes.filter(c=>!ids.has(c.id));connect(f.cubes)})
    if(e.type==='melt') {
      sound(time,'melt')
      const M=u=>u*(.45+.55*u), top=m=>1-.988*(1-.96*m*(.35+.65*m)), b=model.ball.p, next=events[i+1]
      const riding=next?.type==='walk'&&next.fall&&next.from[0]===next.to[0]&&next.from[1]===next.to[1]&&
        e.cells.some(c=>c[0]===next.from[0]&&c[1]===next.from[1]&&Math.abs(b[2]-c[2]-1-r)<.01)
      // whatever stands on the block goes down with it, wavering as its footing softens
      track(time,1.05,(f,u)=>{
        each(f,c=>{c.m=M(u)})
        if(riding) f.ball.p=add(b,[.030*Math.sin(9*u)*u*(1-u)*4,.022*Math.sin(7*u+1)*u*(1-u)*4,-top(M(u))+top(0)*(1-u)])
      })
      if(riding) sunk=top(1)
      // the bond is let go by the renderer as c.m grows; the grouping only changes once the block is gone
      for(const c of e.cells) for(const w of [0,.3,.62]) bursts.push({at:time+w,p:c,ring:true})
      time+=1.05
      remove()
      continue
    }
    const last=e.path?.at(-1)
    const dz=last?.dz??e.dz
    function translate(d,offset,curve) {
      const origins=new Map(model.cubes.map(c=>[c.id,c.p])), ball=model.ball.p
      track(time,d,(f,u)=>{
        each(f,c=>{c.p=add(origins.get(c.id),offset,u===1?1:curve(u))})
        if(e.rider) f.ball.p=add(ball,offset,u===1?1:curve(u))
      })
      time+=d
    }
    let fell=null, rock=null
    if(last) {
      turn(time,gap*.165,axis,gap)
      time+=gap*.165+.04
      const follow=e.type==='push'&&events[i+1]?.type==='walk'
      const n=Math.abs(last.dx)+Math.abs(last.dy)
      const onSnow=(p,step)=>kind(l,add(p,axes[e.dir],step))==='S'
      const snow=n===1&&e.cells.some(p=>onSnow(p,1)||onSnow(p,0)&&dz<0)
      // a block that goes over an edge is already dropping while its tail leaves the ledge
      const t1=(n-.5)/8+.04, d=dz<0 ? snow ? .30 : t1+.125 : snow ? .24 : n/8+.04
      if(snow) for(const p of e.cells) if(onSnow(p,0)) stroke(time,p[0]+.5,p[1]+.5,p[2],e.dir+4)
      const glide=t=>t<.08?50*t*t:8*(t-.04)
      const curve=dz<0?snow?u=>u*u*(3-2*u):u=>(u*d<t1?glide(u*d):n-.5*(1-(u*d-t1)/.125)**2)/n:snow?u=>1-(1-u)**1.65:u=>glide(u*d)/n
      sound(time,snow?'creak':'slide',{d})
      if(n>1) slideEnd=time+d
      if(e.type==='push') {
        if(follow) {
          const w=events[++i]
          sound(time,kind(l,w.from)==='S'?'snow':'brass')
          mark(time,w.from)
          mark(time+(snow?d:.165)/2,w.to,true)
        }
        turn(time,d,axis,follow?1-gap:-gap,u=>Math.min(1,curve(u)*n))
      }
      if(dz<0) {
        const origins=new Map(model.cubes.map(c=>[c.id,c.p])), ball=model.ball.p, df=Math.sqrt(-2*dz/26), lead=snow?.10:.08, T=d-lead+df
        // the leading edge drops first. Water lets it stay down and rock level again; solid ground slaps it flat.
        const to=e.cells.map(c=>add(c,[last.dx,last.dy,dz])), run=axes[e.dir], along=e.cells.map(c=>c[0]*run[0]+c[1]*run[1])
        const free=to.some(c=>kind(l,c)==='W')&&!e.frozenWith.length&&!model.cubes.some(c=>!ids.has(c.id)&&to.some(q=>key([q[0],q[1],q[2]-1])===key(c.p)))
        const amp=e.rider||e.lost?0:.21/(1+Math.max(...along)-Math.min(...along))
        rock=free&&amp?{a:amp,d:run,ids}:null
        track(time,T,(f,u)=>{
          const t=u*T, x=t>=d||u===1?1:curve(t/d), w=u===1?1:Math.max(0,(t-d+lead)/df)**2, o=[last.dx*x,last.dy*x,dz*w]
          each(f,c=>{c.p=add(origins.get(c.id),o)})
          if(e.rider) f.ball.p=add(ball,o)
          const s=clamp((t-d+lead)/df)
          if(amp) f.tilt=u===1?null:{ids,d:run,a:amp*(free?s*(2-s)*.5+s*.5:.75*Math.sin(Math.PI*s**.8))}
        })
        sound(time+d-lead,'fall',{d:df})
        time+=d
        fell=df-lead
      } else translate(d,[last.dx,last.dy],curve)
      if(snow) bursts.push({at:time-d*.55,p:add(e.cells[0],axes[e.dir],.5),snow:true,dir:axes[e.dir]})
      if(!dz&&!snow) {
        sound(time,'stop')
        bursts.push({at:time,p:model.cubes.find(c=>ids.has(c.id)).p,impact:true,dir:axes[e.dir]})
      }
    }
    if(dz) {
      if(fell!==null) time+=fell
      else {
        const d=Math.sqrt(-2*dz/26)
        sound(time,'fall',{d})
        translate(d,[0,0,dz],u=>u*u)
      }
      if(e.lost) {remove();continue}
      const wet=model.cubes.some(c=>ids.has(c.id)&&kind(l,c.p)==='W')
      // landing on ice that is itself afloat: the raft takes the weight
      const under=new Set(model.cubes.filter(c=>!ids.has(c.id)&&keys2(c)).map(c=>c.g))
      const all=model.cubes.filter(c=>ids.has(c.id)||under.has(c.g)), raft=!wet&&under.size&&!all.some(c=>{const k=kind(l,c.p);return k&&k!=='W'})?all.find(c=>kind(l,c.p)==='W'):null
      sound(time,wet?'water':'land')
      if(raft) sound(time+.03,'water')
      bursts.push({at:time,p:model.cubes.find(c=>ids.has(c.id)).p,impact:true,drop:true,wet,ids,rider:e.rider,raft:!!raft,rock})
      if(raft) bursts.push({at:time,p:raft.p,wet:true,ids:new Set(all.map(c=>c.id)),heavy:true})
    }
    if(e.frozenWith.length) {
      track(time,0,f=>connect(f.cubes))
      time+=.05
      sound(time,'freeze',{size:ids.size})
      const pairs=e.frozenWith
      for(const [a,b] of pairs) bursts.push({at:time,p:mix(a,b,.5),n:add(b,a,-1)})
      track(time,0,f=>{
        for(const [a,b] of pairs) for(const c of f.cubes) {
          if(key(c.p)===key(a)) c.fr[faces.indexOf(pack(b)-pack(a))]=1
          if(key(c.p)===key(b)) c.fr[faces.indexOf(pack(a)-pack(b))]=1
        }
      })
    }
    if(e.rider&&last) {turn(time,.065,axis,-gap);time+=.065}
  }
  tracks.sort((a,b)=>a.at-b.at)
  sounds.sort((a,b)=>a.at-b.at)
  function sample(t) {
    const f=copy(start)
    let prev=0
    const decay=at=>{
      for(const c of f.cubes) c.fr=c.fr.map(v=>Math.max(0,v-(at-prev)/1.2))
      prev=at
    }
    for(const {at,d,fn} of tracks) if(t>=at) {
      decay(at)
      fn(f,d&&t+1e-10<at+d?clamp((t-at)/d):1,t-at)
    }
    decay(t)
    return f
  }
  return {duration:time,slideEnd,winAt,sounds,bursts,sample}
}

// Secondary motion survives the boundary between two moves.
export function decorate(base,bursts,t,reduced=false) {
  const f=copy(base)
  f.dust=[]
  f.rip=[]
  if(reduced) return f
  for(const b of bursts) {
    const age=t-b.at
    if((b.wet||b.ring)&&age>0&&age<2.8)
      f.rip.push([b.p[0]+.5,b.p[1]+.5,b.ring?b.p[2]:0,b.ring?age*.6+.05:age])
    if(b.ring) continue
    if(b.wet&&age>.16&&age<1.25) for(let i=0;i<46;i++) {
      const h=x=>{const q=Math.abs(Math.sin((i+3)*x+b.p[0]*5.3+b.p[1]*2.9)*4375.85);return q-Math.floor(q)}
      const a=age-.16-.10*h(4.4), life=.55+.45*h(2.7)
      if(a<=0||a>=life) continue
      const an=6.283*h(12.99), s=.12+.42*h(3.7), up=1.9+1.7*h(8.1), o=.50+.10*h(6.1), c=Math.cos(an), d=Math.sin(an), k=o/Math.max(Math.abs(c),Math.abs(d))
      f.dust.push({p:[b.p[0]+.5+c*k+c*s*a,b.p[1]+.5+d*k+d*s*a,-.10+up*a-4.9*a*a],v:[0,0,up],age:a,life,drop:1,size:.016+.050*h(5.3)**2})
    }
    if(b.wet&&age>=0&&age<1.45) for(let i=0;i<210;i++) {
      const life=.32+.0050*i
      if(age>=life) continue
      const h=x=>{const q=Math.abs(Math.sin(i*x+b.p[0]*3.1+b.p[1]*7.7)*4375.85);return q-Math.floor(q)}
      const an=6.283*h(12.99), o=.53/Math.max(Math.abs(Math.cos(an)),Math.abs(Math.sin(an)))
      const out=.25+1.05*h(3.7), v=[Math.cos(an)*out,Math.sin(an)*out,1.3+1.7*h(8.1)+2.3*h(6.7)**3]
      const p=[b.p[0]+.5+Math.cos(an)*o+v[0]*age,b.p[1]+.5+Math.sin(an)*o+v[1]*age,-.12+v[2]*age-4.9*age*age]
      f.dust.push({p,v,age,life,drop:1,size:.012+.060*h(5.3)**3})
    }
    const span=b.heavy?1.7:.9
    if(age<0||age>=span) continue
    if(b.rock&&!f.tilt) f.tilt={ids:b.ids,d:b.rock.d,a:b.rock.a*Math.exp(-3.4*age)*Math.cos(9*age)*(1-age/span)}
    if(b.ids&&!b.raft) {
      const z=b.heavy?-.27*Math.sin(9.5*age)*Math.exp(-1.9*age)*(1-age/span):
        b.wet?-.215*Math.sin(15*age)*Math.exp(-2.7*age)*(1-age/span):
        -.035*Math.sin(Math.PI*clamp(age/.13))
      let carried=false
      for(const c of f.cubes) if(b.ids.has(c.id)) {
        if(!carried&&Math.abs(f.ball.p[0]-c.p[0]-.5)<.5&&Math.abs(f.ball.p[1]-c.p[1]-.5)<.5&&
          Math.abs(f.ball.p[2]-c.p[2]-1-r)<.12) {f.ball.p=add(f.ball.p,[0,0,z]);carried=true}
        c.p=add(c.p,[0,0,z])
      }
    }
    if(b.impact&&!b.wet) {
      // snow driven out from under a dropped block, chips thrown ahead of one that stops short
      const h=(i,x)=>{const q=Math.abs(Math.sin(i*x+b.p[0]*3.1+b.p[1]*7.7)*4375.85);return q-Math.floor(q)}
      const n=b.drop?64:30
      for(let i=0;i<n&&f.dust.length<220;i++) {
        const life=(b.drop?.34:.24)+.42*h(i,2.3)
        if(age>=life) continue
        const an=6.283*h(i,12.99), o=.5/Math.max(Math.abs(Math.cos(an)),Math.abs(Math.sin(an)))
        const s=(b.drop?.7:.35)+.9*h(i,3.7), k=(1-Math.exp(-4.5*age))/4.5, up=(b.drop?.35:.5)+1.1*h(i,8.1)**2
        const v=[Math.cos(an)*s+(b.dir?.[0]??0)*1.1,Math.sin(an)*s+(b.dir?.[1]??0)*1.1,up]
        f.dust.push({p:[b.p[0]+.5+Math.cos(an)*o+v[0]*k,b.p[1]+.5+Math.sin(an)*o+v[1]*k,Math.max(b.p[2]+.015,b.p[2]+.03+up*age-2.6*age*age)],v,age,life,size:.010+(b.drop?.034:.014)*h(i,5.3)**2})
      }
      continue
    }
    if(b.wet) continue
    // powder pushed along a front, or frost flicked out of the rim of a fresh seam
    for(let i=0;i<(b.n?20:16)&&f.dust.length<200;i++) {
      const h=x=>{const q=Math.abs(Math.sin((i+1)*x+b.p[0]*3.1+b.p[1]*7.7+b.p[2]*1.9)*4375.85);return q-Math.floor(q)}
      const life=.2+.32*h(2.3)
      if(age>=life) continue
      let o,v
      if(b.n) {
        const an=6.283*h(12.99), k=.5/Math.max(Math.abs(Math.cos(an)),Math.abs(Math.sin(an))), c=Math.cos(an), d=Math.sin(an)
        const t=b.n[0]?[0,c,d]:b.n[1]?[c,0,d]:[c,d,0]
        o=t.map(x=>.5+x*k);v=t.map((x,q)=>x*(.15+.4*h(3.7))+(q===2?.15:0))
      } else {
        const g=b.dir??[1,0], w=h(12.99)-.5, s=.25+.7*h(3.7)
        o=[.5-g[1]*w*.9,.5+g[0]*w*.9,.06];v=[g[0]*s-g[1]*w,g[1]*s+g[0]*w,.35+.8*h(8.1)]
      }
      const p=add(add(b.p,o),v,age)
      p[2]-=(b.n?1.4:3.6)*age*age
      f.dust.push({p,v,age,life,size:.008+(b.n?.008:.022)*h(5.3)**2})
    }
  }
  return f
}
export function rewind(from,to) {
  const old=new Map(from.cubes.map(c=>[c.id,c]))
  return {duration:.09,bursts:[],sounds:[],sample(t){
    const u=clamp(t/.09), f=copy(to)
    for(const c of f.cubes) {
      const a=old.get(c.id)
      if(a) c.p=mix(a.p,c.p,u)
      c.m=(a?.m??1)*(1-u)
    }
    f.ball.p=mix(from.ball.p,to.ball.p,u)
    const sign=from.ball.q.reduce((sum,x,i)=>sum+x*to.ball.q[i],0)<0?-1:1
    const q=mix(from.ball.q.map(x=>x*sign),to.ball.q,u)
    f.ball.q=Math.hypot(...q)<1e-6?to.ball.q:q.map(x=>x/Math.hypot(...q))
    return f
  }}
}
