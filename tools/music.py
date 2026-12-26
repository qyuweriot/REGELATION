"""Compose and render the three pieces from CC0 recordings (VCSL / VSCO-2-CE in ~/create/sound-library). numpy only + ffmpeg."""
import os,sys,glob,re,subprocess,numpy as np
from scipy.signal import fftconvolve,resample_poly,butter,sosfilt
from fractions import Fraction
SR=44100; LB=os.path.expanduser('~/create/sound-library/'); OUT=os.path.abspath(os.path.join(os.path.dirname(__file__),'../public/audio'))
def rd(p):
    b=subprocess.run(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout; return np.frombuffer(b,'f4').reshape(-1,2).copy()
def f0(x,guess): # harmonic-sum around the octave-agnostic guess
    y=x.mean(1); k=np.argmax(np.abs(y)>np.abs(y).max()*.1); y=y[k+4000:k+4000+65536]; S=np.abs(np.fft.rfft(y*np.hanning(len(y)),2**19)); hz=SR/2**19; best=(0,0)
    for oc in (-1,0,1,2):
        c=guess*2.**oc
        for q in c*2**(np.arange(-90,91,2)/1200): 
            v=sum(S[min(int(q*h/hz+.5),len(S)-1)]/h**.3 for h in range(1,7))
            if v>best[0]: best=(v,q)
    return best[1]
N={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def midi(s): m=re.match(r'([A-G])(#?)(-?\d)',s); return N[m[1]]+(m[2]=='#')+12*(int(m[3])+1)
hzm=lambda m:440*2**((m-69)/12)
def bank(files):
    B=[]
    for p in files:
        n=re.search(r'_([A-G]#?\d)(?=[_.])',os.path.basename(p))[1]; x=rd(p); a=np.abs(x).max(1); k=max(0,np.argmax(a>a.max()*.02)-200); x=x[k:]; f=f0(x,hzm(midi(n))); m=69+12*np.log2(f/440); x=x/np.abs(x).max(); B.append((m,x)); print(os.path.basename(p),n,round(m,2))
    return B
ins=dict(piano=bank(glob.glob(LB+'VCSL/Chordophones/Zithers/Upright Piano, Knight/Sustains/*.wav')),harp=bank(glob.glob(LB+'VCSL/Chordophones/Composite Chordophones/Concert Harp/*.wav')),vib=bank(glob.glob(LB+'VCSL/Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/*.wav')),
 str=bank(glob.glob(LB+'VSCO-2-CE/Strings/Cello Section/susvib/*.wav')+glob.glob(LB+'VSCO-2-CE/Strings/Viola Section/susvib/*.wav')+glob.glob(LB+'VSCO-2-CE/Strings/Violin Section/susVib/*.wav')))
def note(i,m):
    b=min(ins[i],key=lambda q:abs(q[0]-m)+(.3 if q[0]>m else 0)); r=2**((m-b[0])/12); x=b[1]; t=np.arange(0,len(x)-2,r); k=t.astype(int); f=(t-k)[:,None].astype('f4'); return x[k]*(1-f)+x[k+1]*f
rng=np.random.default_rng(4)
def lp(x,fc): return sosfilt(butter(2,fc/(SR/2),output='sos'),x,axis=0)
def ir(T=5.5):
    n=int(T*SR); t=np.arange(n)/SR; o=np.zeros((n,2))
    for c in range(2):
        w=rng.normal(size=n); lo=lp(w[:,None],700)[:,0]*2.2; mi=lp(w[:,None],3200)[:,0]; o[:,c]=lo*np.exp(-t*6.9/T)+mi*np.exp(-t*6.9/(T*.6))*.6+w*np.exp(-t*6.9/(T*.25))*.12
    o*=(1-np.exp(-t/.03))[:,None]; return o/np.sqrt((o**2).sum(0))
IR=ir()
def piece(name,bpc,chords,seed,mel,oct_,dens,padv,dur_m):
    g=np.random.default_rng(seed); n=int(len(chords)*bpc*SR); tail=int(9*SR); dry=np.zeros((n+tail+20*SR,2)); wet=dry.copy()
    def put(x,t,v,pan=0,send=.5,att=0,L=None,rel=1.5):
        x=x.copy()
        if L: k=min(len(x),int((L+rel)*SR)); x=x[:k]; e=np.ones(k); r=min(k,int(rel*SR)); e[-r:]*=np.cos(np.linspace(0,np.pi/2,r))**2; x*=e[:,None]
        if att: a=min(len(x),int(att*SR)); x[:a]*=(np.sin(np.linspace(0,np.pi/2,a))**2)[:,None]
        p=np.array([np.cos((pan+1)*np.pi/4),np.sin((pan+1)*np.pi/4)])*1.41; i=int(max(t,0)*SR); x=x*p*v; e=min(len(dry),i+len(x)); dry[i:e]+=x[:e-i]*(1-send*.5); wet[i:e]+=x[:e-i]*send
    last=None
    for c,(root,tones) in enumerate(chords):
        t0=c*bpc
        # strings: quiet, overlapping bows
        v=[root]+sorted(m for m in tones if 52<=m<=69)[:3]
        for j,m in enumerate(v):
            x=lp(note('str',m),1500 if j else 700); put(x,t0-.6+g.uniform(0,.5),padv*(.9 if j==0 else .55)*g.uniform(.85,1.1),(-.5,.1,.45,-.2)[j%4],.75,2.2,min(bpc+.8,len(x)/SR-2.2),2.4)
        # low piano on the turn of the harmony
        put(lp(note('piano',root+(12 if root<41 else 0)),1100),t0+g.uniform(0,.03),.20*g.uniform(.8,1.1),-.15,.5)
        # a melody that breathes: phrases of a few chord tones, stepwise where possible, then silence
        if g.random()<dens or c%4==0:
            T=t0+g.choice([.5,1.0,1.5])*bpc/8; k=int(g.integers(2,6)); pool=[m+oct_ for m in tones if m>=60]
            for q in range(k):
                w=[np.exp(-abs((m-(last or 72+oct_)))/3.2)*(.25 if m==last else 1) for m in pool]; m=pool[g.choice(len(pool),p=np.array(w)/sum(w))]; last=m; vel=g.uniform(.6,1)*(1-.10*q); x=note(mel,m); x=lp(x,2600 if mel=='piano' else 5200)
                put(x,T+g.normal(0,.018),(.26 if mel=='piano' else .20)*vel,.2+g.uniform(-.2,.2),.62)
                if g.random()<.22: put(lp(note('harp',m+12 if m<77 else m),4200),T+bpc/16*g.choice([1,2]),.055*vel,-.5,.9)
                T+=bpc/8*g.choice([1,1,1.5,2,3]); 
                if T>t0+bpc*1.1: break
        elif g.random()<.6: 
            for q,m in enumerate(sorted(g.choice(tones,3,replace=False))): put(lp(note('harp',m+(12 if m<60 else 0)),3800),t0+bpc*.5+q*bpc/16+g.normal(0,.012),.075,.5-q*.25,.85)
    W=np.stack([fftconvolve(wet[:,k],IR[:,k])[:len(wet)] for k in range(2)],1); y=dry*.8+W*.75; y=sosfilt(butter(2,32/(SR/2),'high',output='sos'),y,axis=0)
    z=y[:n].copy(); r=y[n:n+min(n,len(y)-n)]; z[:len(r)]+=r      # wrap the tail → seamless loop
    z*=.5/np.abs(z).max(); rms=20*np.log10(np.sqrt((z**2).mean())); p=f'{OUT}/{name}.m4a'
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','aac','-b:a','144k',p],input=np.concatenate([z,z[:SR//2]]).astype('f4').tobytes()   # half a second past the seam so the loop region is exactly periodic
     ); print(name,'sec',round(n/SR,1),'rms dB',round(rms,1),os.path.getsize(p)//1024,'KB'); np.save(f'{os.path.dirname(OUT)}/../out/{name}.npy',z[::8].astype('f4'))
# chords: (bass, [tones]) in MIDI. suspended, open, slow
D=[(38,[57,60,64,65,69,72,76]),(34,[53,57,62,65,69,74]),(41,[57,60,65,67,72,76]),(36,[55,60,62,67,69,74]),(43,[58,62,65,69,74,77]),(38,[57,62,64,69,72,77]),(34,[58,62,65,72,74,77]),(33,[55,62,64,69,74,76])]
E=[(40,[59,64,66,71,74,78]),(36,[55,59,64,67,71,76]),(43,[59,62,66,69,74,78]),(38,[57,62,64,69,74,76]),(45,[57,60,64,71,72,76]),(40,[55,59,66,71,74,79]),(36,[60,64,66,71,76,78]),(35,[54,59,64,69,71,76])]
F=[(34,[53,56,61,65,68,72]),(42,[54,58,61,65,70,73]),(37,[56,61,63,68,72,75]),(44,[56,60,63,70,72,75]),(39,[54,58,61,65,70,75]),(34,[56,61,65,68,72,77]),(42,[58,61,66,68,73,77]),(41,[53,60,63,68,70,75])]
piece('music_shore',9.0,D+D[:4]+[D[4],D[5],D[1],D[7]],7,'piano',0,.62,.13,0)
piece('music_lake',10.5,E+E[:4]+[E[4],E[1],E[3],E[7]],12,'vib',0,.55,.15,0)
piece('music_night',11.0,F+[F[0],F[3],F[2],F[4],F[1],F[5],F[6],F[7]],23,'piano',0,.5,.16,0)
