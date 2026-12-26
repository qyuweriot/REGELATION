import {initialState,step,explainInvalid,pack,won} from '../engine/engine.js'
import {pose,timeline,decorate,rewind} from './timeline.js'

export const letters='RULD'
export function route(level,state,[x,y]) {
  const queue=[[state,[]]], visited=new Set([pack(state.ball)])
  for(const [s,path] of queue) {
    if(s.ball[0]===x&&s.ball[1]===y) return path
    for(let d=0;d<4;d++) {
      const res=step(level,s,d)
      const direct=!path.length&&x===s.ball[0]+[1,0,-1,0][d]&&y===s.ball[1]+[0,1,0,-1][d]
      if(!res||res.events[0].type!=='walk') {
        if(direct&&(res||['self','stuck','wall'].includes(explainInvalid(level,s,d)))) return [d]
        continue
      }
      const p=pack(res.state.ball)
      if(visited.has(p)||res.win&&(res.state.ball[0]!==x||res.state.ball[1]!==y)) continue
      visited.add(p)
      queue.push([res.state,[...path,d]])
    }
  }
  return []
}
export class Session {
  constructor(level,path='',save=()=>{},sound=()=>{}) {
    this.level=level
    this.history=[]
    this.sound=()=>{}
    this.save=()=>{}
    this.time=0
    this.reset()
    for(const ch of path) {
      const d=letters.indexOf(ch)
      if(d<0||!this.move(d)) break
      this.skip()
      if(this.win) break
    }
    this.save=save
    this.sound=sound
  }
  reset() {
    this.state=initialState(this.level)
    this.path=''
    this.base=pose(this.state)
    this.win=won(this.level,pack(this.state.ball))
    this.clear()
  }
  clear() {
    this.anim=null
    this.pending=[]
    this.auto=[]
    this.effects=[]
    this.elapsed=0
    this.boost=1
  }
  remember() {
    this.history.push({state:this.state,path:this.path,q:this.base.ball.q,
      ids:this.base.cubes.map(c=>c.id),cells:this.base.cubes.map(c=>c.p),
      trailLength:this.base.trail.length})
  }
  restart() {
    this.skip()
    this.remember()
    this.history.at(-1).trail=this.base.trail
    this.reset()
    this.save(this)
  }
  undo() {
    const h=this.history.pop()
    const from=this.view()
    this.clear()
    if(!h) return
    this.state=h.state
    this.path=h.path
    this.win=won(this.level,pack(h.state.ball))
    const trail=this.base.trail
    this.base=pose({ball:h.state.ball,ice:h.cells})
    this.base.cubes.forEach((c,i)=>{c.id=h.ids[i]})
    this.base.ball.q=h.q
    this.base.trail=h.trail??trail.slice(0,h.trailLength)
    if(this.win) this.base.fire=1
    this.anim=rewind(from,this.base)
    this.save(this)
  }
  press(d) {
    this.auto=[]
    // hurried extra taps must not wipe out the moment the bowl catches
    if(this.win) return this.anim&&this.elapsed<(this.anim.winAt??0)+2.2?undefined:this.skip()
    if(this.anim) {
      if(this.pending.length<3) this.pending.push(d)
      this.boost=this.elapsed<this.anim.slideEnd?3:2.2
    } else this.move(d)
  }
  move(d) {
    const result=step(this.level,this.state,d)
    const a=timeline(this.level,this.base,result?.events??[],d,result?null:explainInvalid(this.level,this.state,d))
    if(result) {
      this.remember()
      this.state=result.state
      this.path+=letters[d]
      this.win=result.win
      if(this.win) {this.auto=[];this.pending=[]}
      this.save(this)
    }
    this.anim=a
    this.elapsed=0
    this.cue=0
    this.boost=1
    this.emit()
    return !!result
  }
  get slideSpeed() {
    const slide=this.anim?.sounds.find(s=>s.name==='slide'&&s.at<=this.elapsed&&this.elapsed<s.at+s.d)
    return slide?this.boost*Math.min(8,(this.elapsed-slide.at)*100):0
  }
  emit() {
    const a=this.anim
    while(a.sounds[this.cue]?.at<=this.elapsed) this.sound(a.sounds[this.cue++])
  }
  view(reduced=false) {
    const a=this.anim
    if(!a) return decorate(this.base,this.effects,this.time,reduced)
    const extra=a.bursts.map(b=>({...b,at:this.time-this.elapsed+b.at}))
    return decorate(a.sample(this.elapsed),this.effects.concat(extra),this.time,reduced)
  }
  skip() {
    if(this.anim) this.base=this.anim.sample(this.anim.duration+2)
    this.clear()
  }
  tick(dt,held=null,sequence=null) {
    while(dt>1e-10) {
      if(!this.anim) {
        if(!this.win&&sequence?.length) {
          const key=sequence.shift()
          if(key==='Z') this.undo()
          else this.move(letters.indexOf(key))
          continue
        }
        const d=this.pending.shift()??this.auto.shift()??held
        if(d==null||this.win) {
          this.time+=dt
          for(const c of this.base.cubes) c.fr=c.fr.map(v=>Math.max(0,v-dt/1.2))
          break
        }
        this.move(d)
        if(this.pending.length) this.boost=2.2
      }
      const a=this.anim, n=Math.min(dt*this.boost,a.duration-this.elapsed)
      this.elapsed+=n
      this.time+=n
      dt-=n/this.boost
      this.emit()
      if(this.elapsed+1e-10>=a.duration) {
        this.base=a.sample(a.duration)
        this.effects.push(...a.bursts.map(b=>({...b,at:this.time-a.duration+b.at})))
        this.anim=null
      }
    }
    this.effects=this.effects.filter(b=>this.time-b.at<(b.wet||b.ring?2.8:.9))
  }
}
