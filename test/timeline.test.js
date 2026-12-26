import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {parseLevel,initialState,step,pack} from '../src/engine/engine.js'
import {pose,timeline,decorate} from '../src/game/timeline.js'
import {Session,route} from '../src/game/session.js'

function check(l,s,d) {
  const res=step(l,s,d)
  if(!res) return s
  const a=timeline(l,pose(s),res.events,d)
  let last=pose(s)
  for(let i=1;i<=Math.ceil(a.duration*120);i++) {
    const t=Math.min(a.duration,i/120)
    const f=decorate(a.sample(t),a.bursts,t)
    for(const c of f.cubes) {
      const p=last.cubes.find(v=>v.id===c.id).p
      assert.ok(Math.hypot(...p.map((x,j)=>x-c.p[j]))<.25)
    }
    if(!res.events.some(e=>e.rider||e.fall)) {   // rolls without slipping, except through the air
      const q=last.ball.q, b=f.ball
      const dist=Math.hypot(b.p[0]-last.ball.p[0],b.p[1]-last.ball.p[1])
      assert.ok(Math.abs(Math.cos(dist/(2*b.r))-q.reduce((n,x,j)=>n+x*b.q[j],0))<1e-9)
    }
    last=f
  }
  const end=a.sample(a.duration)
  assert.deepEqual(end.cubes.map(c=>c.p).sort((a,b)=>pack(a)-pack(b)),res.state.ice)
  assert.deepEqual(end.cubes.map(c=>c.nb).sort(),pose(res.state).cubes.map(c=>c.nb).sort())
  assert.ok(end.ball.p.every((x,i)=>Math.abs(x-pose(res.state).ball.p[i])<1e-8))
  return res.state
}
for(const file of readdirSync('levels').filter(x=>x.endsWith('.json')&&x!=='index.json')) {
  test('timeline '+file,()=>{
    const l=parseLevel(readFileSync('levels/'+file,'utf8'))
    let seed=73,s=initialState(l)
    for(let i=0;i<350;i++) {
      if(i%35===0) s=initialState(l)
      seed=seed*16807%2147483647
      s=check(l,s,seed%4)
    }
  })
}
test('recoil, void, melt, freeze, slide and fall',()=>{
  for(const [terrain,ice,start,d] of [
    ['R2 S0 W-1 G0',[[1,0,0]],[1,0,1],2],
    ['S0 S0 V G0'],['S0 S0 H0 G0'],['S0 S0 I0 I0 G0'],
    ['S1 S1 S0 G0',[[1,0,1],[2,0,0]],[0,0,1]],
    ['S3 G0',[],[0,0,3]]
  ]) {
    const l=parseLevel({terrain:[terrain],ice:ice??[[1,0,0]],start:start??[0,0,0]})
    check(l,initialState(l),d??0)
  }
})
test('buffer, restart, undo, replay and walking path',()=>{
  const l=parseLevel({terrain:['S0 S0 S0 S0 G0'],ice:[],start:[0,0,0]})
  const s=new Session(l)
  assert.deepEqual(route(l,s.state,[3,0]),[0,0,0])
  s.press(0);s.press(0);s.tick(.2)
  assert.ok(Math.abs(s.view().ball.p[0]-1.5-(.2-.165/2.2)/.165)<1e-9)   // a queued key hurries the current move
  s.restart();s.undo();s.tick(.1)
  assert.equal(s.path,'RR')
  s.undo();s.tick(.1)
  assert.deepEqual(s.base.trail,new Session(l,'R').base.trail)
})
test('restarting mid-push records the completed move, even when undo interrupts undo',()=>{
  const l=parseLevel({terrain:['S0 S0 S0 G0'],ice:[[1,0,0]],start:[0,0,0]})
  const s=new Session(l)
  s.press(0);s.tick(.12);s.restart();s.undo();s.tick(.09)
  assert.deepEqual(s.view().cubes[0].p,[2,0,0])
  assert.deepEqual(s.view().ball.p,[1.5,.5,.31])
  s.undo();s.tick(.03);s.undo();s.tick(.1)
  assert.deepEqual(s.state,initialState(l))
  assert.deepEqual(s.view().trail,[])
})
test('cascading melt, rider falls and side contact',()=>{
  for(const l of [
    {terrain:['S0 S0 H0 W-1 G0'],ice:[[1,0,0],[1,0,1],[2,0,1]],start:[0,0,0]},
    {terrain:['R2 S0 H0 G0'],ice:[[1,0,0]],start:[1,0,1]},
    {terrain:['S0 S0 S0 S0 G0','S0 S0 I0 I0 S0'],ice:[[1,0,0],[2,1,0]],start:[0,0,0]}
  ]) check(parseLevel(l),initialState(l),l.start[0]?2:0)
})
test('fresh faces decay after a 50 ms pause and trail only marks snow',()=>{
  const l=parseLevel({terrain:['S1 S1 S0 G0'],ice:[[1,0,1],[2,0,0]],start:[0,0,1]})
  const s=new Session(l)
  s.press(0)
  const a=s.anim
  assert.equal(a.sample(a.duration-.01).cubes[0].fr[4],0)
  s.tick(a.duration)
  assert.equal(s.view().cubes[0].fr[4],1)
  assert.equal(s.view().cubes[1].fr[5],1)
  s.tick(.6)
  assert.equal(s.view().cubes[1].fr[5],.5)
  s.tick(.6)
  assert.equal(s.view().cubes[1].fr[5],0)
})
test('auto walk never pushes, slide boost and playback keep fractional time',()=>{
  const l=parseLevel({terrain:['S0 S0 I0 I0 I0 G0'],ice:[[1,0,0]],start:[0,0,0]})
  const s=new Session(l)
  assert.deepEqual(route(l,s.state,[4,0]),[])
  assert.deepEqual(route(l,s.state,[1,0]),[0])
  s.press(0);s.tick(.2);s.press(0)
  s.tick((s.anim.duration-.2)/3+.01)
  assert.equal(s.path,'RR')
  assert.ok(Math.abs(s.elapsed-.01)<1e-8)
  assert.deepEqual(s.view().trail,[.5,.5,0,0,1,1,.5,0,0,1,1.5,.5,0,0,1])
  s.skip()
  s.tick(.35,null,['R','R','L'])
  assert.ok(Math.abs(s.elapsed-.02)<1e-8)
})
test('roll axes, invalid lean, acceleration and win timing',()=>{
  const l=parseLevel({terrain:['S0 G0','S0 W-1'],ice:[],start:[0,0,0]})
  const s=new Session(l)
  s.press(0);s.tick(.06)
  assert.ok(Math.abs(s.view().ball.p[0]-.57)<1e-10)
  assert.ok(s.view().ball.p[2]<.31)
  s.tick(.06)
  assert.deepEqual(s.state,initialState(l))
  s.press(1);s.tick(.0825)
  const q=s.view().ball.q
  assert.ok(Math.abs(q[0]+Math.sin(.25/.31))<1e-10)
  assert.equal(q[1],0)
  s.tick(.0825);s.press(0)
  const a=s.anim
  assert.equal(a.sample(a.winAt+.66).fire,0)
  assert.ok(Math.abs(a.sample(a.winAt+.67+.45).lamp-1.6)<1e-9)
  assert.ok(Math.abs(a.sample(a.winAt+.67+.495).fire-1.3)<1e-9)
  assert.equal(a.sample(a.duration).fire,1)
  const slide=new Session(parseLevel({terrain:['S0 S0 I0 I0 G0'],ice:[[1,0,0]],start:[0,0,0]}))
  slide.press(0)
  slide.tick(.19*.165+.04+.08)
  assert.ok(Math.abs(slide.view().cubes[0].p[0]-1.32)<1e-9)
  assert.ok(Math.abs(slide.slideSpeed-8)<1e-9)
})
