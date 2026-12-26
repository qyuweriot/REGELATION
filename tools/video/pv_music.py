"""The 30-second piece for the trailer: 72 bpm, nine bars. The same CC0 recordings as tools/music.py, plus horn, drums and bells.
 pv_music.py out.wav      beats: 0 night, 8 the ice freezes, 12 water, 16 hot spring, 20 the boards, 24 the climb, 28 silence, 29 the bowl catches, 32 title"""
import sys,os,wave
H_=os.path.dirname(os.path.abspath(__file__)); src=os.path.join(H_,'../music.py'); __file__=os.path.abspath(src); exec(compile(open(src).read().split('def piece(')[0],src,'exec'),globals())
VS,VC=LB+'VSCO-2-CE/',LB+'VCSL/'
ins['horn']=bank(glob.glob(VS+'Brass/F Horn/sus/*.wav')); ins['glock']=bank(glob.glob(VC+'Idiophones/Struck Idiophones/Glockenspiel/glock_medium*.wav')); ins['chime']=bank(glob.glob(VC+'Idiophones/Struck Idiophones/Hand Chimes/*.wav')); ins['spic']=bank(glob.glob(VS+'Strings/Cello Section/spic/*.wav'))
one=lambda p:(lambda x:x/np.abs(x).max())(rd(glob.glob(LB+p,recursive=True)[0]))
BD,GI,TI,MT,GO=one('VCSL/Membranophones/Struck Membranophones/Bass Drum 1/*rr1*'),one('VSCO-2-CE/VSCO 1 Percussion/**/EthnicLargeMallet_hit_f_1.wav'),one('VCSL/Membranophones/Struck Membranophones/Timpani 1/Hit/Timpani1*'),one('VCSL/Idiophones/Struck Idiophones/Mark Trees/Legacy/*'),one('VCSL/Idiophones/Struck Idiophones/Gong 1/*')
B=60/72; END=30.0; n=int((END+8)*SR); dry=np.zeros((n,2)); wet=np.zeros((n,2)); g=np.random.default_rng(11)
def put(x,beat,v,pan=0,send=.5,att=0,L=None,rel=1.2,env=None):
    x=x.copy(); t=beat*B
    if L: k=min(len(x),int((L*B+rel)*SR)); x=x[:k]; e=np.ones(k); r=min(k,int(rel*SR)); e[-r:]*=np.cos(np.linspace(0,np.pi/2,r))**2; x*=e[:,None]
    if att: a_=min(len(x),int(att*SR)); x[:a_]*=(np.sin(np.linspace(0,np.pi/2,a_))**2)[:,None]
    if env: q=np.arange(len(x))/SR/B; x*=np.interp(q,[p[0] for p in env],[p[1] for p in env])[:,None]
    p=np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)])*1.41; i=int(max(t,0)*SR); e=min(n,i+len(x)); x=x[:e-i]*p*v; dry[i:e]+=x*(1-send*.5); wet[i:e]+=x*send
def loop(m,L,i='str'):
    """a bowed note as long as wanted: the steady part of the recording cross-faded onto itself"""
    x=note(i,m); need=int((L*B+2.6)*SR); a,b=int(.9*SR),int(min(len(x)/SR-1.3,4.6)*SR); f=int(.6*SR); o=x[:b].copy(); w=np.sin(np.linspace(0,np.pi/2,f))[:,None]
    while len(o)<need: s=x[a:b].copy(); o[-f:]=o[-f:]*w[::-1]+s[:f]*w; o=np.concatenate([o,s[f:]])
    return o[:need]
def pad(chord,beat,L,v,fc=1500,env=None,att=1.0,rel=1.8):
    for j,m in enumerate(chord): put(lp(loop(m,L),fc*(.5 if m<48 else 1)),beat,v*(1.0 if j==0 else .62),(-.45,.15,.5,-.2,.3,-.35)[j%6],.72,att,L,rel,env)
def keys(ns,i='piano',v=.26,fc=2800,send=.6,pan=.12):
    for b,m,q in ns: put(lp(note(i,m),fc),b+g.normal(0,.006),v*q,pan+g.uniform(-.15,.15),send)
# 0-8  night: one low bow, single notes far apart. the motif D E F A
pad([38,57,64],0,8.2,.075,1000,[(0,.35),(5,1),(8,.9)],att=2.2)
keys([(0,74,1),(1.5,76,.8),(3,77,.85),(4,81,1),(6,76,.7),(7,69,.6)]); keys([(0,38,.9),(4,50,.5)],v=.24,fc=1000,pan=-.15); keys([(4.02,86,.5),(6.02,88,.35)],'harp',.10,5000,.9,-.4)
# 8-12 the ice joins: struck glass on top of Bb, everything holds its breath
pad([34,53,62,69],7.9,4.3,.085,1500,[(0,.5),(.6,1),(4.3,.75)],att=.5); keys([(8,34,1.),(8,46,.7)],v=.30,fc=1200,pan=-.1)
keys([(8,86,.9),(8.03,93,.55)],'glock',.055,9000,.95,.25); keys([(8,74,1),(9.5,72,.8),(10.5,69,.85),(11.5,72,.6)]); put(lp(BD,220),8,.36,0,.5)
# 12-16 day, water: F, open and wide, the harp runs
pad([41,60,67,72],11.9,4.3,.095,2200,att=.6); keys([(12,41,1.),(12,53,.7)],v=.28,fc=1400,pan=-.1); put(lp(BD,200),12,.40,0,.5)
keys([(12+.25*k,m,.62+.05*(k%4==0)) for k,m in enumerate([65,69,72,76,79,76,72,69,67,72,76,79,84,79,76,72])],'harp',.13,4600,.8,-.25); keys([(12,81,1),(13.5,79,.85),(14.5,76,.9),(15.5,77,.7)])
# 16-20 hot spring: G minor ninth, warm, the horn comes in under
pad([43,58,65,69],15.9,4.3,.100,2000,att=.6); keys([(16,43,1.),(16,55,.7)],v=.28,fc=1400,pan=-.1); put(lp(loop(46,4,'horn'),900),15.9,.085,-.3,.8,1.0,4.2,1.6); put(lp(loop(53,4,'horn'),900),15.9,.06,.3,.8,1.0,4.2,1.6)
keys([(16+.25*k,m,.6+.06*(k%4==0)) for k,m in enumerate([58,62,65,69,74,69,65,62,60,65,69,74,77,74,69,65])],'harp',.13,4600,.8,-.25); keys([(16,82,1),(17.5,81,.85),(18.5,77,.9),(19.5,74,.7)])
# 20-24 the boards, a cut on every beat: Bb C Dm C, short bows driving
for b,ch,ba in ((20,[58,65,69,74],34),(21,[60,64,67,74],36),(22,[62,65,69,76],38),(23,[60,64,67,72],36)):
    pad([ba+12]+ch,b-.05,1.05,.095,2600,att=.12,rel=.5); put(lp(GI,420),b,.42,0,.45); keys([(b,ba,1.),(b,ba+12,.8),(b,ch[-1]+12,.9)],v=.30,fc=2400,pan=-.05)
    for k in range(4): put(lp(note('spic',ba+12+(12 if k%2 else 0)),2200),b+.25*k,.16*(1 if k==0 else .72),-.25+.15*k,.4)
# 24-28 the climb over a held A: strings and horn swell, drum closer and closer, then cut dead
sw=[(0,.55),(1,.75),(2,1.05),(3,1.5),(3.7,2.0),(3.9,2.05)]
for m,v,p in ((45,1.1,-.4),(57,.8,-.1),(62,.75,.35),(64,.7,-.3),(69,.72,.15),(74,.6,.4),(76,.5,-.2)): put(lp(loop(m,3.9),3200 if m>50 else 900),23.95,.115*v,p,.6,.35,3.86,.12,sw)
for m,p in ((45,-.35),(52,.3),(57,0)): put(lp(loop(m,3.9,'horn'),1700),23.95,.125,p,.6,.5,3.86,.12,sw)
for k in range(16): put(lp(note('spic',45+(12 if k%4==2 else 0)),1600+110*k),24+.25*k,.15+.013*k,-.3+.04*k,.4)
for k,b in enumerate((24,25,26,26.5,27,27.25,27.5,27.75)): put(lp(TI,700),b,.26+.055*k,.1,.5); put(lp(BD,200),b,.18+.05*k,0,.4)
keys([(24,74,1),(25,76,1.05),(26,79,1.15),(27,81,1.3),(27.5,86,1.2)],v=.36,fc=3600); keys([(24+k,45,1+.12*k) for k in range(4)],v=.26,fc=1500,pan=-.1)
rv=lp(GO,2600)[::-1][-int(3.0*B*SR):].copy(); rv/=np.abs(rv).max(); put(rv,24.92,.16,0,.35,1.2,2.95,.05)
# 29 the bowl catches: G major ninth (the game's own chime is G D A E B), the whole range at once, after a bar of nothing
pad([43,55,62,66,71,74],28.98,3.4,.150,3400,[(0,1.1),(.5,1),(3,.72)],att=.10,rel=1.6); put(lp(GI,900),29,.62,0,.5); put(lp(BD,260),29,.62,0,.5); put(lp(GO,1500),29,.10,0,.8,.02,3.2,1.5)
keys([(29,31,1.1),(29,43,1.),(29,55,.7)],v=.32,fc=1600,pan=-.1)
for k,m in enumerate([43,50,55,59,62,66,69,71,74,78,81,83,86,90]): put(lp(note('harp',m),6000),28.98+.045*k,.17,-.5+.07*k,.85)
for m,p in ((43,-.3),(50,.3),(55,0),(59,.2)): put(lp(loop(m,3,'horn'),1900),28.98,.085,p,.7,.12,3.0,1.6)
put(MT,29.1,.045,.35,.9)
# 32 title: D major, the motif with its third raised, and let it ring
pad([38,57,62,66,69,76],31.9,3.6,.105,2400,[(0,.9),(1,1),(3.6,.5)],att=.5,rel=2.4); keys([(32,38,1.),(32,50,.7)],v=.30,fc=1300,pan=-.1); put(lp(BD,180),32,.30,0,.5)
keys([(32,74,1.),(32.75,76,.85),(33.5,78,.9),(34.25,81,1.),(35,86,.55)]); keys([(32,86,.8),(34.25,93,.5)],'glock',.040,9000,.95,.2); keys([(32+.09*k,m,.8) for k,m in enumerate([50,57,62,66,69,74,78])],'harp',.13,5200,.85,-.3)
W=np.stack([fftconvolve(wet[:,k],IR[:,k])[:n] for k in range(2)],1); q=np.arange(n)/SR/B
W*=np.interp(q,[0,27.7,28.0,28.55,28.95,29,99],[1,1,.42,.10,.05,1,1])[:,None]      # the hall is damped too, so that the silence is a silence
y=sosfilt(butter(2,30/(SR/2),'high',output='sos'),dry*.85+W*.8,axis=0)[:int(END*SR)]; y*=.86/np.abs(y).max(); y[-int(.9*SR):]*=(np.cos(np.linspace(0,np.pi/2,int(.9*SR)))**2)[:,None]
w=wave.open(sys.argv[1],'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y,-1,1)*32767).astype('<i2').tobytes()); w.close()
db=lambda x:round(float(20*np.log10(np.sqrt((x**2).mean())+1e-9)),1); print('rms per beat',[db(y[int(b*B*SR):int((b+1)*B*SR)]) for b in range(36)])
