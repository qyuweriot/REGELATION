import {readFileSync} from 'node:fs'
import {parseLevel,initialState,step} from '../src/engine/engine.js'
import {solve,directions} from '../src/engine/fast.js'
const file=process.argv.slice(2).find(s=>!s.startsWith('--'))
const l=parseLevel(readFileSync(file,'utf8'))
const start=performance.now(), r=solve(l), ms=performance.now()-start
console.log(JSON.stringify({...r,ms,statesPerSecond:Math.round(r.states*1000/ms)},null,2))
function show(s) {
  const rows=l.terrain.map(row=>row.trim().split(/\s+/))
  for(const [x,y,z] of s.ice) rows[l.rows-1-y][x]+='#'+z
  const [x,y,z]=s.ball
  rows[l.rows-1-y][x]+='@'+z
  const width=Math.max(...rows.flat().map(t=>t.length))+1
  console.log(rows.map(row=>row.map(t=>t.padStart(width)).join('')).join('\n'))
}
if(process.argv.includes('--show')) {
  let s=initialState(l)
  console.log('初期盤面  #氷 @玉')
  show(s)
  for(const [i,c] of [...r.path??''].entries()) {
    console.log(i+1,c)
    s=step(l,s,directions.indexOf(c)).state
    show(s)
  }
}
