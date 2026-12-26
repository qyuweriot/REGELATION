// prints a level's solution as a storyboard: only the moves that change ice. heights as digits, W water, * ice tops, @ ball
import { readFileSync } from 'node:fs'
import { parseLevel, initialState, step } from '../src/engine/engine.js'
import { solve } from '../src/engine/fast.js'
const [f, i = 0] = process.argv.slice(2); const t = readFileSync(f, 'utf8'); const x = f.endsWith('l') ? JSON.parse(t.trim().split('\n')[i]) : JSON.parse(t)
const l = parseLevel({ terrain: x.terrain, ice: x.ice, start: x.start }), r = solve(l); let s = initialState(l); const path = x.sol && process.argv[4] ? x.sol : r.path
const pic = s => { const o = []; for (let y = l.rows - 1; y >= 0; y--) { let q = ''; for (let c = 0; c < l.w; c++) { const k = l.k[c + 16 * y], h = l.h[c + 16 * y]; const ic = s.ice.filter(p => p[0] === c && p[1] === y).map(p => p[2]); let a = k === 'W' ? ' ~' : k === 'S' ? ' ' + h : k + h; if (ic.length) a = '[' + ic.join('') + ']'; a = a.padEnd(3); if (s.ball[0] === c && s.ball[1] === y) a = '@' + a.trim(); q += a.padEnd(5) } o.push(q) } return o }
let pend = '', cols = [['start', ...pic(s)]]
for (const c of path) { const m = step(l, s, 'RULD'.indexOf(c)); pend += c; const ev = m.events.filter(e => e.type !== 'walk' && e.type !== 'win'); s = m.state; if (ev.length || m.win) { cols.push([pend + ' ' + ev.map(e => e.type + (e.frozenWith?.length ? '*' : '')).join(','), ...pic(s)]); pend = '' } }
console.log(f, i, 'steps', path.length, 'pushes', r.minPushes, 'states', r.states, 'orders', r.eventOrders)
for (let k = 0; k < cols.length; k += 4) { const g = cols.slice(k, k + 4); for (let j = 0; j < g[0].length; j++) console.log(g.map(c => (c[j] || '').padEnd(l.w * 5 + 4)).join('| ')); console.log() }
