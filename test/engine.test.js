import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseLevel,step,initialState,explainInvalid} from '../src/engine/engine.js'
import {solve,stepFast} from '../src/engine/fast.js'

const make=(rows,ice=[],start=[0,0,0])=>parseLevel({terrain:[rows].flat(),ice,start})
const play=(l,d=0)=>step(l,initialState(l),d)
const reason=(l,d=0)=>explainInvalid(l,initialState(l),d)
const one=[[1,0,0]]

test('snow, rock, slick, goal and cumulative path',()=>{
  const l=make('S0 S0 I0 I0 R0 G0',one)
  const s=initialState(l), copy=structuredClone(s)
  const r=step(l,s,0)
  assert.deepEqual(s,copy)
  assert.deepEqual(r.state,{ball:[1,0,0],ice:[[4,0,0]]})
  assert.deepEqual(r.events[0].path,[1,2,3].map(dx=>({dx,dy:0,dz:0})))
  assert.deepEqual(step(l,r.state,0).state.ball,[2,0,0])
  assert.deepEqual(play(make('S0 S0 S0 G0',one)).state.ice,[[2,0,0]])
  assert.deepEqual(play(make('S0 S0 G0 I0',one)).state.ice,[[2,0,0]])
  assert.deepEqual(play(make('S0 G0')).events.at(-1),{type:'win'})
})
test('passing contact on slick and vertical contact',()=>{
  const l=make(['S0 S0 S0 S0 G0','S0 S0 I0 I0 S0'],[...one,[2,1,0]])
  assert.deepEqual(play(l).events[0].frozenWith,[[[2,0,0],[2,1,0]]])
  const v=make('S1 S1 S0 G0',[[1,0,1],[2,0,0]],[0,0,1])
  assert.deepEqual(play(v).events[0].frozenWith,[[[2,0,1],[2,0,0]]])
})
test('two-cell bridge, falling stops sliding, overhang',()=>{
  for(const gap of ['W-1','V']) {
    const l=make('S0 S0 W-1 '+gap+' G0',[...one,[2,0,0]])
    const r=play(l)
    assert.deepEqual(r.state.ice,[[2,0,-1],[3,0,-1]])
    assert.equal(r.events[0].path.at(-1).dz,-1)
    assert.equal(solve(l).path,'RRRR')
    assert.equal(solve(l,{forbid:{drop:true}}).path,'RRRR')
  }
})
test('water slides, recoil carries and drops, edge never recoils',()=>{
  const l=make('R2 W0 W0 W0 G1',one,[1,0,1])
  const r=play(l,2)
  assert.deepEqual(r.state.ball,[3,0,1])
  assert.equal(r.events[0].type,'recoil')
  assert.equal(r.events[0].rider,true)
  assert.equal(solve(l,{forbid:{carry:true}}).path,null)
  assert.equal(solve(l).solvableWithout.recoil,false)
  assert.deepEqual(play(make('R2 S0 W-1 G0',one,[1,0,1]),2).state.ball,[2,0,0])
  assert.equal(reason(make('S0 G0',[[0,0,0]],[0,0,1]),2),'edge')
  assert.equal(reason(make('R2 S0 V G0',one,[1,0,1]),2),'void')
})
test('blocked ice triggers recoil, self push and player obstruction',()=>{
  const l=make('S0 S0 S1 R2 G0',[...one,[2,0,1]],[1,0,1])
  assert.deepEqual(play(l).state.ball,[0,0,1])
  assert.equal(reason(make('S0 S0 G0',[[0,0,0],...one,[1,0,1]],[0,0,1])),'self')
  const ring=make(['S0 S0 S0 G0','S0 S0 S0 S0'],[[0,0,0],[2,0,0],[0,1,0],[1,1,0],[2,1,0]],[1,0,0])
  assert.equal(reason(ring),'stuck')
})
test('drop cannot return, exposed water and abyss',()=>{
  const l=make('S3 R0 G0',[],[0,0,3])
  const r=play(l)
  assert.equal(r.events[0].fall,3)
  assert.equal(explainInvalid(l,r.state,2),'wall')
  assert.equal(solve(l,{forbid:{drop:true}}).steps,null)
  assert.equal(reason(make('S0 W-1 G0')),'water')
  assert.equal(reason(make('S0 V G0')),'void')
  const lost=play(make('S0 S0 V G0',one))
  assert.equal(lost.events[0].lost,true)
  assert.deepEqual(lost.state.ice,[])
})
test('push does not step down or enter an occupied target',()=>{
  assert.deepEqual(play(make('S0 W-1 S0 G0',[...one,[2,0,0]])).state.ball,[0,0,0])
  const l=make('S0 S0 S0 G0',[[1,0,0],[1,0,1],[0,0,1]])
  assert.deepEqual(play(l).state.ball,[1,0,0])
  const v=make('S0 W-1 W-1 G0',[...one,[1,0,1],[0,0,1],[1,0,-1]])
  assert.deepEqual(play(v).state.ball,[0,0,0])
})
test('simultaneous melt, split, repeated melt, rider landing',()=>{
  const l=make('S0 S0 H0 W-1 G0',[...one,[1,0,1],[2,0,1]])
  const r=play(l)
  assert.deepEqual(r.events.map(e=>e.type),['push','walk','melt','fall','melt','fall'])
  assert.deepEqual(r.state.ice,[[3,0,-1]])
  const m=play(make(['S0 S0 H0 G0','S0 S0 H0 S0'],[...one,[1,1,0]]))
  assert.equal(m.events.at(-1).cells.length,2)
  assert.deepEqual(play(make('R2 S0 H0 G0',one,[1,0,1]),2).state.ball,[2,0,0])
})
test('initial validation rejects overlaps, floating ice, hot and water',()=>{
  for(const f of [()=>make('S0 H0 G0',one),()=>make('S0 S0 G0',[[1,0,1]]),
    ()=>make('S0 S0 G0',[...one,...one]),()=>make('W0 G0'),()=>make('S0 G0',[[0,0,0]])]) assert.throws(f)
})
test('shortest paths, action histories, reverse reachability and cap',()=>{
  const l=parseLevel(readFileSync(new URL('../levels/_sample.json',import.meta.url),'utf8'))
  const r=solve(l)
  assert.deepEqual([r.steps,r.shortestCount,r.eventOrders,r.minPushes],[6,2,1,1])
  assert.equal(r.solvableWithout.bridge,false)
  assert.equal(solve(l,{maxStates:3}).truncated,true)
  assert.equal(solve(make(['S0 V','S1 G1'],[],[0,0,1])).deadRatio,1/3)
})
test('1000 seeded boards, all four successors along random walks',()=>{
  let n=934
  const rand=m=>((n=Math.imul(n,1664525)+1013904223>>>0)>>>8)%m
  let count=0
  for(let trial=0;trial<1000;trial++) {
    const w=4+rand(6),h=3+rand(6),ice=[]
    const rows=Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>{
      if(!x&&!y) return 'S0'
      if(x===w-1&&y===h-1) return 'G0'
      const k='SSSSSIIWVRH'[rand(11)],z=k==='W'?-1:rand(5)?0:1
      if(!'VH'.includes(k)&&!rand(5)) {
        ice.push([x,y,z])
        if(!rand(5)) ice.push([x,y,z+1])
      }
      return k==='V'?k:k+z
    }).join(' ')).reverse()
    const l=make(rows,ice)
    let s=initialState(l)
    for(let i=0;i<24;i++) {
      const next=[]
      for(let d=0;d<4;d++) {
        const r=step(l,s,d)
        assert.deepEqual(stepFast(l,s,d),r&&{state:r.state,win:r.win})
        count++
        if(r&&!r.win) next.push(r.state)
      }
      if(!next.length) break
      s=next[rand(next.length)]
    }
  }
  assert.ok(count>50000)
})

test('falling roof after recoil crushes the ball, rolling back the entire move',()=>{
  const l=make(['S0 S0 H0 G0','S2 S0 S0 S0'],
    [[1,0,0],[1,1,0],[1,1,1],[1,1,2],[1,0,2]],[1,0,1])
  assert.equal(play(l,2),null)
  assert.equal(reason(l,2),'stuck')
})
test('freeze during free fall and forbid combined with other restrictions',()=>{
  const l=make('S2 S2 V G0',[[1,0,2],[3,0,0]],[0,0,2])
  const r=play(l)
  assert.equal(r.events[0].path.at(-1).dz,-2)
  assert.deepEqual(r.events[0].frozenWith,[[[2,0,0],[3,0,0]]])
  assert.equal(solve(l,{forbid:{freeze:true,carry:true}}).states,1)
})

test('component stops when just one supported cube is on snow',()=>{
  const l=make(['S0 S0 S0 G0','S0 S0 I0 I0'],[...one,[1,1,0]])
  assert.equal(play(l).events[0].path.length,1)
})
test('a rider collides even above the moving ice',()=>{
  const l=make('S2 S0 S0 S1 G1',[...one,[3,0,1]],[1,0,1])
  // On entering x=2 the rider is beside the obstruction.
  assert.deepEqual(play(l,2).state.ball,[2,0,1])
  const roof=make(['S0 S0 S1 G1','S2 S0 S0 S0'],[...one,[2,1,1],[2,0,1]],[1,0,1])
  assert.equal(reason(roof,2),'stuck')
})
test('forbid queries agree with independent restricted graph traversals',()=>{
  const boards=[
    make('R2 W0 W0 W0 G1',one,[1,0,1]),
    make('S3 S0 G0',[],[0,0,3]),
    make(['S0 S0 S0 S0 G0','S0 S0 I0 I0 S0'],[...one,[2,1,0]]),
    make('S0 S0 H0 G0',one)
  ]
  for(const l of boards) {
    const r=solve(l)
    for(const k of ['recoil','freeze','drop','carry','hot']) {
      const restricted=solve(l,{forbid:{[k]:true}})
      assert.equal(r.solvableWithout[k],restricted.path!==null)
    }
  }
})
