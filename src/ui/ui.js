const main=document.querySelector('main'),nav=document.querySelector('nav'),aside=document.querySelector('aside')
const el=(parent,tag,text='')=>{
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
export function ui(levels,data,act) {
  let mode,back='title',hint=-1,message=0,visible=0,level
  const button=(text,action,parent=main)=>{
    const b=el(parent,'button',text)
    b.onclick=()=>act(action)
    return b
  }
  function show(next,current) {
    if(mode!=='erase'&&(next==='settings'||next==='select')) back=mode==='menu'?'menu':'title'
    mode=next
    main.dataset.mode=mode
    main.replaceChildren();nav.replaceChildren();aside.replaceChildren()
    nav.className=''
    aside.style.opacity='1'
    const title=t=>el(main,'h2',t)
    switch(mode) {
      case 'title':
        el(main,'h1','復氷')
        el(main,'small','REGELATION')
        button(data.last?'つづきから':'はじめる','start')
        button('面をえらぶ','select');button('設定','settings')
        break
      case 'play':
        if(current) {
          level=current;hint=-1;message=3.2+(level.tip?.length??0)*.13
          if(level.chapter) el(aside,'p',level.chapter)
          el(aside,'h2',level.name||level.id)
          if(level.tip) el(aside,'p',level.tip)
        }
        for(const [label,action] of [['戻す','undo'],['やり直す','reset'],['視点','view'],['ヒント','hint'],['メニュー','menu']]) {
          if(action==='hint'&&!level?.hints?.length) continue
          const b=button(label,action,nav)
          if(action==='undo') {
            b.onpointerdown=e=>{
              b.setPointerCapture(e.pointerId)
              act('hold')
            }
            b.onlostpointercapture=()=>act('release')
            b.onclick=e=>{if(!e.detail) act('undo')}
          }
        }
        return
      case 'menu':
        button('つづける','play');button('面をえらぶ','select')
        button('設定','settings');button('題へ','title')
        break
      case 'select': {
        title('面をえらぶ')
        const sheet=el(main,'section');let row,chapter
        levels.forEach((l,i)=>{
          if(!row||l.chapter!==chapter) {chapter=l.chapter;el(sheet,'h3',chapter||'');row=el(sheet,'div')}
          const b=button('',i,row)
          const img=el(b,'img')
          img.alt='';img.onerror=()=>img.remove()
          img.src='./plates/'+encodeURIComponent(l.plate??l.id)+'/thumb.jpg'
          el(b,'span',l.name||l.id)
          if(data.done.includes(l.id)) {el(b,'i');b.setAttribute('aria-label',(l.name||l.id)+'　クリア済み')}
          else b.disabled=i>=Math.max(data.done.length,data.open??0)+3
          if(l.id===data.last) b.autofocus=true
        })
        button('戻る',back)
        break
      }
      case 'settings':
        title('設定')
        for(const [key,label] of Object.entries({master:'全体',ambient:'環境音',effects:'効果音',music:'音楽',scale:'描画の細かさ',reduced:'動きを減らす'})) {
          const row=el(main,'label',label)
          const input=el(row,key==='scale'?'select':'input')
          if(key==='scale') {
            for(const [s,v] of [['標準',.74],['高',1],['軽い',.5]]) el(input,'option',s).value=v
            input.value=data.settings.scale
          } else if(key==='reduced') {
            input.type='checkbox';input.checked=data.settings.reduced
          } else {
            input.type='range';input.min=0;input.max=1;input.step=.01;input.value=data.settings[key]
          }
          input.oninput=()=>{
            data.settings[key]=key==='reduced'?input.checked:Number(input.value)
            act('change',key)
          }
        }
        button('記録を消す','erase');button('戻る',back)
        break
      case 'erase':
        title('すべての面の記録を消しますか？')
        button('いいえ','cancel');button('消す','delete')
        break
      case 'next':button('次へ','nextLevel');break
      case 'ending':title('火は、向こう岸に届いた。夜が明ける。');button('面をえらぶ','select');break
      case 'error':title('面を読み込めませんでした。');button('もう一度','title');break
      default:return
    }
    ;(main.querySelector('[autofocus]:enabled')||main.querySelector('button:enabled,input,select'))?.focus()
  }
  return {show,get mode(){return mode},
    cancel(){return mode==='menu'?'play':mode==='erase'?'cancel':['settings','select'].includes(mode)?back:null},
    reveal(){visible=2.25;nav.className='show'},
    hint(){
      const n=Math.min(3,level?.hints?.length||0)
      if(!n) return
      aside.style.opacity='1'
      hint=(hint+1)%n
      aside.replaceChildren()
      // the rule shown at the start fades away; the first hint brings it back
      const rule=hint===0&&level.tip?level.tip:''
      if(rule) el(aside,'p',rule)
      el(aside,'p',level.hints[hint]);message=4+(rule.length+level.hints[hint].length)*.14
    },
    tick(dt) {
      visible-=dt
      if(visible<=0) nav.className=''
      message-=dt
      aside.style.opacity=String(Math.min(1,Math.max(0,message/.65)))
      if(message<=0&&aside.firstChild) aside.replaceChildren()
    },
    navigate(key) {
      if(document.activeElement.matches('input,select')) return false
      const items=[...main.querySelectorAll('button:enabled,input,select')]
      if(!items.length) return false
      const index=items.indexOf(document.activeElement)
      if(mode==='select'&&index>=0&&['ArrowUp','ArrowDown'].includes(key)) {      // the sheet is read by rows
        const at=n=>{const r=n.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}
        const [x,y]=at(items[index]),way=key==='ArrowUp'?-1:1
        const near=items.map(n=>[n,...at(n)]).filter(n=>(n[2]-y)*way>20).map(([n,a,b])=>[n,Math.abs(b-y)*8+Math.abs(a-x)]).sort((a,b)=>a[1]-b[1])[0]
        if(near) near[0].focus()
        return true
      }
      items[(index+items.length+(['ArrowLeft','ArrowUp'].includes(key)?-1:1))%items.length].focus()
      return true
    }
  }
}
