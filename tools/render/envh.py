import numpy as np
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def soft(t,lo,hi,k):
    """clip without the crease a hard clip leaves in the slope: low sun finds it as a ruled line across the snow"""
    t=lo+k*np.logaddexp(0,(t-lo)/k); return hi-k*np.logaddexp(0,(hi-t)/k)
def lake(L): return .8 if sum(r.count('I') for r in L['terrain'])>8 else 0.
def band(x,y,f,s): # cheap band noise from rotated sines
    t=0
    for k in range(5):
        a=k*2.399+s; t=t+np.sin((x*np.cos(a)+y*np.sin(a))*f*(1+.23*k)+s*7.3*k+np.sin((x*np.sin(a)-y*np.cos(a))*f*.7+k)*.9)
    return t/5
def bay(XX,YY,k):
    """the shore only ever steps back from the board: bays, never a spit across a cell"""
    return (.10+.24*k/.8)*soft(band(XX,YY,.85,17.)*1.5+.15,0,1,.06)
def board_sd(XX,YY,W,H,sn=None,k=0.):
    """signed distance to the clearing: a rounded rectangle whose rim wanders, so the snow never meets it along a ruled line"""
    R=.30+.22*k; qx=np.abs(XX-W/2)-W/2+R; qy=np.abs(YY-H/2)-H/2+R; sd=np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-R
    if sn is None: return sd
    return sd-.02+(.105+.075*k)*sn(XX,YY,1.05-.2*k,11.)+.035*sn(XX,YY,3.4,5.)-bay(XX,YY,k)
def rocks(W,H,L):
    """a few half-buried boulders shouldering up to the clearing: (x,y,r,seed)"""
    r=np.random.default_rng(L.get('seed',7)*17+9+1000*L.get('look',{}).get('rockSalt',0)); out=[]; n=L.get('look',{}).get('rocks',3)
    g=[t.split() for t in L.get('terrain',[])][::-1]; high=[(i,j,int(c[1:])) for j,t in enumerate(g) for i,c in enumerate(t) if c[0]!='V' and int(c[1:])>=1]
    for q in range(160):
        if len(out)>=n: break
        side=r.choice([0,0,1,1,2,2]); R_=r.uniform(.52,.86) if side!=3 else r.uniform(.25,.36); gp=R_*1.02+r.uniform(.02,.25); t=r.uniform(-.05,1.05)
        x,y={0:(t*W,H+gp),1:(-gp,.35*H+t*.65*H),2:(W+gp,.25*H+t*.75*H),3:(t*W,-gp-.25)}[int(side)]
        if any(np.hypot(x-a[0],y-a[1])<2.0+R_ for a in out): continue
        if any(top>=1 and max(i-x,x-i-1,j-y,y-j-1,0)<R_*1.35 for i,j,top in high): continue      # on the bank of a terrace a boulder drowns in the slope and reads as a stump
        out.append((x,y,R_,int(r.integers(1e6))))
        if r.random()<.5 and R_>.68:      # a lesser one leans on a big one; nothing small enough to read as a chip
            a=r.uniform(0,6.28); s=R_*r.uniform(.46,.56); x2,y2=x+np.cos(a)*(R_+s*.7),y+np.sin(a)*(R_+s*.7)
            if max(-x2,x2-W,-y2,y2-H)>s*1.05 and y2>.2 and not any(max(i-x2,x2-i-1,j-y2,y2-j-1,0)<s*1.35 for i,j,_ in high): out.append((x2,y2,s,int(r.integers(1e6)))); n+=1
    return out
def env_height(XX,YY,W,H,hb,L,rng,far=False):
    """height of the land around the board; analytic noise so both meshes agree"""
    sn=band
    sd=board_sd(XX,YY,W,H,sn,lake(L)); d=np.maximum(sd,0)
    # board height continued outward, smoothed
    acc=0;ws=0
    for i in range(W):
        for j in range(H):
            if 0<i<W-1 and 0<j<H-1: continue
            w=1/((XX-i-.5)**2+(YY-j-.5)**2+.32)**2.1; acc=acc+w*max(hb[i,j],0); ws=ws+w
    base=acc/ws
    fr=1-ss(-1.5,1.0,YY)          # toward camera
    n_=sn(XX,YY,.62,6.); m_=soft(.62+1.25*sn(XX,YY,.47,6.)+.35*n_,.24,1.7,.16); curb=(.36-.17*fr)*m_+.015                      # wind has heaped it unevenly
    f2=ss(.35,-.10,YY)*ss(-1.2,.2,XX)*ss(W+1.2,W-.2,XX)      # keep the near faces of the terraces clear
    b=base*np.exp(-np.maximum(d-.8*(1-f2),0)/(1.6-.8*fr-.62*f2))*(1-.86*f2*ss(.12,.55,base))+curb*ss(-.02,.50+.26*sn(XX,YY,.8,9.),d)*(1+.25*sn(XX,YY,1.3,1.))
    b=b+(.10+.07*n_)*np.exp(-d/.17)*f2*ss(.45,.9,base)      # powder settled against the foot of the near walls
    b=b+.10*sn(XX,YY,.55,2.)*ss(.3,2,d)+.03*sn(XX,YY,2.6,4.)*ss(.1,.8,d)
    for (x,y,r_,_) in rocks(W,H,L): b=b+.26*r_*np.exp(-((XX-x)**2+(YY-y)**2)/(1.5*r_)**2)*ss(-.05,.35,d)   # drift banked against each boulder
    back=ss(1.5,16,YY-H); side=ss(2,14,np.maximum(-XX,XX-W))
    b=b+L.get('hill',1.0)*(2.4*back+1.3*side*(1-fr))+.8*sn(XX,YY,.13,3.)*ss(4,20,d)*(1-fr)
    b=b-.6*fr*ss(.8,5,d)
    return b
