#!/usr/bin/env python3
"""Refresh FRED economic growth and public ISM survey releases; never invent readings."""
import json, math, os, re, calendar, urllib.request, urllib.parse
from html.parser import HTMLParser
from pathlib import Path
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from update_inflation import get_source, KEY
OUT=Path(__file__).resolve().parents[1]/'data'/'growth-latest.json'


class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables=[]; self.table=None; self.row=None; self.cell=None
    def handle_starttag(self, tag, attrs):
        if tag=='table' and self.table is None: self.table=[]
        elif self.table is not None and tag=='tr': self.row=[]
        elif self.row is not None and tag in ('td','th'): self.cell=[]
    def handle_data(self, text):
        if self.cell is not None: self.cell.append(text)
    def handle_endtag(self, tag):
        if tag in ('td','th') and self.cell is not None:
            self.row.append(' '.join(' '.join(self.cell).split())); self.cell=None
        elif tag=='tr' and self.row is not None:
            self.table.append(self.row); self.row=None
        elif tag=='table' and self.table is not None:
            self.tables.append(self.table); self.table=None

def parse_ism(html, sector, period):
    parser=Tables(); parser.feed(html)
    y,m=map(int,period.split('-'))
    expected=f"{calendar.month_abbr[m]} {y}"
    prev_m=12 if m==1 else m-1
    previous=f"{calendar.month_abbr[prev_m]} {y-(m==1)}"
    output={}
    for table in parser.tables:
        if len(table)<3: continue
        header=' '.join(table[0]).lower()
        kind='pmi' if f'{sector} pmi' in header and 'month' in header else 'orders' if 'new orders' in header and 'index' in header and 'higher' in header else None
        if not kind: continue
        rows={}
        for row in table[1:]:
            if len(row)<2: continue
            stamp=' '.join(row[0].split())
            if not re.fullmatch(r'[A-Za-z]{3} \d{4}',stamp): continue
            try: val=float(row[-1].strip().replace('%',''))
            except ValueError: continue
            if 0<=val<=100: rows[stamp]=val
        if expected in rows and previous in rows and kind not in output:
            output[kind]=(rows[expected], rows[previous])
    # The historical PMI table may have two month/value pairs per row.
    for table in parser.tables:
        if len(table)<3: continue
        for pos, header in enumerate(table[:3]):
            h=' '.join(header).lower()
            if f'{sector} pmi' not in h or 'month' not in h: continue
            rows={}
            for row in table[pos+1:]:
                for i in range(0,len(row)-1,2):
                    stamp=' '.join(row[i].split())
                    if re.fullmatch(r'[A-Za-z]{3} \d{4}',stamp):
                        try: val=float(row[i+1].strip().replace('%',''))
                        except ValueError: continue
                        if 0<=val<=100: rows[stamp]=val
            if expected in rows and previous in rows:
                output['pmi']=(rows[expected],rows[previous])
    if set(output)!={'pmi','orders'}: raise ValueError('ISM table/period missing')
    return output

def fetch_html(url):
    req=urllib.request.Request(url,headers={'User-Agent':'ECONINTEL research data refresh/2.0'})
    with urllib.request.urlopen(req,timeout=25) as response:
        return response.read(4_000_000).decode('utf-8',errors='replace')

class ReleaseLinks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.href=None; self.links=[]; self.label=[]
    def handle_starttag(self,tag,attrs):
        if tag=='a':
            self.href=dict(attrs).get('href'); self.label=[]
    def handle_data(self,text):
        if self.href: self.label.append(text)
    def handle_endtag(self,tag):
        if tag=='a' and self.href:
            self.links.append((self.href,' '.join(self.label))); self.href=None

def syndicated_report(sector,period):
    index='https://www.prnewswire.com/news/institute-for-supply-management/'
    p=ReleaseLinks(); p.feed(fetch_html(index))
    year,month=map(int,period.split('-'))
    label=f'{calendar.month_name[month]} {year}'
    for href,title in p.links:
        url=urllib.parse.urljoin(index,href)
        if urllib.parse.urlparse(url).hostname!='www.prnewswire.com': continue
        if f'{sector}-pmi-report-' not in url or f'{calendar.month_name[month].lower()}-{year}-ism-' not in url: continue
        html=fetch_html(url)
        if not re.search(r'Institute for Supply Management',html,re.I): continue
        return parse_ism(html,sector,period),url
    raise ValueError('Dated syndicated ISM release not available')

def refresh_surveys(surveys, now=None):
    now=now or datetime.now(timezone.utc)
    out={s['id']:dict(s) for s in surveys}
    # Latest complete reference month; before its publication, retain a verified prior release.
    m=now.month-1 or 12; y=now.year-(now.month==1)
    period=f'{y}-{m:02}'
    for sector,slug,ids in [('manufacturing','pmi',('ismman','ismmanorders')),('services','services',('ismservices','ismservicesorders'))]:
        url=f'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-pmi-reports/{slug}/{calendar.month_name[m].lower()}/'
        try:
            try:
                vals=parse_ism(fetch_html(url),sector,period)
            except Exception:
                vals,url=syndicated_report(sector,period)
            for sid,kind in zip(ids,('pmi','orders')):
                old=out[sid]; value,previous=vals[kind]
                if period<old.get('period',''): raise ValueError('Older survey')
                out[sid]={**old,'period':period,'value':value,'previous':previous,'url':url,'status':'connected','sourceMode':'ISM public report','checkedAt':now.isoformat(),'release':old.get('release') if old.get('period')==period else None}
        except Exception as ex:
            print(f'ISM {sector}: {type(ex).__name__}; no unverified reading published')
            for sid in ids:
                old=out[sid]
                # A prior successfully verified reading remains valid until next release normally due.
                prior=old.get('status')=='connected' and old.get('period','')<period and now.day<=5
                out[sid]={**old,'status':'connected' if prior else 'stale' if old.get('value') is not None else 'missing','checkedAt':now.isoformat()}
    return list(out.values())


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
        valid=r.get('status')=='connected' and len(history)>1 and all(re.fullmatch(pattern,p) and isinstance(v,(int,float)) and math.isfinite(v) and (v>0 or spec['role'] in ('signed','contribution','rate')) for p,v in history) and all(history[i][0]>history[i-1][0] for i in range(1,len(history)))
        if valid and history[-1][0]>=old.get(k,{}).get('period',''):
            results[k]={**r,'sourceMode':'FRED API'}
            connected+=1
        else:
            results[k]={**old.get(k,{}),'status':'stale','error':'Refresh unavailable or incomplete'}
    if not connected:
        raise SystemExit("No new verified series; existing snapshot preserved")
    data.update(series=results,surveys=refresh_surveys(data.get('surveys',[])),mode='automatic',generatedAt=datetime.now(timezone.utc).isoformat())
    tmp=OUT.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    os.replace(tmp,OUT)
    print(f"Updated {connected}/{len(results)} growth series")

if __name__=='__main__':
    main()
