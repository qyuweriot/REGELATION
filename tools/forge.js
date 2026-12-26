// Level forge: simulated annealing with a taste function.
//   bits   = how misleading the board is: sum over the pushes of the best solution of log2(choices / winning choices)
//   pushes = length in real decisions,   size/clutter = cost of every cell and block the eye has to read
// node tools/forge.js --need freeze,recoil --ban hot --w 6 --h 5 --ice 2-3 --terr SIW --zmax 1 --p 4-9 --sec 60 --seed 1 --out out/forge/x.jsonl [--from file.json]
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseLevel, groups, pack } from '../src/engine/engine.js'
import { solve } from '../src/engine/fast.js'
const args = {}; for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].slice(2)] = process.argv[i + 1]
export function analyse(level, max = 60000, pmax = 30) {
  const l = parseLevel(level), r = solve(l, { maxStates: max, graph: true }); if (r.steps === null || r.truncated) return null
  const N = r.nodes
  // region id = strongly described by the ice layout + walking closure; walk closure computed on demand
  const closure = i => { const q = [i], s = new Set(q); for (const a of q) { const v = N[a]; if (v.win) continue; for (let k = 0; k < v.edges.length; k += 2) if (!(v.edges[k + 1] & 3) && !s.has(v.edges[k])) { s.add(v.edges[k]); q.push(v.edges[k]) } } return q }
  // 0-1 BFS over pushes to win, to get a push-optimal path
  const dist = new Int32Array(N.length).fill(-1); let layer = [0], cost = 0, end = -1; const par = new Int32Array(N.length).fill(-1), pm = new Int32Array(N.length)
  while (layer.length && end < 0) { const next = []; for (const i of layer) { if (dist[i] >= 0) continue; dist[i] = cost; const v = N[i]; if (v.win) { end = i; break } for (let k = 0; k < v.edges.length; k += 2) { const j = v.edges[k]; if (dist[j] >= 0) continue; const push = v.edges[k + 1] & 3; if (push) { next.push(j); if (par[j] < 0) { par[j] = i; pm[j] = v.edges[k + 1] } } else { layer.push(j); par[j] = i; pm[j] = 0 } } } layer = next; cost++ }
  if (end < 0) return null
  const chain = []; for (let i = end; i > 0; i = par[i]) chain.push(i); chain.push(0); chain.reverse()
  let bits = 0, tight = 0, fork = 0, runs = 0; const dirOf = i => i > 0 ? N[par[i]].dirs[N[par[i]].edges.filter((_, k) => k % 2 === 0).indexOf(i)] + (pm[i] & 2 ? 4 : 0) : -1; const starts = [0]; for (const i of chain) if (pm[i] & 3 && i) starts.push(i)
  const detail = []
  for (let q = 0; q < starts.length; q++) { const s = starts[q], nx = starts[q + 1]; const fresh = nx !== undefined && (q === 0 || dirOf(nx) !== dirOf(s) || pm[nx] & 2 || !!(pm[s] & 4)); if (fresh) runs++; const reg = closure(s), out = new Map(); for (const a of reg) { const v = N[a]; for (let k = 0; k < v.edges.length; k += 2) if (v.edges[k + 1] & 3) { const w = N[v.edges[k]]; const key = w.a.ice.join() + '|' + (v.edges[k + 1] & 2 ? w.b : ''); out.set(key, out.get(key) || w.live) } } if (reg.some(a => N[a].win)) continue; const K = out.size, G = [...out.values()].filter(Boolean).length; if (K && G && fresh) { bits += Math.log2(K / G); if (G === 1) tight++; fork += K; detail.push(G + '/' + K) } }
  return { ...r, nodes: undefined, bits, tight, fork, detail, runs, pushes: starts.length - 1 }
}
export function clutter(level) { const rows = level.terrain.map(r => r.split(/\s+/)); let c = 0; const H = rows.length, W = rows[0].length; const at = (x, y) => rows[y]?.[x]; let edges = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = at(x, y); for (const b of [at(x + 1, y), at(x, y + 1)]) if (b && b !== a) edges++ } 
  const seen = new Set(); let regions = 0, single = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = x + ',' + y; if (seen.has(k)) continue; regions++; const q = [[x, y]]; seen.add(k); let n = 0; while (q.length) { const [a, b] = q.pop(); n++; for (const [c, d] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) if (at(c, d) === at(a, b) && !seen.has(c + ',' + d)) { seen.add(c + ',' + d); q.push([c, d]) } } if (n === 1) single++ }
  return { area: W * H, edges, regions, single } }
if (isMainThread && process.argv[1]?.endsWith('forge.js')) {
  const n = +(args.threads || 4), out = args.out || 'out/forge/x.jsonl'; mkdirSync(dirname(out), { recursive: true }); const best = new Map(); let left = n
  for (let i = 0; i < n; i++) new Worker(new URL(import.meta.url), { workerData: { ...args, seed: +(args.seed || 1) * 1000 + i } }).on('message', m => { for (const x of m) { const k = x.sig; if (!best.has(k) || best.get(k).score < x.score) best.set(k, x) } }).on('error', e => console.error(e)).on('exit', () => { if (--left) return; const a = [...best.values()].sort((a, b) => b.score - a.score).slice(0, 40); writeFileSync(out, a.map(x => JSON.stringify(x)).join('\n') + '\n'); console.log(out, a.length, a.slice(0, 3).map(x => x.score.toFixed(1)).join(' ')) })
} else if (!isMainThread) {
  const a = workerData; let s = a.seed * 7919 + 13; const R = () => ((s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (s ^ s >>> 13) >>> 0) / 4294967296), I = n => Math.floor(R() * n), pick = v => v[I(v.length)]
  const need = (a.need || '').split(',').filter(Boolean), ban = (a.ban || '').split(',').filter(Boolean), [i0, i1] = (a.ice || '2-3').split('-').map(Number), [p0, p1] = (a.p || '4-9').split('-').map(Number), zmax = +(a.zmax ?? 1), terr = a.terr || 'SIW', w = +(a.w || 6), h = +(a.h || 5)
  const cell = () => { const t = pick([...terr]); if (t === 'W') return 'W-1'; if (t === 'I') return 'I0'; if (t === 'H') return 'H0'; return 'S' + (R() < .55 ? 0 : 1 + I(zmax)) }
  const rnd = () => { const T = Array.from({ length: h }, () => Array.from({ length: w }, cell)); T[I(h)][I(w)] = 'G' + (R() < .7 ? 0 : I(zmax + 1)); const L = { T, ice: [], start: [I(w), I(h), 0] }; const n = i0 + I(i1 - i0 + 1); for (let k = 0; k < n; k++) L.ice.push([I(w), I(h), 0]); return L }
  const fin = L => { const z = (x, y) => +L.T[h - 1 - y][x].slice(1); const ice = [], S = new Set(); for (const [x, y] of L.ice) { let q = z(x, y); while (S.has(x + ',' + y + ',' + q)) q++; if (q > zmax + 1) return null; if (L.T[h - 1 - y][x][0] === 'G') return null; S.add(x + ',' + y + ',' + q); ice.push([x, y, q]) } const [x, y] = L.start; let q = z(x, y); while (S.has(x + ',' + y + ',' + q)) q++; return { terrain: L.T.map(r => r.join(' ')), ice, start: [x, y, q] } }
  const mut = L => { const M = { T: L.T.map(r => [...r]), ice: L.ice.map(c => [...c]), start: [...L.start] }; const k = 1 + (R() < .35) + (R() < .1); for (let i = 0; i < k; i++) { const r = R(); if (r < .5) { const y = I(h), x = I(w); if (M.T[y][x][0] !== 'G') M.T[y][x] = cell() } else if (r < .58) { const y = I(h), x = I(w), y2 = I(h), x2 = I(w); [M.T[y][x], M.T[y2][x2]] = [M.T[y2][x2], M.T[y][x]] } else if (r < .62) { let g; M.T.forEach((q, y) => q.forEach((c, x) => { if (c[0] === 'G') g = [x, y] })); M.T[g[1]][g[0]] = 'S0'; M.T[I(h)][I(w)] = 'G' + (R() < .7 ? 0 : I(zmax + 1)) } else if (r < .82) { const c = pick(M.ice); if (R() < .6) { const d = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]); c[0] = Math.max(0, Math.min(w - 1, c[0] + d[0])); c[1] = Math.max(0, Math.min(h - 1, c[1] + d[1])) } else { c[0] = I(w); c[1] = I(h) } } else if (r < .87 && M.ice.length < i1) M.ice.push([I(w), I(h), 0]); else if (r < .92 && M.ice.length > i0) M.ice.splice(I(M.ice.length), 1); else { M.start[0] = I(w); M.start[1] = I(h) } } return M }
  const memo = new Map()
  const score = L => { const f = fin(L); if (!f) return null; const key = JSON.stringify(f); if (memo.has(key)) return memo.get(key); let v = null; try { const r = analyse(f, 40000); if (r) { const c = clutter(f); let q = 0; for (const k of need) q += r.solvableWithout[k] ? -14 : 6; for (const k of ban) if (!r.solvableWithout[k]) q -= 20; q += r.bits * 5.2 + r.tight * 1.2; q -= r.runs < p0 ? (p0 - r.runs) * 8 : 0; q -= r.runs > p1 ? (r.runs - p1) * 9 : 0; q -= Math.max(0, r.pushes - r.runs) * 1.1; q -= Math.max(0, r.steps - 16) * .30; q -= c.edges * (+a.clean || .8) + Math.max(0, c.regions - 3) * 2.2 + f.ice.length * 2.0; q -= Math.max(0, r.steps - 14 - r.pushes * 5) * .35; q -= Math.max(0, r.states - 6000) / 3000; q -= (r.eventOrders - 1) * .5; v = { score: q, level: f, r } } } catch (e) { } if (memo.size > 60000) memo.clear(); memo.set(key, v); return v }
  const end = Date.now() + (+a.sec || 60) * 1000, keep = new Map()
  const load = a.from ? JSON.parse(readFileSync(a.from, 'utf8')) : null
  while (Date.now() < end) {
    let L = load ? { T: load.terrain.map(r => r.split(/\s+/)), ice: load.ice.map(c => [...c]), start: [...load.start] } : rnd(), S = score(L), tries = 0; while (!S && Date.now() < end) { L = load ? mut(L) : rnd(); S = score(L); if (++tries > 3000) break } if (!S) continue
    const T0 = 7, t0 = Date.now(), span = Math.min((+a.span || 14) * 1000, end - t0); let top = S
    while (Date.now() - t0 < span) { const T = T0 * Math.pow(.04, (Date.now() - t0) / span); const M = mut(L), Q = score(M); if (Q && (Q.score >= S.score || R() < Math.exp((Q.score - S.score) / T))) { L = M; S = Q; if (Q.score > top.score) top = Q } }
    const r = top.r, sig = r.path + '|' + top.level.ice.length; keep.set(sig, { score: top.score, sig, ...top.level, sol: r.path, pushes: r.pushes, runs: r.runs, bits: +r.bits.toFixed(2), detail: r.detail.join(' '), states: r.states, ev: r.events, without: Object.keys(r.solvableWithout).filter(k => !r.solvableWithout[k]).join() })
  }
  parentPort.postMessage([...keep.values()])
}
