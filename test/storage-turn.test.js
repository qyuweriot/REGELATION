import test from 'node:test'
import assert from 'node:assert/strict'
import {canon,read} from '../src/game/storage.js'
test('a turned or mirrored board keeps its clear mark, a changed one does not',()=>{
  const m=(t,i)=>JSON.stringify([t,i,[0,0,0]]), a=m(['S0 S1 G0','S0 W-1 S0'],[[1,1,1]])
  assert.equal(canon(a),canon(m(['G0 S1 S0','S0 W-1 S0'],[[1,1,1]])))
  assert.equal(canon(a),canon(m(['S0 S0','W-1 S1','S0 G0'],[[1,1,1]])))
  assert.notEqual(canon(a),canon(m(['S0 S1 G0','S0 W-1 S0'],[[0,1,0]])))
  assert.equal(canon('x'),null)
})

test('a board that moved to another number keeps its clear and its place',()=>{
  const before=globalThis.localStorage, A='[["S0 G0"],[[0,0,0]]]',B='[["S1 G1"],[[0,0,1]]]',C='[["S2 G2"],[[0,0,2]]]'
  const raw={done:['01','02'],paths:{'02':'RU'},boards:{'01':A,'02':B},last:'02',open:2}
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>JSON.stringify(raw),setItem(){}}})
  try {
    const d=read(['01','02','03'],{'01':A,'02':C,'03':B})
    assert.deepEqual(d.done,['01','03']);assert.equal(d.paths['03'],'RU');assert.equal(d.paths['02'],undefined);assert.equal(d.last,'03');assert.equal(d.open,3)
  } finally {Object.defineProperty(globalThis,'localStorage',{configurable:true,value:before})}
})
