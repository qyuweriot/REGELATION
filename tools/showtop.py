import json,sys
f,n=sys.argv[1],int(sys.argv[2]) if len(sys.argv)>2 else 3; o=int(sys.argv[3]) if len(sys.argv)>3 else 0
for i,l in enumerate(open(f)):
    if i<o or i>=o+n: continue
    x=json.loads(l); print(f"#{i} score {x['score']:.1f} runs {x.get('runs')} pushes {x['pushes']} bits {x['bits']} [{x['detail']}] states {x['states']} needs {x['without']}  sol {x['sol']} ev {x['ev']}")
    H=len(x['terrain']); 
    for j,r in enumerate(x['terrain']): print('   ',' '.join(c.rjust(3)+('*' if False else '') for c in r.split()),'  y',H-1-j)
    print('    ice',x['ice'],'start',x['start'])
