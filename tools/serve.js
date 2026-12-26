import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat,realpath} from 'node:fs/promises'
import {resolve,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {pipeline} from 'node:stream/promises'

const root=fileURLToPath(new URL('../',import.meta.url))
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',
  css:'text/css; charset=utf-8',json:'application/json',jpg:'image/jpeg',jpeg:'image/jpeg',
  png:'image/png',webp:'image/webp',avif:'image/avif',svg:'image/svg+xml',m4a:'audio/mp4',
  mp4:'video/mp4',mp3:'audio/mpeg',wasm:'application/wasm',woff2:'font/woff2',
  glsl:'text/plain',md:'text/plain; charset=utf-8'}
export function range(header,size) {
  if(!header) return [0,size-1]
  const m=/^bytes=(\d*)-(\d*)$/.exec(header)
  if(!m||(!m[1]&&!m[2])) return null
  const start=m[1]?+m[1]:Math.max(0,size-Number(m[2]))
  const end=m[1]&&m[2]?Math.min(size-1,+m[2]):size-1
  return start<=end?[start,end]:null
}
export async function serve(req,res) {
  const end=(code,headers)=>res.writeHead(code,headers).end()
  if(!['GET','HEAD'].includes(req.method)) return end(405,{Allow:'GET, HEAD'})
  try {
    const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html'
    if(name.split('/').some(x=>x.startsWith('.'))) return end(404)
    let path
    for(const prefix of ['public/','']) {
      path=await realpath(resolve(root,prefix+name)).catch(()=>null)
      if(path&&path.startsWith(root)) break
      path=null
    }
    if(!path) return end(404)
    const info=await stat(path)
    if(!info.isFile()) return end(404)
    const size=info.size, header=req.headers.range, bounds=range(header,size)
    res.setHeader('Accept-Ranges','bytes')
    if(!bounds) return end(416,{'Content-Range':'bytes */'+size})
    const [start,endByte]=bounds
    if(header) res.setHeader('Content-Range',`bytes ${start}-${endByte}/${size}`)
    res.writeHead(header?206:200,{'Content-Type':types[extname(path).slice(1).toLowerCase()]||'application/octet-stream',
      'Content-Length':endByte-start+1,'Cache-Control':'no-cache'})
    if(req.method==='HEAD'||!size) return res.end()
    await pipeline(createReadStream(path,{start,end:endByte}),res)
  } catch {if(!res.headersSent) end(404);else res.destroy()}
}
if(process.argv[1]===fileURLToPath(import.meta.url))
  createServer(serve).listen(Number(process.argv[2]||process.env.PORT||8123),'127.0.0.1')
