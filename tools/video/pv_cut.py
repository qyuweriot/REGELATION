"""The trailer from its shots (shot.mjs pv_shots.mjs …), words and music.
 python3 tools/video/pv_cut.py cue            -> $VID_WORK/pv/cue.json for sfx.mjs
 python3 tools/video/pv_cut.py make out.mp4 [WxH]"""
import sys,os,json,subprocess as sp
W=os.environ['VID_WORK']+'/';P=W+'pv/';FPS=30;BEAT=25
ORDER=[('s1',5),('s2',4.5),('s3',2.5),('s4',4),('s5',4),('m1',1),('m2',1),('m3',.5),('m4',.5),('m5',.5),('m6',.5),('s7',4),('s8',4),('s9',4)]
CROP={'s4':'2496:1404:32:0','s3':'2464:1386:0:0'}   # corners where the moving camera looks past the painted plate
# words: name, first beat, last beat, seconds of fade in, out
WORDS=[('w1',1.1,4.75,.7,.35),('w2',7.9,9.35,.35,.2),('w3',9.9,11.8,.35,.2),('w4',12.15,13.3,.12,.2),('w5',14.2,15.8,.2,.2),('w6',16.6,19.7,.35,.25),('w7',24.5,27.75,.5,.12),('t1',32.4,36.2,.9,.0),('t2',33.3,36.2,.9,.0)]
def spans():
    a=0
    for n,b in ORDER: f0,f1=round(a*BEAT),round((a+b)*BEAT);yield n,f0,f1;a+=b
def cue():
    out=[]
    for n,f0,f1 in spans():
        j=json.load(open(W+f'shots/{n}.json'));T=f0/FPS
        for c in j['cues']:
            if c[0]<(f1-f0)/FPS-.02 and c[1]!='scene': out.append([T+c[0],*c[1:]])
        out.append([f1/FPS-.01,'slide',0])
    look={'wind':.55,'music':0};out=[[0,'scene',look,3]]+sorted(out,key=lambda c:c[0])
    json.dump(dict(seconds=30.6,cues=out,volume=dict(master=1,ambient=.62,effects=.8,music=0)),open(P+'cue.json','w'));print([(round(c[0]/ (BEAT/FPS),2),c[2]['name']) for c in out if c[1]=='play'])
def make(out,res='2560x1440'):
    w,h=map(int,res.split('x'));inp=[];f=[];lab=''
    for i,(n,f0,f1) in enumerate(spans()):
        inp+=['-i',W+f'shots/{n}.mp4'];f.append(f'[{i}]trim=end_frame={f1-f0},setpts=PTS-STARTPTS{",crop="+CROP[n] if n in CROP else ""},scale={w}:{h}:flags=lanczos,setsar=1,format=yuv420p[v{i}]');lab+=f'[v{i}]'
    k=len(ORDER);f.append(f'{lab}concat=n={k}:v=1[c]');cur='c'
    for j,(n,b0,b1,fi,fo) in enumerate(WORDS):
        t0,t1=b0*BEAT/FPS,min(30,b1*BEAT/FPS);inp+=['-loop','1','-framerate',str(FPS),'-t',f'{t1-t0+.05:.3f}','-i',P+f'{n}.png']
        f.append(f'[{k+j}]format=rgba,scale={w}:{h},fade=in:st=0:d={fi}:alpha=1'+(f',fade=out:st={t1-t0-fo:.3f}:d={fo}:alpha=1' if fo else '')+f',setpts=PTS+{t0:.4f}/TB[w{j}]');f.append(f'[{cur}][w{j}]overlay=eof_action=pass:format=auto[o{j}]');cur=f'o{j}'
    f.append(f'[{cur}]fade=in:st=0:d=0.45,fade=out:st=29.15:d=0.8,format=yuv420p[v]')
    a=k+len(WORDS);inp+=['-i',P+'music2.wav','-i',P+'sfx.wav']
    f.append(f'[{a}]volume=-1dB[m];[{a+1}]volume=2.5dB[s];[m][s]amix=inputs=2:normalize=0:duration=first,afade=out:st=28.9:d=1.1,alimiter=limit=0.89:level=false:attack=3:release=120,aresample=48000[a]')
    sp.run(['ffmpeg','-v','error','-y',*inp,'-filter_complex',';'.join(f),'-map','[v]','-map','[a]','-t','30','-r',str(FPS),'-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','320k','-movflags','+faststart','-metadata','title=復氷 PV',out],check=True)
cue() if sys.argv[1]=='cue' else make(*sys.argv[2:])
