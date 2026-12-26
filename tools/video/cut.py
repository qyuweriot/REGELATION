"""Cuts the recorded boards together: one file per board, and the full run with chapter cards and one unbroken soundtrack.
 python3 tools/video/cut.py plan   -> $VID_WORK/play/*.cue.json (for sfx.mjs) and plan.json
 python3 tools/video/cut.py make outdir"""
import sys,os,json,re,subprocess as sp
from concurrent.futures import ThreadPoolExecutor
W=os.environ['VID_WORK']+'/';P=W+'play/';PRE=4.;ROOT=os.path.dirname(os.path.abspath(__file__))+'/../../'
ids=[f'{i:02d}' for i in range(1,100) if os.path.exists(P+f'{i:02d}.json')];B={i:json.load(open(P+i+'.json')) for i in ids};CH=json.load(open(P+'chapters.json'))
def run(*a): sp.run(a,check=True)
def plan():
    t=0.;cues=[];parts=[];title=json.load(open(ROOT+'levels/01.json'))['look']
    def card(k,look,i):
        nonlocal t; cues.append([t,'scene',look,i]);parts.append(f'card_{k}');t+=4.
    card(0,title,0)
    for i in ids:
        b=B[i];n=int(i)
        for k,c in enumerate(CH):
            if c['a']==n: card(k+1,b['look'],n-1)
        L=b['frames']/60;cues+=[[t+c[0],*c[1:]] for c in b['cues']];cues.append([t+L-.02,'slide',0]);parts.append(i);t+=L
        json.dump(dict(seconds=L+PRE,cues=[[0,'scene',b['look'],n-1]]+[[c[0]+PRE,*c[1:]] for c in b['cues'] if c[1]!='scene'],tail=.6),open(P+i+'.cue.json','w'))
    json.dump(dict(seconds=t+1.5,cues=cues,tail=2.5),open(P+'all.cue.json','w'));json.dump(dict(parts=parts,seconds=t),open(P+'plan.json','w'));print(len(parts),'parts',round(t/60,2),'min')
def lufs(f): return float(re.findall(r'I:\s+(-?[\d.]+) LUFS',sp.run(['ffmpeg','-hide_banner','-nostats','-i',f,'-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr)[-1])
X=['-c:v','libx264','-preset','medium','-crf','19','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-g','120','-video_track_timescale','15360','-an']
def video(p):
    o=P+p+'.cut.mp4'
    if p.startswith('card'): run('ffmpeg','-v','error','-y','-i',W+f'shots/{p}.mp4','-loop','1','-framerate','60','-t','4','-i',P+p+'.png','-filter_complex',f"[1]format=rgba,fade=in:st=0.35:d=0.8:alpha=1[c];[0]scale=1920:1080:flags=lanczos[a];[a][c]overlay=format=auto,fade=in:st=0:d={1.0 if p=='card_0' else 0.5},fade=out:st=3.5:d=0.5,format=yuv420p",'-t','4',*X,o)
    else: L=B[p]['frames']/60;run('ffmpeg','-v','error','-y','-i',P+p+'.v.mp4','-vf',f'fade=in:st=0:d=0.4,fade=out:st={L-.55:.3f}:d=0.55',*X,o)
    return p
def make(out):
    os.makedirs(out,exist_ok=True);pl=json.load(open(P+'plan.json'))
    with ThreadPoolExecutor(3) as ex: list(ex.map(video,[p for p in pl['parts'] if not os.path.exists(P+p+'.cut.mp4')]))
    # one gain for everything, so the boards keep their loudness relative to each other
    g=-18-lufs(P+'all.wav');af=f'volume={g:.2f}dB,alimiter=limit=0.84:level=false:attack=4:release=120,aresample=48000';A=['-c:a','aac','-b:a','192k','-movflags','+faststart']
    def one(i):
        n=re.sub(r'\s','',B[i]['name']);run('ffmpeg','-v','error','-y','-i',P+i+'.cut.mp4','-ss',str(PRE),'-i',P+i+'.wav','-map','0:v','-map','1:a','-c:v','copy','-af','afade=in:d=0.3,'+af,*A,'-shortest','-metadata',f'title=復氷 {i} {B[i]["name"]}',f'{out}/{i}_{n}.mp4')
    with ThreadPoolExecutor(4) as ex: list(ex.map(one,ids))
    open(P+'list.txt','w').write(''.join(f"file '{P}{p}.cut.mp4'\n" for p in pl['parts']));t=0;m=';FFMETADATA1\ntitle=復氷 全面プレイ\n'
    for p in pl['parts']:
        L=4. if p.startswith('card') else B[p]['frames']/60;name='題' if p=='card_0' else CH[int(p[5:])-1]['name'] if p.startswith('card') else f'{p} {B[p]["name"]}';m+=f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={int(t*1000)}\nEND={int((t+L)*1000)}\ntitle={name}\n';t+=L
    open(P+'meta.txt','w').write(m)
    run('ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',P+'list.txt','-i',P+'all.wav','-i',P+'meta.txt','-map','0:v','-map','1:a','-map_metadata','2','-c:v','copy','-af',af,*A,'-shortest',out+'/00_全面通し.mp4');print('gain',round(g,1),'dB ->',lufs(out+'/00_全面通し.mp4'),'LUFS')
plan() if sys.argv[1]=='plan' else make(sys.argv[2])
