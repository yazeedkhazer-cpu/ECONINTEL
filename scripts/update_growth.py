#!/usr/bin/env python3
"""Refresh economic growth observations only; manual surveys are preserved."""
import json, math, os, re
from pathlib import Path
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from update_inflation import get_source, KEY
OUT=Path(__file__).resolve().parents[1]/'data'/'growth-latest.json'

def main():
    if not KEY:
        raise SystemExit("FRED_API_KEY missing; existing data preserved")
    data=json.loads(OUT.read_text(encoding='utf8'))
    old=data['series']
    with ThreadPoolExecutor(max_workers=5) as pool:
        results=dict(pool.map(get_source,data['catalog']))
    connected=0
    for spec in data['catalog']:
        k=spec['id']
        r=results[k]
        history=r.get('history',[])
        pattern=r'\d{4}-Q[1-4]' if spec['frequency']=='quarterly' else r'\d{4}-(0[1-9]|1[0-2])'
        valid=r.get('status')=='connected' and len(history)>1 and all(re.fullmatch(pattern,p) and isinstance(v,(int,float)) and math.isfinite(v) and v>0 for p,v in history) and all(history[i][0]>history[i-1][0] for i in range(1,len(history)))
        if valid and history[-1][0]>=old.get(k,{}).get('period',''):
            results[k]={**r,'sourceMode':'FRED API'}
            connected+=1
        else:
            results[k]={**old.get(k,{}),'status':'stale','error':'Refresh unavailable or incomplete'}
    if not connected:
        raise SystemExit("No new verified series; existing snapshot preserved")
    data.update(series=results,mode='automatic',generatedAt=datetime.now(timezone.utc).isoformat())
    tmp=OUT.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    os.replace(tmp,OUT)
    print(f"Updated {connected}/{len(results)} growth series")

if __name__=='__main__':
    main()
