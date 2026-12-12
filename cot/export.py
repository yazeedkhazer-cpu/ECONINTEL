"""Generate public static snapshots for GitHub Pages. Preserve last successful snapshots."""
import json
from pathlib import Path
from datetime import datetime, timedelta, timezone
import server
OUT=Path(__file__).parent/'api';OUT.mkdir(exist_ok=True)
def save(name,fn):
 p=OUT/(name+'.json')
 try:
  data=fn(); payload={'ok':True,'data':data,'generated_at':datetime.now(timezone.utc).isoformat()}
 except Exception as e:
  print(name, type(e).__name__, str(e))
  if p.exists() and json.loads(p.read_text()).get('ok'):return
  payload={'ok':False,'error':str(e)}
 p.write_text(json.dumps(payload,ensure_ascii=False,indent=2),encoding='utf-8')
def weekly():
 cot=server.get_cot(); prices={}; warnings=[]
 try:
  # The uploaded source provides only a 3-month price series; do not invent earlier closes.
  prices=server.get_daily_price_series()
 except Exception as e: warnings.append(str(e))
 rows=[]
 for w in cot['weeks']:
  d=datetime.strptime(w['date'],'%Y-%m-%d').date(); monday=d-timedelta(days=d.weekday()); friday=monday+timedelta(days=4)
  matched=next((x.isoformat() for x in (friday,friday-timedelta(days=1),friday-timedelta(days=2)) if x.isoformat() in prices),None)
  rows.append({**w,'net':w['long']-w['short'],'weekly_close_date':matched,'weekly_close':prices.get(matched),'price_match':'friday' if matched==friday.isoformat() else 'earlier_same_week' if matched else 'unavailable'})
 return {'rows':rows,'audit':{'checked_weeks':len(rows),'matched_closes':sum(r['weekly_close'] is not None for r in rows),'errors':[],'warnings':warnings+['Price coverage is limited to available reference history.']}}
if __name__=='__main__':
 save('cot',server.get_cot);save('oi',lambda:server.get_daily_oi(force=True));save('daily-analysis',server.get_daily_analysis);save('weekly-review',weekly)
