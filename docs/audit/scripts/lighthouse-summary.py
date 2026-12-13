import json,sys
for f in sys.argv[1:]:
    d=json.load(open(f,encoding='utf-8'))
    c=d['categories']; a=d['audits']
    print('==',f, d['configSettings'].get('formFactor'), d['finalDisplayedUrl'])
    print(' scores:', {k:round(v['score']*100) if v['score'] is not None else None for k,v in c.items()})
    for k in ['first-contentful-paint','largest-contentful-paint','total-blocking-time','cumulative-layout-shift','speed-index','interactive','server-response-time','total-byte-weight','dom-size']:
        if k in a: print(f'  {k}: {a[k].get("displayValue")}')
    print('  LCP element:', (a.get('largest-contentful-paint-element',{}).get('details',{}).get('items') or [{}])[0].get('items',[{}])[0].get('node',{}).get('snippet','')[:120] if a.get('largest-contentful-paint-element',{}).get('details') else '')
    fails=[(k,v['title'],v.get('displayValue','')) for k,v in a.items() if v.get('score') is not None and v['score']<0.9 and v.get('scoreDisplayMode') in ('binary','numeric','metricSavings')]
    for k,t,dv in fails[:40]: print('   x',k,'|',t[:70],'|',dv)
    net=a['network-requests']['details']['items']
    net=sorted(net,key=lambda r:-r.get('transferSize',0))[:12]
    for r in net: print('   net', round(r.get('transferSize',0)/1024),'KB', r.get('resourceType'), r['url'].replace('http://localhost:3302','')[:80])
