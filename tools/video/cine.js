// Track locations across programs so disabling TAA leaves bloom's k alone.
export function installHooks() {
  if (window.__cineHooks) return window.__cineHooks
  const hooks = { noHistory: false }, locations = new WeakMap(), history = new WeakSet()
  const proto = WebGL2RenderingContext.prototype, { getUniformLocation, uniform1f } = proto
  // Keep the original location object for the renderer's cache.
  proto.getUniformLocation = function (program, name) {
    const loc = getUniformLocation.call(this, program, name)
    if (loc) {
      locations.set(loc, { program, name })
      if (name === 'h') history.add(program)
    }
    return loc
  }
  // Resolve history membership at upload time, regardless of lookup order.
  proto.uniform1f = function (loc, value) {
    const info = hooks.noHistory && locations.get(loc)
    return uniform1f.call(this, loc, info?.name === 'k' && history.has(info.program) ? 1 : value)
  }
  window.__cineHooks = hooks
  return hooks
}

const rad = Math.PI / 180
// Compute a three-dimensional cross product.
function cross([x, y, z], [a, b, c]) {
  return [y * c - z * b, z * a - x * c, x * b - y * a]
}

// Normalize a direction, choosing a stable axis at a singularity.
function unit(v, fallback) {
  const n = Math.hypot(...v)
  if (n > 1e-10) return v.map(x => x / n)
  if (fallback) return fallback
  throw Error('Camera direction is undefined')
}

// Construct a Z-up camera with field of view and roll in degrees.
export function lookAt(pos, target, fovyDeg, aspect, roll = 0) {
  const fwd = unit(target.map((x, i) => x - pos[i]))
  const r = unit(cross(fwd, [0, 0, 1]), [1, 0, 0]), u = cross(r, fwd)
  const right = r.map((x, i) => x * Math.cos(roll * rad) + u[i] * Math.sin(roll * rad))
  return { pos, right, up: cross(right, fwd), fwd, fovy: fovyDeg * rad, aspect }
}

// Blend the view directions and rebuild the frame with logarithmic zoom.
export function mixCam(a, b, t) {
  if (t === 0 || t === 1) return { ...(t === 0 ? a : b) }
  // Interpolate scalar camera components.
  const mix = (x, y) => x + (y - x) * t
  // Interpolate a vector in world space.
  const vector = key => a[key].map((x, i) => mix(x, b[key][i]))
  // Measure the logarithmic half-height at unit depth.
  const zoom = c => Math.log(Math.tan(c.fovy / 2))
  const fwd = unit(vector('fwd'), a.up)
  let r = cross(fwd, vector('up'))
  if (Math.hypot(...r) < 1e-10) r = cross(fwd, Math.abs(fwd[2]) < .9 ? [0, 0, 1] : [0, 1, 0])
  const right = unit(r)
  return { pos: vector('pos'), fwd, right, up: cross(right, fwd),
    fovy: 2 * Math.atan(Math.exp(mix(zoom(a), zoom(b)))), aspect: mix(a.aspect, b.aspect) }
}

const names = ['sky', 'sun', 'fire', 'alb', 'nor', 'dep']
const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`
const full = head + `
// Cover the viewport with one triangle.
void main(){
  gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
}`
const mesh = head + `
uniform sampler2D dep;
uniform vec2 srcRange,nearFar,srcTan,dstTan;
uniform vec3 srcPos,dstPos;
uniform mat3 srcBasis,dstBasis;
uniform float edge;
out vec2 uv;
flat out float skirt;
const ivec2 X=ivec2(1,0),Y=ivec2(0,1);
const int corners[6]=int[6](0,1,2,2,1,3);

// Fetch reciprocal plane depth, extending the border by one texel.
float invZ(ivec2 p){
  float d=texelFetch(dep,clamp(p,ivec2(0),textureSize(dep,0)-1),0).r;
  return 1./mix(srcRange.x,srcRange.y,d);
}
// Test the slope and both changes of slope on this edge.
bool brokenEdge(ivec2 p,ivec2 stepDir,float a,float b){
  float slope=b-a,limit=edge*min(a,b);
  if(abs(slope)<=limit) return false;
  float left=a-invZ(p-stepDir),right=invZ(p+2*stepDir)-b;
  return max(abs(slope-left),abs(right-slope))>limit;
}
// Project a texel center and reserve the rear half of clip depth for skirts.
void main(){
  ivec2 size=textureSize(dep,0);
  int id=gl_VertexID/6,k=corners[gl_VertexID%6];
  ivec2 p=ivec2(id%(size.x-1),id/(size.x-1));
  vec4 d=vec4(invZ(p),invZ(p+X),invZ(p+Y),invZ(p+X+Y));
  bool cut=brokenEdge(p,X,d.x,d.y)||brokenEdge(p+Y,X,d.z,d.w)
        ||brokenEdge(p,Y,d.x,d.z)||brokenEdge(p+X,Y,d.y,d.w);
  skirt=cut?1.:0.;
  uv=(vec2(p+ivec2(k%2,k/2))+.5)/vec2(size);
  vec3 world=srcPos+srcBasis*vec3((2.*uv-1.)*srcTan,1.)/d[k];
  vec3 q=transpose(dstBasis)*(world-dstPos);
  float n=nearFar.x,f=nearFar.y,z=((f+n)*q.z-2.*f*n)/(f-n);
  gl_Position=vec4(q.xy/dstTan,.5*z+(skirt-.5)*q.z,q.z);
}`
const layers = `
uniform sampler2D sky,sun,fire,alb,nor;
layout(location=0) out vec4 oSky;
layout(location=1) out vec4 oSun;
layout(location=2) out vec4 oFire;
layout(location=3) out vec4 oAlb;
layout(location=4) out vec4 oNor;
`
const warp = head + layers + `
uniform vec2 nearFar;
in vec2 uv;
flat in float skirt;
layout(location=5) out vec4 info;
// Keep the original encoded channels and recover the interpolated plane depth.
void main(){
  float z=1./gl_FragCoord.w;
  if(z<nearFar.x||z>nearFar.y) discard;
  oSky=textureLod(sky,uv,0.);
  oSun=textureLod(sun,uv,0.);
  oFire=textureLod(fire,uv,0.);
  oAlb=textureLod(alb,uv,0.);
  oNor=textureLod(nor,uv,0.);
  info=vec4(z,skirt,1.,1.);
}`
const select = head + `
uniform sampler2D d0,d1,d2,d3;
uniform int count;
uniform vec4 weights;
out vec4 choice;
// Store the winning depth, skirt index, membership bits and weight sum.
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec3 d[4]=vec3[4](texelFetch(d0,p,0).xyz,texelFetch(d1,p,0).xyz,
                    texelFetch(d2,p,0).xyz,texelFetch(d3,p,0).xyz);
  float z=0.,back=0.;
  int winner=-1,mask=0;
  for(int i=0;i<count;i++){
    if(d[i].z==0.) continue;
    if(d[i].y==0.) z=z==0.?d[i].x:min(z,d[i].x);
    else if(d[i].x>back){ back=d[i].x; winner=i; }
  }
  float sum=0.;
  if(z>0.){
    winner=-1;
    for(int i=0;i<count;i++){
      if(d[i].z>0.&&d[i].y==0.&&abs(d[i].x-z)<.02*z){
        mask|=1<<i;
        sum+=weights[i];
      }
    }
  }else if(winner>=0){
    z=back;
    mask=1<<winner;
  }
  choice=vec4(z,float(winner),float(mask),sum);
}`
const combine = head + layers + `
uniform sampler2D choice;
uniform int index;
uniform float weight;
uniform vec3 scales;
// Add only visible contributions, using equal weights when their sum vanishes.
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec4 c=texelFetch(choice,p,0);
  if((int(c.z)&(1<<index))==0) discard;
  float w=c.w<1e-6?1.:weight/c.w;
  oSky=vec4(pow(texelFetch(sky,p,0).rgb,vec3(2.2))*scales.x,1.)*w;
  oSun=vec4(pow(texelFetch(sun,p,0).rgb,vec3(2.2))*scales.y,1.)*w;
  oFire=vec4(pow(texelFetch(fire,p,0).rgb,vec3(2.2))*scales.z,1.)*w;
  vec3 a=texelFetch(alb,p,0).rgb;
  oAlb=vec4(a*a,1.)*w;
  oNor=vec4(texelFetch(nor,p,0).rgb*2.-1.,1.)*w;
}`
const encode = head + layers + `
uniform sampler2D choice;
uniform vec3 scales;
uniform vec2 nearFar;
layout(location=5) out float depth;
// Restore the renderer's light encoding without clipping highlights.
vec4 light(vec3 rgb,float scale){
  return vec4(pow(rgb/max(scale,1e-12),vec3(1./2.2)),1.);
}
// Resolve the half-float sums while keeping depth at full precision.
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec4 s=texelFetch(sky,p,0);
  if(s.a==0.){
    oSky=vec4(vec3(.5),1.);
    oSun=oFire=vec4(0.,0.,0.,1.);
    oAlb=vec4(vec3(.9),1.);
    oNor=vec4(.5,.5,1.,1.);
    depth=1.;
    return;
  }
  oSky=light(s.rgb/s.a,scales.x);
  oSun=light(texelFetch(sun,p,0).rgb/s.a,scales.y);
  oFire=light(texelFetch(fire,p,0).rgb/s.a,scales.z);
  oAlb=vec4(sqrt(texelFetch(alb,p,0).rgb/s.a),1.);
  vec3 n=texelFetch(nor,p,0).rgb/s.a;
  n=length(n)>1e-6?normalize(n):vec3(0.,0.,1.);
  oNor=vec4(n*.5+.5,1.);
  depth=(texelFetch(choice,p,0).x-nearFar.x)/(nearFar.y-nearFar.x);
}`
const sampleFrame = head + `
uniform sampler2D image;
uniform float weight;
out vec4 color;
// Accumulate the canvas in approximately linear light.
void main(){
  color=vec4(pow(texelFetch(image,ivec2(gl_FragCoord.xy),0).rgb,vec3(2.2)),1.)*weight;
}`
const display = head + `
uniform sampler2D image;
uniform float total,frame;
out vec4 color;
// Hash pixel coordinates and frame number.
float noiseAt(vec3 v){
  vec3 q=fract(v*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
// Apply a triangular dither spanning one output code value.
void main(){
  vec3 p=vec3(gl_FragCoord.xy,frame);
  float d=(noiseAt(p)-noiseAt(p+17.))*(.5/255.);
  vec3 rgb=texelFetch(image,ivec2(p.xy),0).rgb;
  color=vec4(pow(rgb/max(total,1e-12),vec3(1./2.2))+d,1.);
}`

// Share the renderer's WebGL2 context and allocate a virtual plate.
export async function createCine(canvas, { width, height, edge = .012 }) {
  const gl = canvas.getContext('webgl2')
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw Error('WebGL2 with EXT_color_buffer_float required')
  gl.getExtension('EXT_float_blend') // Optional for RGBA16F only.
  const limit = Math.min(gl.getParameter(gl.MAX_COLOR_ATTACHMENTS), gl.getParameter(gl.MAX_DRAW_BUFFERS))
  if (limit < 6) throw Error(`Cine requires 6 MRT outputs, available: ${limit}`)
  const vao = gl.createVertexArray(), target = gl.TEXTURE_2D, half = gl.RGBA16F
  const zero = new Float32Array(4), one = new Float32Array([1])
  const saved = new WeakMap(), views = []
  let output, sums, selection, depthBuffer, samples, snapshot, total = 0, frame = 0

  // Establish the shared baseline without changing the renderer's vertex arrays.
  function reset() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.disable(gl.SCISSOR_TEST)
    gl.disable(gl.CULL_FACE)
    gl.depthMask(true)
    gl.colorMask(true, true, true, true)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindVertexArray(null)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  }

  // Isolate synchronous GPU work even when allocation or drawing fails.
  function run(fn) {
    reset()
    gl.bindVertexArray(vao)
    try {
      return fn()
    } finally {
      reset()
    }
  }

  // Compile one stage with source context for driver diagnostics.
  function shader(type, source, label) {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw Error(`${label}: ${gl.getShaderInfoLog(s)}\n${source}`)
    }
    return s
  }

  // Link a pass and cache its uniform locations.
  function program(label, fragment, vertex = full) {
    const p = gl.createProgram(), locations = new Map()
    const v = shader(gl.VERTEX_SHADER, vertex, label + ' vertex')
    const f = shader(gl.FRAGMENT_SHADER, fragment, label + ' fragment')
    gl.attachShader(p, v)
    gl.attachShader(p, f)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw Error(`${label} link: ${gl.getProgramInfoLog(p)}\n${gl.getShaderInfoLog(v)}\n${gl.getShaderInfoLog(f)}`)
    }
    gl.deleteShader(v)
    gl.deleteShader(f)
    // Look up a uniform only on its first use.
    function loc(name) {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(p, name))
      return locations.get(name)
    }
    return { p, loc }
  }

  // Allocate immutable storage with clamped edges and optional trilinear filtering.
  function texture(w, h, format, mip = false) {
    const t = gl.createTexture()
    const filter = format === gl.R32F || format === gl.RGBA32F ? gl.NEAREST : gl.LINEAR
    gl.bindTexture(target, t)
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter)
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texStorage2D(target, mip ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, format, w, h)
    return t
  }

  // Assemble and validate a set of simultaneous render targets.
  function buffer(label, formats, w = width, h = height, depth = null, mip = false) {
    const f = gl.createFramebuffer(), textures = [], attachments = []
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    for (const [i, format] of formats.entries()) {
      const t = texture(w, h, format, mip && i === 1), a = gl.COLOR_ATTACHMENT0 + i
      gl.framebufferTexture2D(gl.FRAMEBUFFER, a, target, t, 0)
      attachments.push(a)
      textures.push(t)
    }
    if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
    gl.drawBuffers(attachments)
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw Error(`${label} framebuffer ${w}x${h} formats [${formats}] incomplete: 0x${status.toString(16)}`)
    }
    return { f, textures, w, h }
  }

  // Select a viewport and optionally clear every color attachment.
  function bind(b, clear = false) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.f)
    gl.viewport(0, 0, b.w, b.h)
    if (clear) for (const i of b.textures.keys()) gl.clearBufferfv(gl.COLOR, i, zero)
  }

  // Bind one sampler to its pass-local texture unit.
  function sampler(loc, name, t, i) {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(target, t)
    gl.uniform1i(loc(name), i)
  }

  // Activate a pass with its plate channels in attachment order.
  function use({ p, loc }, textures = []) {
    gl.useProgram(p)
    textures.forEach((t, i) => sampler(loc, names[i], t, i))
    return loc
  }

  // Draw the fullscreen triangle or a generated mesh.
  function draw(count = 3) {
    gl.drawArrays(gl.TRIANGLES, 0, count)
  }

  // Accumulate into half-float color attachments only.
  function additive() {
    gl.enable(gl.BLEND)
    gl.blendEquation(gl.FUNC_ADD)
    gl.blendFunc(gl.ONE, gl.ONE)
  }

  const P = run(() => ({
    warp: program('warp', warp, mesh), select: program('select', select),
    combine: program('combine', combine), encode: program('encode', encode),
    sample: program('sample', sampleFrame), display: program('display', display)
  }))
  const colors = Array(5).fill(half)
  run(() => {
    depthBuffer = gl.createRenderbuffer()
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthBuffer)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height)
    gl.bindRenderbuffer(gl.RENDERBUFFER, null)
    output = buffer('plate', [...colors, gl.R32F], width, height, null, true)
    sums = buffer('sums', colors)
    selection = buffer('selection', [gl.RGBA32F])
  })

  // Decode the two lossless depth bytes in the bitmap's flipped row order.
  function unpack(b) {
    const { width: w, height: h } = b
    const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })
    x.drawImage(b, 0, 0)
    const q = x.getImageData(0, 0, w, h).data, data = new Float32Array(w * h)
    for (const i of data.keys()) data[i] = (q[4 * i] * 256 + q[4 * i + 1]) / 65535
    return data
  }

  // Load the six plate channels using the renderer's bitmap conventions.
  async function addSource(url) {
    const response = await fetch(url + 'meta.json')
    if (!response.ok) throw Error(`${url}meta.json: HTTP ${response.status}`)
    const { cam, scale, near, far } = await response.json()
    // Decode each WebP before touching the shared GL state.
    async function bitmap(name) {
      const path = url + name + '.webp'
      try {
        const r = await fetch(path)
        if (!r.ok) throw Error(`${path}: HTTP ${r.status}`)
        return await createImageBitmap(await r.blob(), {
          colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY'
        })
      } catch (e) {
        if (name !== 'fire') throw e
        return null
      }
    }
    const images = await Promise.all(names.map(bitmap)), T = {}
    const { width: w, height: h } = images[5]
    try {
      run(() => {
        for (const [i, name] of names.entries()) {
          const b = images[i]
          T[name] = texture(b?.width ?? 1, b?.height ?? 1, name === 'dep' ? gl.R32F : gl.RGBA8)
          if (name === 'dep') gl.texSubImage2D(target, 0, 0, 0, w, h, gl.RED, gl.FLOAT, unpack(b))
          else if (b) gl.texSubImage2D(target, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, b)
          else gl.texSubImage2D(target, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
        }
      })
    } finally {
      for (const b of images) b?.close()
    }
    return { cam, scale, near, far, w, h, T }
  }

  // Swap only the plate channels, preserving the live board and trail.
  function attach(plate) {
    if (saved.has(plate)) return
    const { T, meta } = plate, original = { w: T.w, h: T.h }
    for (const name of names) original[name] = T[name]
    saved.set(plate, { original, meta })
    for (const [i, name] of names.entries()) T[name] = output.textures[i]
    T.w = width
    T.h = height
    plate.meta = { ...meta, cam: { ...meta.cam }, scale: { ...meta.scale } }
  }

  // Return the renderer's exact texture handles and metadata object.
  function detach(plate) {
    const old = saved.get(plate)
    if (!old) return
    Object.assign(plate.T, old.original)
    plate.meta = old.meta
    saved.delete(plate)
  }

  // Upload the camera basis as columns and the half-screen ray slopes.
  function camera(loc, prefix, cam) {
    const tan = Math.tan(cam.fovy / 2)
    gl.uniform3fv(loc(prefix + 'Pos'), cam.pos)
    gl.uniform2f(loc(prefix + 'Tan'), tan * cam.aspect, tan)
    gl.uniformMatrix3fv(loc(prefix + 'Basis'), false, [...cam.right, ...cam.up, ...cam.fwd])
  }

  // Set the independent light scales, allowing plates without fire.
  function scales(loc, scale) {
    gl.uniform3f(loc('scales'), scale.sky, scale.sun, scale.fire ?? 0)
  }

  // Reproject each source, select visible surfaces and resolve into the virtual plate.
  function render(plate, cam, sources, weights = []) {
    const count = sources.length
    if (count < 1 || count > 4) throw Error('Expected 1 to 4 source plates')
    if (!saved.has(plate)) throw Error('Attach the plate before rendering')
    const meta = plate.meta, ws = new Float32Array(4)
    for (const i of sources.keys()) ws[i] = weights[i] ?? 1
    meta.cam = { ...saved.get(plate).meta.cam, ...cam }
    for (const name of ['sky', 'sun', 'fire']) meta.scale[name] = Math.max(...sources.map(s => s.scale[name] ?? 0))
    const near = meta.near = .9 * Math.min(...sources.map(s => s.near))
    const far = meta.far = 1.1 * Math.max(...sources.map(s => s.far))
    run(() => {
      while (views.length < count) views.push(buffer('warp', [...colors, gl.RGBA32F], width, height, depthBuffer))
      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LESS)
      for (const [i, s] of sources.entries()) {
        bind(views[i], true)
        gl.clearBufferfv(gl.DEPTH, 0, one)
        const loc = use(P.warp, names.map(n => s.T[n]))
        camera(loc, 'src', s.cam)
        camera(loc, 'dst', cam)
        gl.uniform2f(loc('srcRange'), s.near, s.far)
        gl.uniform2f(loc('nearFar'), near, far)
        gl.uniform1f(loc('edge'), edge)
        draw((s.w - 1) * (s.h - 1) * 6)
      }
      gl.disable(gl.DEPTH_TEST)

      bind(selection)
      const choose = use(P.select)
      for (const i of ws.keys()) sampler(choose, 'd' + i, views[i % count].textures[5], i)
      gl.uniform1i(choose('count'), count)
      gl.uniform4fv(choose('weights'), ws)
      draw()

      bind(sums, true)
      additive()
      for (const [i, s] of sources.entries()) {
        const loc = use(P.combine, views[i].textures.slice(0, 5))
        sampler(loc, 'choice', selection.textures[0], 5)
        gl.uniform1i(loc('index'), i)
        gl.uniform1f(loc('weight'), ws[i])
        scales(loc, s.scale)
        draw()
      }
      gl.disable(gl.BLEND)

      bind(output)
      const loc = use(P.encode, sums.textures)
      sampler(loc, 'choice', selection.textures[0], 5)
      scales(loc, meta.scale)
      gl.uniform2f(loc('nearFar'), near, far)
      draw()
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(target, output.textures[1])
      gl.generateMipmap(target)
    })
  }

  // Recreate both canvas-sized textures together on resize.
  function resize() {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
    if (samples?.w === w && samples.h === h) return
    if (samples) {
      gl.deleteFramebuffer(samples.f)
      gl.deleteTexture(samples.textures[0])
      gl.deleteTexture(snapshot)
    }
    samples = buffer('frame', [half], w, h)
    snapshot = texture(w, h, gl.getContextAttributes().alpha ? gl.RGBA8 : gl.RGB8)
    total = 0
    bind(samples, true)
  }

  // Begin a new exposure.
  function clear() {
    run(() => {
      resize()
      bind(samples, true)
      total = 0
    })
  }

  // Copy the preserved default framebuffer before adding a weighted sample.
  function accumulate(weight = 1) {
    run(() => {
      resize()
      const { w, h } = samples
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(target, snapshot)
      gl.copyTexSubImage2D(target, 0, 0, 0, 0, 0, w, h)
      bind(samples)
      additive()
      const loc = use(P.sample)
      sampler(loc, 'image', snapshot, 0)
      gl.uniform1f(loc('weight'), weight)
      draw()
      total += weight
    })
  }

  // Resolve one exposure and advance the dither sequence.
  function present() {
    run(() => {
      resize()
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, samples.w, samples.h)
      const loc = use(P.display)
      sampler(loc, 'image', samples.textures[0], 0)
      gl.uniform1f(loc('total'), total)
      gl.uniform1f(loc('frame'), frame++)
      draw()
    })
  }

  return { addSource, attach, render, clear, accumulate, present, detach }
}
