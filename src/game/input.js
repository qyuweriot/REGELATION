const arrows=['ArrowRight','ArrowUp','ArrowLeft','ArrowDown']
const keys=['arrowright','arrowup','arrowleft','arrowdown','d','w','a','s']
export function input(canvas,ui,act,wake) {
  const held=new Map()
  let pointer,padDir=null,padB=false,padY=false,padA=false,padX=false,grid=false
  function release() {
    pointer=null;held.clear();grid=false;padDir=null
    act('release')
  }
  window.addEventListener('blur',release)
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey) return
    wake()
    const k=e.key.toLowerCase(),d=keys.indexOf(k)%4
    if(k==='escape') {e.preventDefault();if(!e.repeat) act('escape');return}
    if(['m','f'].includes(k)) {if(!e.repeat) act(k);return}
    if(e.target.matches('input,select')) return
    if(ui.mode==='next'&&['z','backspace','r'].includes(k)) {
      e.preventDefault()
      if(!e.repeat) act(k==='r'?'reset':'hold')
      return
    }
    if(ui.mode!=='play') {
      if(d>=0&&ui.navigate(arrows[d])) e.preventDefault()
      if(ui.mode==='next'&&!e.repeat&&d>=0) act('nextLevel')
      return
    }
    if(k==='tab'||e.target.matches('button')&&['enter',' '].includes(k)) return
    const action=({z:'hold',backspace:'hold',r:'reset',h:'hint',v:'view',n:'n',p:'p',' ':'skip',enter:'skip'})[k]
    if(k==='g') grid=true
    if(d<0&&!action) return
    e.preventDefault()
    if(e.repeat) return
    if(d>=0) {held.set(k,d);act('move',d)}
    else act(action)
  })
  window.addEventListener('keyup',e=>{
    const k=e.key.toLowerCase()
    held.delete(k)
    if(k==='g') grid=false
    if(k==='z'||k==='backspace') act('release')
  })
  window.addEventListener('pointermove',e=>{
    if(ui.mode==='play'&&e.pointerType==='mouse') ui.reveal()
  })
  window.addEventListener('pointerdown',wake,true)
  canvas.onpointerdown=e=>{
    if(ui.mode!=='play'||!e.isPrimary||e.button!==0) return
    canvas.setPointerCapture(e.pointerId)
    pointer=e
    if(e.pointerType==='touch') ui.reveal()
  }
  canvas.onpointercancel=()=>{pointer=null}
  canvas.onpointerup=e=>{
    if(!pointer||pointer.pointerId!==e.pointerId) return
    const x=e.clientX-pointer.clientX,y=e.clientY-pointer.clientY
    pointer=null
    if(Math.hypot(x,y)>23) act('move',Math.abs(x)>Math.abs(y)?x>0?0:2:y>0?3:1)
    else act('pick',[e.clientX,e.clientY])
  }
  function poll() {
    let pad
    try {pad=Array.from(navigator.getGamepads?.()??[]).find(Boolean)} catch {return}
    const down=n=>!!pad?.buttons[n]?.pressed
    const x=pad?.axes[0]||0,y=pad?.axes[1]||0
    let d=[15,12,14,13].findIndex(down)
    if(d<0) d=Math.max(Math.abs(x),Math.abs(y))<.5?null:Math.abs(x)>Math.abs(y)?x>0?0:2:y>0?3:1
    if(d!==padDir&&d!==null) {
      wake()
      if(ui.mode==='play') act('move',d)
      else ui.navigate(arrows[d])
    }
    if(down(1)&&!padB) {
      wake()
      act(['play','next'].includes(ui.mode)?'hold':'escape')
    } else if(!down(1)&&padB) act('release')
    if(down(3)&&!padY&&ui.mode==='play') act('reset')
    if(down(2)&&!padX) act('view')
    if(down(0)&&!padA&&ui.mode!=='play') {wake();document.activeElement.click()}
    padDir=d;padB=down(1);padY=down(3);padA=down(0);padX=down(2)
  }
  return {release,poll,get grid(){return grid},get held(){return [...held.values()].at(-1)??padDir}}
}
