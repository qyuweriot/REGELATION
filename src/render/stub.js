export async function createRenderer(canvas,{scale=1}={}) {
  const c=canvas.getContext('2d')
  let l,w,h,s,ratio,tiles=[]
  function resize() {
    ratio=devicePixelRatio*scale
    w=canvas.clientWidth; h=canvas.clientHeight
    canvas.width=Math.round(w*ratio); canvas.height=Math.round(h*ratio)
    c.setTransform(ratio,0,0,ratio,0,0)
    if(l) s=Math.min(w/(l.w+.32*l.rows+2),h/(l.rows*.66+l.w*.18+4))
  }
  function project([x,y,z]) {
    x-=l.w/2;y-=l.rows/2
    return [w/2+s*(x+.32*y),h*.52+s*(.18*x-.66*y-.78*z)]
  }
  function polygon(points,color,line) {
    const path=new Path2D()
    for(const p of points) path.lineTo(...project(p))
    path.closePath()
    c.fillStyle=color;c.fill(path)
    if(line) {c.strokeStyle=line;c.stroke(path)}
    return path
  }
  function box([x,y,z],base,colors,line,id) {
    const a=[x,y,z], b=[x+1,y,z], d=[x+1,y+1,z], e=[x,y+1,z]
    const right=polygon([b,d,[x+1,y+1,base],[x+1,y,base]],colors[1])
    const front=polygon([a,b,[x+1,y,base],[x,y,base]],colors[2])
    const top=polygon([a,b,d,e],colors[0],line)
    tiles.push({paths:[top,right,front],id})
  }
  function dot(p,r,color) {
    c.beginPath();c.arc(...project(p),s*r,0,Math.PI*2)
    c.fillStyle=color;c.fill()
  }
  function draw(f) {
    tiles=[]
    const bg=c.createLinearGradient(0,0,0,h)
    bg.addColorStop(0,'#526d83');bg.addColorStop(1,'#152435')
    c.fillStyle=bg;c.fillRect(0,0,w,h)
    if(!l) return
    c.save();c.translate(...f.shake)
    const objects=[]
    const enqueue=(p,draw)=>objects.push({depth:.32*p[0]-p[1]+.7*p[2],draw})
    l.k.forEach((k,i)=>{
      if(k==='V') return
      const x=i%16,y=i>>4,z=l.h[i],p=[x,y,z]
      enqueue(p,()=>{
        const color=({W:'#396782',I:'#8dbbce',H:'#eca86a',R:'#889bad'})[k]||'#dae7ec'
        box(p,Math.min(z-.15,-1.45),[color,'#647e91','#91aabe'],
          'rgba(31,59,80,'+(.13+.48*f.grid)+')',[x,y])
        if(k==='G') {
          dot([x+.5,y+.5,z],.32,'#506172')
          dot([x+.5,y+.5,z+.08],.15+.1*f.fire,'#ffb469')
        }
        for(let j=0;j<f.trail.length;j+=5) if(f.trail[j]===x&&f.trail[j+1]===y)
          dot([x+.5,y+.5,z],.09,'#abc1ce')
      })
    })
    for(const {p:[x,y,z],m,fr} of f.cubes) enqueue([x,y,z+1],()=>{
      c.globalAlpha=.87*(1-m)
      box([x,y,z+1-m],z,['#bcf4ff','#4886a6','#75b6ce'],Math.max(...fr)?'#fff':'#defaff',[Math.round(x),Math.round(y)])
      c.globalAlpha=1
    })
    const {p,r}=f.ball
    enqueue([p[0]-.5,p[1]-.5,p[2]+.25],()=>{
      const [x,y]=project(p)
      const glow=c.createRadialGradient(x,y,0,x,y,s*r*2)
      glow.addColorStop(0,'#ffc279');glow.addColorStop(1,'#ffae4700')
      dot(p,r*2,glow);dot(p,r,'#633f31');dot(p,r*.82,'#ffb469');dot(p,r*.49,'#fff5ca')
    })
    objects.sort((a,b)=>a.depth-b.depth).forEach(o=>o.draw())
    for(const d of f.dust) dot(d.p,d.size,'white')
    c.restore()
    c.fillStyle='rgba(0,0,0,'+(1-f.fade)+')';c.fillRect(0,0,w,h)
  }
  resize()
  return {resize,draw,async loadPlate(id,level){l=level;resize()},
    pick(x,y) {
      for(let i=tiles.length-1;i>=0;i--)
        if(tiles[i].paths.some(p=>c.isPointInPath(p,x*ratio,y*ratio))) return tiles[i].id
      return null
    }}
}
