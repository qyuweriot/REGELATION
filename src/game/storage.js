const key='fukuhyo.v1'
export const defaults={master:.75,ambient:.5,effects:.8,music:.35,scale:.74,reduced:false,mute:false}
// `boards` maps an id to a mark of its layout: progress made on a board that has since changed is let go,
// but `open` remembers how far the journey had come, so nothing locks again.
// The same board turned or mirrored is still the same puzzle: a clear stays a clear.
export function canon(mark) {
  let best=null
  try {
    const [terrain,ice]=JSON.parse(mark), g=terrain.map(r=>r.trim().split(/\s+/)).reverse(), H=g.length, W=g[0].length
    for(let k=0;k<8;k++) {
      const f=(a,b)=>{if(k&1) a=W-1-a;if(k&2) b=H-1-b;return k&4?[b,a]:[a,b]}
      const cells=g.flatMap((r,b)=>r.map((c,a)=>f(a,b).join()+c)).sort(), blocks=ice.map(([a,b,z])=>f(a,b).join()+'/'+z).sort(), s=cells.join(' ')+'|'+blocks.join(' ')
      if(best===null||s<best) best=s
    }
  } catch {}
  return best
}
export function read(ids,boards=null) {
  let raw
  try {raw=JSON.parse(localStorage.getItem(key))} catch {}
  const settings={...defaults}
  for(const [k,v] of Object.entries(raw?.settings??{})) {
    if(typeof defaults[k]==='boolean'&&typeof v==='boolean'||
       typeof defaults[k]==='number'&&Number.isFinite(v)&&v>=0&&v<=1) settings[k]=v
  }
  if(![1,.74,.5].includes(settings.scale)) settings.scale=.74
  // boards may be renumbered when others are put between them: progress follows the board, not its number
  const was=raw?.boards??{}, marks=boards?Object.fromEntries(Object.entries(was).map(([id,m])=>[canon(m),id])):{}
  const from=id=>!boards||was[id]===boards[id]?id:(c=>c!==null&&marks[c]||null)(canon(boards[id]))
  const paths=Object.create(null), src=Object.fromEntries(ids.map(id=>[id,from(id)]))
  for(const id of ids) {
    const p=raw?.paths?.[src[id]]
    if((!boards||was[src[id]]===boards[id])&&typeof p==='string'&&/^[RULD]*$/.test(p)) paths[id]=p
  }
  const done=ids.filter(id=>src[id]&&Array.isArray(raw?.done)&&raw.done.includes(src[id]))
  const open=Math.max(Number.isInteger(raw?.open)?raw.open:0,Array.isArray(raw?.done)?raw.done.length:0,ids.findLastIndex(id=>done.includes(id))+1)
  return {settings,paths,done,open,...(boards?{boards}:{}),last:ids.find(id=>src[id]===raw?.last&&raw?.last)??(ids.includes(raw?.last)?raw.last:null)}
}
export function write(data) {
  try {localStorage.setItem(key,JSON.stringify(data))} catch {}
}
