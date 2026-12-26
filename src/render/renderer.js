// Plate renderer: a path-traced still per level, relit every frame, with ray-traced ice and lantern on top.
import { VERT, SCENE, ICE, COPY, TAA, STEAM, DOWN, UP, POINTV, POINTF, FINAL } from './shaders.js'
const NC = 24, BLOOM = 6, TPX = 96, OS = +(new URLSearchParams(globalThis.location?.search || '').get('os') || 0)
const TYPE = { S: 1, R: 1, H: 1, I: 2, W: 3, G: 4, V: 0 }
export async function createRenderer(canvas, { scale = 1, base = './plates/' } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: /[?&](manual|shot)=/.test(globalThis.location?.search || '') })
  if (!gl) throw Error('WebGL2 が使えません')
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw Error('HDR の描画先が使えません')
  gl.getExtension('OES_texture_float_linear')
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o }
  const progs = []
  const prog = (v, f) => { const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, v), b = sh(gl.FRAGMENT_SHADER, f); gl.attachShader(p, a); gl.attachShader(p, b); gl.bindAttribLocation(p, 0, v === POINTV ? 'p' : 'a'); gl.bindAttribLocation(p, 1, 'a'); if (v !== POINTV) gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); const o = { p, u: null, check() { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error((gl.getShaderInfoLog(a) || '') + (gl.getShaderInfoLog(b) || '') + gl.getProgramInfoLog(p)) } }; o.loc = n => { o.u ??= {}; return o.u[n] === undefined ? (o.u[n] = gl.getUniformLocation(p, n)) : o.u[n] }; progs.push(o); return o }
  const P = { scene: prog(VERT, SCENE), ice: prog(VERT, ICE), copy: prog(VERT, COPY), taa: prog(VERT, TAA), steam: prog(VERT, STEAM), down: prog(VERT, DOWN), up: prog(VERT, UP), pt: prog(POINTV, POINTF), fin: prog(VERT, FINAL) }
  progs.forEach(p => p.check())
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const pvao = gl.createVertexArray(), pb = gl.createBuffer(); gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16)
  const F = gl.LINEAR, N = gl.NEAREST, M = gl.LINEAR_MIPMAP_LINEAR
  function tex(min, mag, wrap) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t }
  // tiling 3D noise: r,g smooth at two scales, b fine cells, a spare
  const n3 = gl.createTexture()
  { const S = 48, d = new Uint8Array(S * S * S * 4); let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    const lat = (n) => { const a = new Float32Array(n * n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); const f = t => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - X), v = f(y - Y), w = f(z - Z); const g = (i, j, k) => a[((X + i) % n) + n * (((Y + j) % n) + n * ((Z + k) % n))]; const l = (p, q, t) => p + (q - p) * t; return l(l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v), l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v), w) } }
    const o = []; for (let c = 0; c < 4; c++) o.push([lat(4 + c), lat(8 + 2 * c), lat(16)])
    const fr = [[4, 8, 16], [5, 10, 16], [6, 12, 16], [7, 14, 16]]
    let i = 0; for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 4; c++) { let v = 0, a = c === 2 ? .3 : .57, t = 0; for (let k = 0; k < 3; k++) { const n = fr[c][k]; v += a * o[c][k](x / S * n, y / S * n, z / S * n); t += a; a *= c === 2 ? 1.5 : .5 } v /= t; d[i++] = Math.max(0, Math.min(255, ((v - .5) * 1.75 + .5) * 255)) }
    gl.bindTexture(gl.TEXTURE_3D, n3); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, S, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_3D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, F], [gl.TEXTURE_MAG_FILTER, F], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_3D, k, v) }
  const cache = new Map(); let cur = null, W = 0, H = 0, CW = 1, CH = 1, rt = null, crop = [0, 0, 1, 1]
  async function img(url) { const r = await fetch(url); if (!r.ok) throw Error('読み込めません: ' + url); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' }) }
  async function load(id, level) {
    const d = base + id + '/', meta = await (await fetch(d + 'meta.json')).json()
    const names = ['sky', 'sun', 'fire', 'alb', 'nor', 'dep', 'env_sky', 'env_sun'], im = await Promise.all(names.map(n => img(d + n + '.webp').catch(e => { if (n === 'fire') return null; throw e })))
    const T = {}; names.forEach((n, i) => { const b = im[i]; const env = n.startsWith('env'), mip = env || n === 'sun'; T[n] = tex(mip ? M : F, F, env ? gl.REPEAT : 0)
      if (!b) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return }
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      if (n === 'dep') { const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); x.drawImage(b, 0, 0); const q = x.getImageData(0, 0, b.width, b.height).data, f = new Float32Array(b.width * b.height); for (let k = 0; k < f.length; k++) f[k] = (q[k * 4] * 256 + q[k * 4 + 1]) / 65535; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, N); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, N); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, b.width, b.height, 0, gl.RED, gl.FLOAT, f); T.w = b.width; T.h = b.height }
      else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, b); if (mip) gl.generateMipmap(gl.TEXTURE_2D) }
      b.close() })
    const rows = level.terrain.map(r => r.trim().split(/\s+/)).reverse(), bw = rows[0].length, bh = rows.length, bd = new Uint8Array(bw * bh * 4); let fp = [0, 0, -99]; const hot = []
    rows.forEach((r, y) => r.forEach((c, x) => { const i = (y * bw + x) * 4; bd[i] = TYPE[c[0]]; bd[i + 1] = c[0] === 'V' ? 0 : +c.slice(1) + 8; bd[i + 2] = c[0] === 'H' ? 255 : 0; bd[i + 3] = 255; if (c[0] === 'H') hot.push(x + .5, y + .5, +c.slice(1)); if (c[0] === 'G') fp = [x + .5, y + .5, +c.slice(1) + .5] }))
    T.board = tex(N, N); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, bd)
    const tc = document.createElement('canvas'); tc.width = bw * TPX; tc.height = bh * TPX; T.trail = tex(F, F); const cx = tc.getContext('2d', { willReadFrequently: false })
    const L = level.look || {}, r = Math.PI / 180, el = (L.sunEl ?? 13) * r, az = (L.sunAz ?? -58) * r
    const g = { exposure: 1.45, sky: .20, sun: 3, fire: 1, lamp: 1, ...(L.gain || {}) }
    return { sunT: L.sunColor || [1, .73, .47], id, T, meta, bw, bh, fp, hot, tc, cx, key: null, g, sun: [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)] }
  }
  function free(p) { Object.values(p.T).forEach(t => t instanceof WebGLTexture && gl.deleteTexture(t)) }
  function target(w, h, mip) { const t = tex(mip ? M : F, F); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); if (mip) gl.generateMipmap(gl.TEXTURE_2D); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h } }
  const CROSS = .42; let cross = 0   // seconds left of the dissolve from one viewpoint to the other
  let still = 0, fresh = true, sig = '', frame = 0, JX = 0, JY = 0
  // a window wider than the plate shows a strip of it: the strip has to hold the whole board, or the sides are left dark
  function wide(pa, wa) {
    const c = cur.meta.cam, ty = Math.tan(c.fovy / 2), dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; let lo = 1, hi = 0
    for (let y = 0; y < cur.bh; y++) for (let x = 0; x < cur.bw; x++) { const t = cur.top?.[y * cur.bw + x] ?? 0; if (t < -9) continue; for (const [a, b, z] of [[0, 0, t], [1, 0, t], [0, 1, t], [1, 1, t], [.5, .5, t + .7]]) { const d = [x + a - c.pos[0], y + b - c.pos[1], z - c.pos[2]], v = .5 + .5 * dt(d, c.up) / (dt(d, c.fwd) * ty); lo = Math.min(lo, v); hi = Math.max(hi, v) } }
    lo = Math.max(0, lo - .02); hi = Math.min(1, hi + .015); const h = Math.min(1, Math.max(pa / wa, hi - lo)), k = h * wa / pa; return [(1 - k) / 2, Math.min(1 - h, Math.max(0, (lo + hi - h) / 2)), k, h]
  }
  function resize() {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2), r = canvas.getBoundingClientRect(); CW = Math.max(1, r.width); CH = Math.max(1, r.height); const cost = scale < 1 ? Math.min(1, Math.sqrt(5.2e6 / (CW * CH * dpr * dpr))) : 1, q = dpr * Math.max(scale, .75) * cost   // a full screen must not cost more than a large window
    canvas.width = Math.round(CW * q); canvas.height = Math.round(CH * q)
    if (!cur) return
    const pa = cur.T.w / cur.T.h, wa = CW / CH; crop = wa > pa ? wide(pa, wa) : (k => [(1 - k) / 2, (1 - k * pa / wa) / 2, k, k * pa / wa])(Math.max(wa / pa, .76))
    // internal resolution follows the visible part of the plate, never finer than the plate itself
    let s = OS || Math.min(1, CW * dpr * scale * cost / (crop[2] * cur.T.w), scale < 1 ? Math.sqrt(2.2e6 / (cur.T.w * cur.T.h * Math.min(1, crop[2] + .08) * Math.min(1, crop[3] + .08))) : 1); const w = Math.max(320, Math.round(cur.T.w * s)), h = Math.max(200, Math.round(cur.T.h * s))
    if (w !== W || h !== H) { const had = rt; W = w; H = h; const sc = target(W, H, true), im = target(W, H), hi = target(W, H), hj = target(W, H), bl = []; still = 0; fresh = true; let a = W >> 1, b = H >> 1; for (let i = 0; i < BLOOM; i++) { bl.push(target(Math.max(a, 2), Math.max(b, 2))); a >>= 1; b >>= 1 } rt = { sc, im, hi, hj, bl, all: [sc, im, hi, hj, ...bl] }
      if (had) { if (cross > 0) { gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, hi.f); gl.viewport(0, 0, W, H); gl.useProgram(P.copy.p); bind(P.copy, 't', had.hi.t); tri(); fresh = false } for (const x of had.all) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f) } } }
  }
  const KEEP = 3
  function trim(keep) { for (const [k, v] of [...cache]) { if (cache.size <= KEEP) break; if (k === keep || k === cur?.id) continue; cache.delete(k); v.then(free, () => {}) } }
  async function loadPlate(id, level, blend) {
    let p = cache.get(id); if (!p) { p = load(id, level); cache.set(id, p); p.catch(() => cache.delete(id)) }
    p = await p; cur = p; lastBall = lastP = null; cache.delete(id); cache.set(id, Promise.resolve(p)); trim(id); cross = blend && rt ? CROSS : 0; W = 0; resize(); return p
  }
  const preload = (id, level) => { if (!cache.has(id)) { const p = load(id, level); cache.set(id, p); p.catch(() => cache.delete(id)); trim(id); return p } return cache.get(id) }
  // half-cell strokes [x,y,z,dir,1]: a rolled groove with soft shoulders; dir+4: a whole-cell scrape left by a block
  const SINK = .027 // the sheet of lake ice lies this much under the level of the board: blocks and lantern rest on it, and settle into snow
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]
  function drawTrail(trail, f) {
    const n = trail.length, b = f.ball.p, live = []; let key = n + ''
    for (let i = 0; i < n; i += 5) { const d = trail[i + 3], x = trail[i], y = trail[i + 1]; let len = d > 3 ? 1 : .5; const dx = DX[d & 3], dy = DY[d & 3]
      if (i >= n - 60) { const mv = d > 3 ? f.cubes.map(c => [c.p[0] + .5, c.p[1] + .5, c.p[2]]) : [[b[0], b[1], b[2] - f.ball.r]]
        for (const c of mv) if (Math.abs(c[2] - trail[i + 2]) < .4) { const s = (c[0] - x) * dx + (c[1] - y) * dy, lat = Math.abs((c[0] - x) * dy) + Math.abs((c[1] - y) * dx); if (lat < .05 && s >= 0 && s < len) { len = s; key += ',' + i + ':' + s.toFixed(3) } } }
      live.push([x, y, x + dx * len, y + dy * len, d > 3, trail[i + 2]]) }
    if (n) key += '|' + trail[n - 5] + trail[n - 4] + trail[n - 2]
    if (key === cur.key) return; cur.key = key; const { cx, tc } = cur, S = TPX, Y = y => tc.height - y * S; cx.globalAlpha = 1; cx.fillStyle = 'rgb(128,128,128)'; cx.fillRect(0, 0, tc.width, tc.height)
    // the ball's half-cell strokes are joined into runs; corners round off inside the cell and the line wanders a little, as a rolled ball does
    const J = (x, y) => { const h = Math.sin(x * 12.9 + y * 78.2) * 43758.5, k = Math.sin(x * 39.3 + y * 11.1) * 24634.6; return [x + (h - Math.floor(h) - .5) * .15, y + (k - Math.floor(k) - .5) * .15] }
    const runs = []; let run = null; for (const q of live) { if (q[4]) continue; const l = run && run.at(-1); if (!l || Math.abs(l[0] - q[0]) + Math.abs(l[1] - q[1]) > 1e-3 || run.z !== q[5]) { run = [[q[0], q[1]]]; run.z = q[5]; runs.push(run) } run.push([q[2], q[3]]) }
    const path = new Path2D(); for (const r of runs) { const P = r.map(([x, y]) => J(x, y)); path.moveTo(P[0][0] * S, Y(P[0][1])); for (let i = 1; i < P.length; i++) { const c = P[i]; path.lineTo(c[0] * S, Y(c[1])) } }
    const line = (w, c, al) => { cx.lineWidth = w * S; cx.strokeStyle = `rgb(${c},${c},${c})`; cx.globalAlpha = al; cx.stroke(path) }
    cx.lineCap = 'square'; for (const [w, c, al] of [[1.02, 129, .3], [.97, 127, .35], [.90, 124, .35], [.80, 121, .35], [.68, 119, .3]]) for (const q of live) { if (!q[4]) continue; cx.globalAlpha = al; cx.fillStyle = `rgb(${c},${c},${c})`; const x0 = Math.min(q[0], q[2]) - w / 2, x1 = Math.max(q[0], q[2]) + w / 2, y0 = Math.min(q[1], q[3]) - w / 2, y1 = Math.max(q[1], q[3]) + w / 2; cx.beginPath(); cx.roundRect(x0 * S, Y(y1), (x1 - x0) * S, (y1 - y0) * S, .16 * S); cx.fill() }
    cx.lineCap = cx.lineJoin = 'round'; for (const [w, c, al] of [[.32, 130, .5], [.29, 135, .5], [.262, 135, .6], [.235, 127, .7], [.21, 116, .7], [.18, 105, .7], [.145, 95, .7], [.10, 88, .7], [.05, 85, .6]]) line(w, c, al)
    // no wheel presses evenly: the depth wanders, the shoulders crumble in places
    for (const r of runs) for (let i = 1; i < r.length; i++) for (let k = 0; k < 3; k++) { const h = Math.abs(Math.sin(r[i][0] * 47.1 + r[i][1] * 91.7 + k * 17.3) * 43758.5) % 1, g = Math.abs(Math.sin(r[i][0] * 13.7 + r[i][1] * 31.9 + k * 5.1) * 24634.6) % 1, u = (k + g) / 3, a = J(...r[i - 1]), b = J(...r[i]), X = (a[0] + (b[0] - a[0]) * u) * S, Yy = Y(a[1] + (b[1] - a[1]) * u), R = (.05 + .07 * g) * S; const gr = cx.createRadialGradient(X, Yy, 0, X, Yy, R), v = h > .5 ? 108 : 80; gr.addColorStop(0, `rgba(${v},${v},${v},.42)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); cx.fillStyle = gr; cx.fillRect(X - R, Yy - R, 2 * R, 2 * R)
      const sd = h > .5 ? 1 : -1, nx = -(b[1] - a[1]), ny = b[0] - a[0], nl = Math.hypot(nx, ny) || 1, ex = X + nx / nl * sd * .135 * S, ey = Yy - ny / nl * sd * .135 * S, q = (.03 + .045 * h) * S, g2 = cx.createRadialGradient(ex, ey, 0, ex, ey, q), w = g > .45 ? 128 : 140; g2.addColorStop(0, `rgba(${w},${w},${w},.8)`); g2.addColorStop(1, `rgba(${w},${w},${w},0)`); cx.fillStyle = g2; cx.fillRect(ex - q, ey - q, 2 * q, 2 * q) }
    cx.globalAlpha = 1
  }
  const m3 = q => { const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)] }
  // a bond lets go over the first half of a melt, so the ice that stays never changes from one frame to the next
  const bond = (all, q, k) => { const a = k >> 1, s = k & 1 ? -1 : 1, o = all.find(c => c !== q && c.p.every((x, i) => Math.abs(x - q.p[i] - (i === a ? s : 0)) < .3)), m = Math.min(1, Math.max(q.m || 0, o?.m || 0) / .45); return 1 - m * m * (3 - 2 * m) }
  function common(p, f) {
    const c = cur.meta.cam, s = cur.meta.scale, g = cur.g, u = p.loc; gl.useProgram(p.p)
    const ty = Math.tan(c.fovy / 2); gl.uniform3fv(u('camPos'), c.pos); gl.uniform3fv(u('camR'), c.right); gl.uniform3fv(u('camU'), c.up); gl.uniform3fv(u('camF'), c.fwd); gl.uniform2f(u('tanF'), ty * c.aspect, ty); gl.uniform2f(u('plateRes'), cur.T.w, cur.T.h); gl.uniform2f(u('nearFar'), cur.meta.near, cur.meta.far)
    const t = f.t % 1000, fl = 1 + .055 * Math.sin(t * 11.3) + .04 * Math.sin(t * 17.9 + 1.3) + .03 * Math.sin(t * 5.1 + .4) + .02 * Math.sin(t * 31.7)
    gl.uniform1f(u('time'), t); gl.uniform3f(u('ball'), f.ball.p[0], f.ball.p[1], f.ball.p[2] - SINK); gl.uniformMatrix3fv(u('ballM'), false, m3(f.ball.q)); gl.uniform1f(u('ballR'), f.ball.r || .31); gl.uniform1f(u('lamp'), f.lamp * fl * (1 - .8 * Math.min(1, f.fire))); gl.uniform1f(u('fire'), f.fire); gl.uniform1f(u('ember'), Math.max(0, 1 - f.fire * 3)); gl.uniform3fv(u('fireP'), cur.fp)
    const n = Math.min(NC, f.cubes.length), A = new Float32Array(NC * 4), B = new Float32Array(NC * 4), C = new Float32Array(NC * 3), D = new Float32Array(NC * 3), E0 = new Float32Array(NC * 3), E1 = new Float32Array(NC * 3)
    for (let i = 0; i < n; i++) { const q = f.cubes[i]; A.set([q.p[0], q.p[1], q.p[2] - SINK, q.g], i * 4); B.set([q.nb, q.m || 0, q.seed ?? (((q.id ?? i) * .37 + .13 + frostOf(cur.id)) % 1), 0], i * 4); C.set(q.fr.slice(0, 3), i * 3); D.set(q.fr.slice(3, 6), i * 3); for (let k = 0; k < 6; k++) if (q.nb >> k & 1) (k < 3 ? E0 : E1)[i * 3 + k % 3] = bond(f.cubes, q, k) }
    gl.uniform2f(u('jitO'), JX, JY); gl.uniform1f(u('frK'), (frame * .61803) % 1); gl.uniform1f(u('rollK'), rollK);
    gl.uniform1i(u('nc'), n); gl.uniform4fv(u('cubeP'), A); gl.uniform4fv(u('cubeA'), B); gl.uniform3fv(u('cubeF0'), C); gl.uniform3fv(u('cubeF1'), D); gl.uniform3fv(u('cubeB0'), E0); gl.uniform3fv(u('cubeB1'), E1)
    gl.uniform3fv(u('sunD'), cur.sun); gl.uniform3fv(u('sunT'), cur.sunT); gl.uniform3fv(u('amb'), cur.meta.amb); gl.uniform3fv(u('low'), cur.meta.low); gl.uniform3f(u('gain'), g.sky, g.sun, g.fire * .17); const lc = .62 * g.lamp; gl.uniform3f(u('lampC'), lc, lc * .47, lc * .15); gl.uniform2f(u('board'), cur.bw, cur.bh); gl.uniform1f(u('gridK'), f.grid || 0); gl.uniform1f(u('dof'), cur.id === 'title' ? 1 : 0); const rp = new Float32Array(16); (f.rip || []).slice(-4).forEach((q, i) => rp.set(q, i * 4)); gl.uniform4fv(u('rip'), rp)
    gl.uniform4f(u('envScale'), s.env_sky, s.env_sun, 0, 0); gl.uniform3f(u('pScale'), s.sky, s.sun, s.fire || 0)
    const T = cur.T; [['tSky', T.sky], ['tSun', T.sun], ['tFire', T.fire], ['tAlb', T.alb], ['tNor', T.nor], ['tDep', T.dep], ['tBoard', T.board], ['tTrail', T.trail], ['tScene', rt.sc.t], ['tEnvS', T.env_sky], ['tEnvU', T.env_sun]].forEach(([k, x], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, p === P.scene && k === 'tScene' ? null : x); gl.uniform1i(u(k), i) }); gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_3D, n3); gl.uniform1i(u('tN3'), 12)
  }
  const bind = (p, name, t, i = 0) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.loc(name), i) }
  const tri = () => { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  // falling snow lives in the renderer: a fixed volume that wraps around the board
  const NS = 420, fl = Array.from({ length: NS }, (_, i) => ({ a: Math.random(), b: Math.random(), c: Math.random(), s: .010 + .014 * Math.random() ** 2, w: Math.random() * 6.28, v: .45 + .4 * Math.random() }))
  // while nothing moves, frames taken a fraction of a pixel apart are averaged: edges seen through the ice settle like a photograph
  const hal = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }
  const frostOf = id => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 9973; return h * .61803 % 1 }   // every board's ice wears its own rime
  let lastBall = null, lastP = null, rollK = 0
  function ballMove(f) { const c = cur.meta.cam, v = f.ball.p.map((x, i) => x - c.pos[i]), dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], z = dt(v, c.fwd), ty = Math.tan(c.fovy / 2), p = [.5 + .5 * dt(v, c.right) / (z * ty * c.aspect), .5 + .5 * dt(v, c.up) / (z * ty)], q = lastBall || p; ballS4 = [p[0], p[1], 1.02 * .5 * (f.ball.r || .31) / (z * ty), c.aspect]; lastBall = p; return [p[0], p[1], p[0] - q[0], p[1] - q[1]] }
  let ballS4 = [0, 0, 0, 1], cropKey = ''
  function draw(f) {
    if (!cur || !rt) return
    const sg = [...f.ball.p, ...f.ball.q, f.lamp, f.fire, f.grid || 0, f.tilt?.a || 0, ...f.cubes.flatMap(q => [...q.p, q.m || 0, q.g, q.nb])].map(v => Math.round(v * 2000)).join(); still = sg === sig ? still + 1 : 0; sig = sg; frame++
    const lively = f.fire > .02 || f.cubes.some(q => q.m > 0) || (f.rip || []).some(q => q[3] > 0 && q[3] < 2.8), turning = cross > 0, calm = still > 6 && !lively && !turning
    if (turning) cross -= f.dt || .016
    { const ck = crop.join(); if (ck !== cropKey) { cropKey = ck; if (!turning) fresh = true } }
    const mixK = fresh ? 1 : turning ? Math.min(1, .10 + .5 * (1 - Math.max(0, cross) / CROSS) ** 2) : calm ? .09 : .12, jx = (hal(frame % 16 + 1, 2) - .5) / W, jy = (hal(frame % 16 + 1, 3) - .5) / H
    JX = jx; JY = jy; { const b = f.ball.p, d = lastP ? Math.hypot(b[0] - lastP[0], b[1] - lastP[1]) : 0, h = f.dt || 0; lastP = [b[0], b[1]]; if (h) rollK += (Math.min(1, d < 1 ? d / h / 4.5 : 0) - rollK) * (1 - Math.exp(-h * 16)) } drawTrail(f.trail || [], f); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cur.T.trail); if (cur.up !== cur.key) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, cur.tc); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); cur.up = cur.key }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
    // only what the window shows is drawn, plus a margin for what the ice bends into view
    const x0 = Math.max(0, Math.floor((crop[0] - .04) * W)), y0 = Math.max(0, Math.floor((crop[1] - .04) * H)); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, Math.min(W, Math.ceil((crop[0] + crop[2] + .04) * W)) - x0, Math.min(H, Math.ceil((crop[1] + crop[3] + .04) * H)) - y0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.sc.f); gl.viewport(0, 0, W, H); common(P.scene, f); tri()
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, rt.sc.t); gl.generateMipmap(gl.TEXTURE_2D)
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.im.f); gl.useProgram(P.copy.p); bind(P.copy, 't', rt.sc.t); tri()
    if (f.cubes.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); common(P.ice, f); { const q = f.tilt, m = q && q.a ? f.cubes.filter(c => q.ids.has(c.id)) : [], g = m.length ? m[0].g : -1, all = f.cubes.filter(c => c.g === g), k = all.length || 1, C = [0, 1, 2].map(i => all.reduce((s, c) => s + c.p[i] + .5, 0) / k); C[2] -= SINK; gl.uniform4f(P.ice.loc('tiltR'), g, q ? -q.d[1] : 0, q ? q.d[0] : 0, q ? q.a : 0); gl.uniform3fv(P.ice.loc('tiltC'), C) } tri() }
    if (cur.hot.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); common(P.steam, f); { const n = cur.hot.length / 3, b = cur.hotB ??= new Float32Array(12), h = f.dt || 0; for (let i = 0; i < Math.min(n, 12); i++) { const q = f.cubes.find(c => c.m > 0 && Math.hypot(c.p[0] + .5 - cur.hot[i * 3], c.p[1] + .5 - cur.hot[i * 3 + 1]) < .3), to = q ? Math.min(1, q.m * 2) : 0; b[i] += (to - b[i]) * (1 - Math.exp(-h / (to > b[i] ? .12 : 1.1))) } gl.uniform1fv(P.steam.loc('hotB'), b) } gl.uniform1i(P.steam.loc('nh'), Math.min(12, cur.hot.length / 3)); gl.uniform3fv(P.steam.loc('hot'), cur.hot.slice(0, 36)); tri() }
    // snowfall and dust
    const g = cur.g, sn = g.snow ?? .5, pts = []; const t = f.t, wx = cur.bw + 10, wy = cur.bh + 10
    for (let i = 0; i < NS * sn; i++) { const q = fl[i], z = 5.5 - ((t * q.v + q.c * 6.5) % 6.5), x = ((q.a * wx + t * .22 + Math.sin(t * .7 + q.w) * .22) % wx) - 5, y = ((q.b * wy + Math.cos(t * .6 + q.w * 2) * .2 + wy) % wy) - 5; pts.push(x, y, z, q.s, .62 * Math.min(1, z + 1)) }
    for (const d of f.dust || []) { const k = Math.max(0, 1 - d.age / d.life); pts.push(d.p[0], d.p[1], d.p[2], d.size, Math.min(1, k * (d.drop ? 1.5 : .75))) }
    gl.disable(gl.BLEND)
    { const o = rt.hj; rt.hj = rt.hi; rt.hi = o; const u = P.taa.loc; gl.bindFramebuffer(gl.FRAMEBUFFER, o.f); gl.viewport(0, 0, W, H); gl.useProgram(P.taa.p); bind(P.taa, 't', rt.im.t, 0); bind(P.taa, 'h', rt.hj.t, 1); gl.uniform1f(u('k'), mixK); gl.uniform1f(u('hold'), calm || turning ? 1 : 0); gl.uniform4f(u('mv'), ...ballMove(f)); gl.uniform1f(u('asp'), W / H); gl.uniform1f(u('br'), ballS4[2]); tri(); fresh = false } gl.disable(gl.SCISSOR_TEST)
    let src = rt.hi; gl.useProgram(P.down.p); rt.bl.forEach((b, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); bind(P.down, 't', src.t); gl.uniform2f(P.down.loc('px'), 1 / src.w, 1 / src.h); gl.uniform1f(P.down.loc('first'), i ? 0 : 1); tri(); src = b })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(P.up.p); for (let i = BLOOM - 1; i > 0; i--) { const a = rt.bl[i], b = rt.bl[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); bind(P.up, 't', a.t); gl.uniform2f(P.up.loc('px'), 1 / a.w, 1 / a.h); gl.uniform1f(P.up.loc('k'), .85); tri() } gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); const p = P.fin; gl.useProgram(p.p); bind(p, 't', rt.hi.t, 0); bind(p, 'bl', rt.bl[0].t, 1); gl.uniform2f(p.loc('px'), 1 / W, 1 / H); gl.uniform1f(p.loc('time'), f.t % 100); gl.uniform1f(p.loc('fade'), f.fade ?? 1); gl.uniform1f(p.loc('expo'), cur.g.exposure); { const c = cur.meta.cam, v = f.ball.p.map((x, i) => x - c.pos[i]), dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], z = dt(v, c.fwd), ty = Math.tan(c.fovy / 2); gl.uniform4f(p.loc('ballS'), .5 + .5 * dt(v, c.right) / (z * ty * c.aspect), .5 + .5 * dt(v, c.up) / (z * ty), .98 * .5 * (f.ball.r || .31) / (z * ty), c.aspect) } const sk = f.shake || [0, 0]; gl.uniform4f(p.loc('crop'), crop[0] + sk[0] / CW, crop[1] + sk[1] / CH, crop[2], crop[3]); tri()
    if (pts.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(P.pt.p); const c = cur.meta.cam, ty = Math.tan(c.fovy / 2), u = P.pt.loc; gl.uniform3fv(u('camPos'), c.pos); gl.uniform3fv(u('camR'), c.right); gl.uniform3fv(u('camU'), c.up); gl.uniform3fv(u('camF'), c.fwd); gl.uniform2f(u('tanF'), ty * c.aspect, ty); gl.uniform1f(u('H'), canvas.height / crop[3]); gl.uniform4f(u('crop'), ...crop); const w = cur.g.flake || [.80, .86, .95], fd = f.fade ?? 1; gl.uniform3f(u('colr'), w[0] * fd, w[1] * fd, w[2] * fd); bind(P.pt, 'tScene', rt.sc.t); gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); gl.drawArrays(gl.POINTS, 0, pts.length / 5)
      // embers over a lit bowl
      if (f.fire > .05) { const e = []; for (let i = 0; i < 46; i++) { const q = fl[i], life = 1.6 + 1.9 * q.a, u = ((t + q.c * 9) / life) % 1, sw = u * (1 + u); e.push(cur.fp[0] + Math.sin(q.w * 5) * .16 + Math.sin(t * 2.1 + q.w * 3) * .13 * sw + .32 * u * u, cur.fp[1] + Math.cos(q.w * 7) * .16 + Math.cos(t * 1.7 + q.w) * .11 * sw, cur.fp[2] - .2 + 3.1 * u * (1.15 - .3 * u) * (.6 + q.b * .6), .007 + .006 * q.b, Math.min(1, f.fire) * Math.min(1, u * 9) * (1 - u) ** 1.3 * (.75 + .25 * Math.sin(t * 13 + q.w * 9))) } gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.uniform3f(u('colr'), 1 * fd, .52 * fd, .16 * fd); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(e), gl.DYNAMIC_DRAW); gl.drawArrays(gl.POINTS, 0, e.length / 5) } }
    gl.disable(gl.BLEND)
  }
  function pick(px, py) { if (!cur) return null; const r = canvas.getBoundingClientRect(), u = crop[0] + (px - r.left) / CW * crop[2], v = crop[1] + (1 - (py - r.top) / CH) * crop[3], c = cur.meta.cam, ty = Math.tan(c.fovy / 2), a = (u * 2 - 1) * ty * c.aspect, b = (v * 2 - 1) * ty, d = [0, 1, 2].map(i => c.fwd[i] + c.right[i] * a + c.up[i] * b); const rows = cur.rows
    // nearest terrace top under the cursor, highest first
    for (let z = 4; z >= -1; z--) { const t = (z - c.pos[2]) / d[2]; if (t < 0) continue; const x = Math.floor(c.pos[0] + d[0] * t), y = Math.floor(c.pos[1] + d[1] * t); if (x < 0 || y < 0 || x >= cur.bw || y >= cur.bh) continue; if (cur.top[y * cur.bw + x] === z) return [x, y] } return null }
  const lp = async (id, level, blend) => { const p = await loadPlate(id, level, blend); const rows = level.terrain.map(r => r.trim().split(/\s+/)).reverse(); p.top = rows.flatMap(r => r.map(c => c[0] === 'V' ? -99 : +c.slice(1) + (c[0] === 'W' ? 1 : 0))); return p }
  return { loadPlate: lp, preload, resize, draw, pick, setScale(s) { scale = s; W = 0; resize() }, get info() { return { W, H, crop, plate: cur?.id, gl: gl.getParameter(gl.RENDERER) } }, finish() { gl.finish(); const b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b) }, gains: () => cur.g, _cur: () => cur }
}
