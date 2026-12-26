const snow=['footstep_snow_000','footstep_snow_001','footstep_snow_002']
const glass='impactGlass_light_000'
const harp=['G3','D4','A4','E5','B5'].map(n=>'KSHarp_'+n+'_mf1')
const pieces=[['music_shore',144],['music_lake',168],['music_night',176]]
export function audio(settings) {
  let want=0,playing=null
  let ctx,noise,wind,friction,resonance,bandpass,tone,quiet=false,level=0,strength=.5,next=0,count=0
  const bus={},buffers=new Map(),active=new Set()
  function link(node,out) {node.connect(out);return node}
  function gain(out,value) {
    const g=link(ctx.createGain(),out)
    g.gain.value=value
    return g
  }
  function update() {
    if(!ctx) return
    for(const [name,node] of Object.entries(bus))
      node.gain.setTargetAtTime(name==='master'&&settings.mute?0:settings[name],ctx.currentTime,.025)
    wind.gain.setTargetAtTime(strength*(quiet ? .035 : .24),ctx.currentTime,.18)
  }
  async function load(name) {
    try {
      const res=await fetch('./public/audio/'+name+'.m4a')
      if(res.ok) buffers.set(name,await ctx.decodeAudioData(await res.arrayBuffer()))
    } catch {}
  }
  function wake() {
    if(!window.AudioContext) return
    if(!ctx) {
      ctx=new AudioContext()
      const limit=link(ctx.createDynamicsCompressor(),ctx.destination)
      limit.threshold.value=-9;limit.knee.value=2;limit.ratio.value=20
      limit.attack.value=.002;limit.release.value=.17
      bus.master=gain(limit,0)
      for(const name of ['ambient','effects','music']) bus[name]=gain(bus.master,0)
      noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate)
      const data=noise.getChannelData(0)
      for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1
      const filter=link(ctx.createBiquadFilter(),bus.ambient)
      filter.type='lowpass';filter.frequency.value=490
      const lfo=link(ctx.createOscillator(),gain(filter.frequency,230))
      lfo.frequency.value=.067;lfo.start()
      wind=gain(filter,0)
      const source=link(ctx.createBufferSource(),wind)
      source.buffer=noise;source.loop=true;source.start()
      friction=gain(bus.effects,0)
      resonance=gain(bus.effects,0)
      bandpass=link(ctx.createBiquadFilter(),friction)
      bandpass.type='bandpass';bandpass.Q.value=2.5
      const scrape=link(ctx.createBufferSource(),bandpass)
      scrape.buffer=noise;scrape.loop=true;scrape.start()
      tone=link(ctx.createOscillator(),resonance)
      tone.start()
      next=ctx.currentTime+28+Math.random()*46
      ;[...snow,glass,...harp].forEach(load)
      update();music()
    }
    if(ctx.state==='suspended') ctx.resume().catch(()=>{})
  }
  // one looping piece per part of the journey; they cross-fade when the chapter turns
  async function music() {
    if(!ctx||playing?.i===want) return
    const old=playing,i=want,[name,length]=pieces[i],me=playing={i}
    if(old?.g) {old.g.gain.setTargetAtTime(0,ctx.currentTime,1.6);old.src.stop(ctx.currentTime+9)}
    if(!buffers.has(name)) await load(name)
    if(playing!==me||!buffers.has(name)) return
    me.g=gain(bus.music,0);me.src=ctx.createBufferSource()
    me.src.buffer=buffers.get(name);me.src.loop=true;me.src.loopStart=.1;me.src.loopEnd=.1+length
    link(me.src,me.g).start(ctx.currentTime+.6);me.g.gain.setTargetAtTime(.55,ctx.currentTime+.6,2.2)
  }
  function voice(source,volume,d,delay=0,attack=.008,out=bus.effects) {
    const g=gain(out,0),t=ctx.currentTime+delay
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(volume,t+attack)
    g.gain.exponentialRampToValueAtTime(.00001,t+d)
    active.add(source)
    source.onended=()=>{active.delete(source);g.disconnect()}
    return {g,t}
  }
  function sample(name,rate,volume,out) {
    if(!buffers.has(name)) return
    const src=ctx.createBufferSource()
    src.buffer=buffers.get(name);src.playbackRate.value=rate
    const g=gain(out??bus.effects,volume)
    active.add(src)
    src.onended=()=>{active.delete(src);g.disconnect()}
    link(src,g).start()
  }
  function sweep(hz,end,d,volume,delay=0,band=0,attack=.008,out) {
    const src=band?ctx.createBufferSource():ctx.createOscillator()
    const {g,t}=voice(src,volume,d,delay,attack,out)
    const node=band?link(ctx.createBiquadFilter(),g):g
    if(band) {
      src.buffer=noise;src.loop=true
      node.type='bandpass';node.Q.value=band
    }
    const freq=(band?node:src).frequency
    freq.setValueAtTime(hz,t)
    freq.exponentialRampToValueAtTime(end,t+d)
    link(src,node).start(t);src.stop(t+d)
  }
  function play({name,d,size,reason}) {
    if(name==='quiet') {quiet=true;update()}
    if(!ctx||settings.mute) return
    switch(name) {
      case 'snow': sample(snow[count++%3],.58+Math.random()*.06,.17);break
      case 'brass':
        sweep(390,355,.16,.009)
        sweep(1200,800,.17,.028,0,3);break
      case 'creak':sample(snow[count++%3],.42,.29);break
      case 'freeze': {
        const factor=Math.min(2,Math.sqrt(size))
        sample(glass,1.93/factor,.30);sample(glass,1.12/factor,.20)
        for(let i=0;i<9;i++) sweep((2100+Math.random()*3300)/factor,810,.045*factor,.34,i*.014*factor,4,.001)
        // the crack runs through the block, then the weight of the joined ice
        sweep(150/factor,62,.22,.16,.01,0,.003)
        break
      }
      case 'fall':sweep(800,170,d,.095,0,2,d*.7);break
      case 'land':case 'stop':
        sweep(130,38,.20,.24)
        sweep(600,190,.13,.38,0,1);break
      case 'melt':
        sweep(2900,760,1.05,.26,0,1,.16)
        sweep(210,520,.9,.14,.05,2,.2)
        for(let i=0;i<14;i++) sweep(190+Math.random()*420,760+Math.random()*300,.07,.05,.08+Math.random()*.9)
        break
      case 'water':
        sweep(118,44,.30,.30,0,0,.006)
        sweep(420,150,.34,.42,0,.8,.004)
        sweep(670,2500,.50,.40,.05,1,.05)
        sweep(1900,900,.9,.12,.22,.7,.12)
        for(let i=0;i<6;i++) sweep(170+Math.random()*340,860,.09,.06,.1+Math.random()*.5)
        break
      case 'invalid':
        if(reason==='edge') {sample(snow[count++%3],.42,.24);sweep(96,48,.16,.07);break}
        sweep(({wall:125,water:265,void:81,edge:96,self:166,stuck:140})[reason]??100,55,.13,.11)
        break
      case 'fire':
        sweep(240,1200,.95,.62,0,1,.14)
        sweep(70,48,.7,.20,.04,0,.10)
        for(let i=0;i<16;i++) sweep(2400,620,.05,.11,Math.random()*.95,2,.001)
        // A single simultaneous chime. Vary the balance of the recorded strings.
        harp.forEach((n,i)=>sample(n,1,i===level%5 ? .24 : .12))
    }
  }
  let lastSpeed=0
  function slide(speed) {
    if(!ctx||speed===lastSpeed) return
    lastSpeed=speed
    const u=Math.min(1.5,speed/8)
    const t=ctx.currentTime
    friction.gain.setTargetAtTime(.25*u,t,.012)
    resonance.gain.setTargetAtTime(.011*u,t,.012)
    bandpass.frequency.setTargetAtTime(330+1010*u,t,.018)
    tone.frequency.setTargetAtTime(128+70*u,t,.018)
  }
  return {wake,update,play,slide,
    scene(l,i) {
      level=i;quiet=false
      strength=Math.min(1,Math.max(0,l.look?.wind??.5))
      want=l.look?.music??0
      update();music()
    },
    cancel(){
      slide(0)
      for(const src of active) src.stop()
      quiet=false;update()
    },
    tick(){
      if(!ctx||quiet||ctx.currentTime<next) return
      next=ctx.currentTime+36+Math.random()*85
      sweep(480,64,1.65,.022,0,0,.12,bus.ambient)
      sweep(920,126,1.45,.049,.05,6,.13,bus.ambient)
    },
    pause(hidden){if(ctx) (hidden?ctx.suspend():ctx.resume()).catch(()=>{})}
  }
}
