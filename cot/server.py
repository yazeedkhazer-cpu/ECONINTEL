"""Gold Weekly Bias V5: local server, official CFTC API; Python standard library only."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.request import Request, urlopen
from urllib.parse import urlencode, quote, urlsplit, parse_qs
from datetime import datetime, timedelta, timezone, date
from zoneinfo import ZoneInfo
import json, os, re, subprocess, tempfile, time, threading
from urllib.error import HTTPError, URLError
from pathlib import Path

ROOT=Path(__file__).resolve().parent
URL='https://publicreporting.cftc.gov/resource/72hh-3qpy.json'

def pick(row,*patterns):
    for pattern in patterns:
        for key,value in row.items():
            if re.fullmatch(pattern,key,re.I):return value
    return None

def get_cot():
    query={"$where":"cftc_contract_market_code = '088691'", "$order":"report_date_as_yyyy_mm_dd DESC", "$limit":"262"}
    req=Request(URL+'?'+urlencode(query),headers={'User-Agent':'GoldWeeklyBias/0.2','Accept':'application/json'})
    with urlopen(req,timeout=18) as response: rows=json.load(response)
    if len(rows)<6:raise ValueError('لم يتم العثور على تقارير كافية للذهب')
    result=[]
    for r in rows:
        date=pick(r,'report_date_as_yyyy_mm_dd')
        oi=pick(r,'open_interest_all')
        long=pick(r,'m_money_positions_long_all','m_money_positions_long.*')
        short=pick(r,'m_money_positions_short_all','m_money_positions_short.*')
        if any(x is None for x in (date,oi,long,short)):
            raise ValueError('أسماء حقول CFTC تغيّرت؛ لن نعرض أرقامًا غير متحقّق منها. الحقول: '+', '.join(r.keys()))
        result.append({'date':str(date)[:10],'oi':int(float(oi)),'long':int(float(long)),'short':int(float(short))})
    if any(result[i]['date']<=result[i+1]['date'] for i in range(len(result)-1)):raise ValueError('ترتيب تقارير CFTC غير صحيح')
    return {'weeks':list(reversed(result)),'current':result[0],'previous':result[1],'source':URL,'type':'Disaggregated Futures Only','contract':'088691'}



def get_reference_prices():
    """Unofficial Yahoo GC=F daily close reference; not CME official settlement."""
    url='https://query1.finance.yahoo.com/v8/finance/chart/GC%3DF?range=3mo&interval=1d'
    req=Request(url,headers={'User-Agent':'Mozilla/5.0 GoldWeeklyBias/0.3','Accept':'application/json'})
    with urlopen(req,timeout=16) as resp: raw=json.load(resp)
    chart=raw['chart']['result'][0]
    dates=chart['timestamp']; closes=chart['indicators']['quote'][0]['close']
    series={datetime.fromtimestamp(t,timezone.utc).strftime('%Y-%m-%d'):float(v) for t,v in zip(dates,closes) if v is not None}
    cot=get_cot()
    selected=[]
    for item in (cot['previous'],cot['current']):
        date=item['date']
        if date not in series: raise ValueError('لا يوجد سعر مطابق لتاريخ COT '+date+'؛ لن نستبدله بسعر يوم آخر')
        selected.append({'date':date,'close':round(series[date],3)})
    return {'prices':selected,'symbol':'GC=F','source':'Yahoo Finance chart API (unofficial reference)', 'warning':'هذه أسعار إغلاق مرجعية وليست تسويات CME الرسمية؛ لا تُستخدم لإصدار توصية تداول مؤكدة.'}


# CME daily bulletin: best-effort public access; never fabricate missing days.
CME_PDF='https://www.cmegroup.com/daily_bulletin/current/Section62_Metals_Futures_Products.pdf'
OI_STORE=ROOT/'gc_daily_oi.json'
OI_LOCK=threading.Lock()
OI_LAST_CHECK=0
OI_CHECK_INTERVAL=6*3600

def extract_gc_from_pdf(pdf_bytes):
    if not pdf_bytes.startswith(b'%PDF'):raise ValueError('استجابة CME ليست PDF')
    # On Windows a still-open NamedTemporaryFile may be locked against pdftotext.
    # Close it before starting the external process, then clean it up reliably.
    fd, pdf_path = tempfile.mkstemp(suffix='.pdf')
    try:
        with os.fdopen(fd, 'wb') as tmp:
            tmp.write(pdf_bytes)
        try:
            result = subprocess.run(
                ['pdftotext', '-layout', pdf_path, '-'],
                capture_output=True, text=True, timeout=25, check=False
            )
        except FileNotFoundError:
            raise ValueError('يلزم تثبيت pdftotext لقراءة تقرير CME')
        if result.returncode != 0:
            detail = (result.stderr or '').strip()[:350]
            raise ValueError('تعذرت قراءة PDF بواسطة pdftotext: ' + (detail or f'exit {result.returncode}'))
        output = result.stdout
        if not output.strip():
            raise ValueError('تقرير CME لم ينتج نصًا قابلًا للقراءة')
    finally:
        try:
            os.unlink(pdf_path)
        except OSError:
            pass
    date_match=re.search(r'(Mon|Tue|Wed|Thu|Fri),\s+([A-Za-z]{3})\s+(\d{1,2}),\s+(20\d{2})\s+PG62',output)
    total=re.search(r'^\s*TOTAL\s+GC FUT\s+(\d+)\s+(\d+)\s+(\d+)\s*([+-])\s*(\d+)\s*$',output,re.M)
    if not date_match or not total:raise ValueError('لم يمكن التحقق من تاريخ التقرير وسطر TOTAL GC FUT')
    date=datetime.strptime(' '.join(date_match.group(i) for i in (2,3,4)),'%b %d %Y').strftime('%Y-%m-%d')
    oi=int(total.group(3));delta=int(total.group(5))*(1 if total.group(4)=='+' else -1)
    if oi<=0 or abs(delta)>oi*2:raise ValueError('قراءة OI غير منطقية')
    volume=int(total.group(1))+int(total.group(2))
    header=output[:3000]
    status='preliminary' if re.search(r'\bPRELIMINARY\b',header,re.I) else 'final' if re.search(r'^\s*FINAL\s*$',header,re.I|re.M) else 'final_or_unknown'
    return {'date':date,'oi':oi,'reported_delta':delta,'volume':volume,'volume_source':CME_PDF,'volume_status':status,'source':'CME PG62 TOTAL GC FUT','status':status}

def previous_weekday(day):
    """Conservative comparison: skip weekends, never assume an unverified holiday."""
    d=datetime.strptime(day,'%Y-%m-%d').date()-timedelta(days=1)
    while d.weekday()>=5:
        d-=timedelta(days=1)
    return d.isoformat()

def audit_oi(item, previous, previous_price_date=None):
    day=item['date']
    previous_date=previous['date'] if previous else None
    prior_expected=previous_weekday(day)
    reported=item.get('reported_delta')
    delta=int(reported) if reported is not None else None
    # A missing weekday is not proof of an exchange holiday. Withhold comparison.
    comparable=previous_date==prior_expected and (previous_price_date is None or previous_price_date==previous_date)
    saved_delta=int(item['oi'])-int(previous['oi']) if comparable else None
    difference=delta-saved_delta if delta is not None and saved_delta is not None else None
    if previous is None:
        quality='no_prior'
    elif not comparable:
        quality='gap'
    elif delta is None:
        quality='missing_reported_delta'
    elif difference==0:
        quality='matched'
    else:
        quality='mismatch'
    base=int(item['oi'])-delta if delta is not None else None
    return {'oi_delta':delta,'oi_pct':round(100*delta/base,3) if base and base>0 else None,
            'oi_delta_source':'CME reported daily change' if delta is not None else 'unavailable',
            'oi_saved_delta':saved_delta,'oi_discrepancy':difference,
            'oi_mismatch':difference!=0 if difference is not None else None,
            'oi_reconciliation':quality,'oi_prior_saved_date':previous_date,
            'oi_expected_prior_date':prior_expected,'oi_status':item.get('status'),
            'oi_source':item.get('source'),'oi_previous_version':item.get('previous_version')}

def reconcile_preliminary_with_cot(records):
    """Only revise a provisional GC level when same-date CFTC and next-session CME agree."""
    try:
        payload=json.loads((ROOT/'api'/'cot.json').read_text(encoding='utf-8'))
        cot=payload['data']
        if not payload['ok'] or cot.get('contract')!='088691' or cot.get('type')!='Disaggregated Futures Only':
            return records
        verified={r['date']:int(r['oi']) for r in cot['weeks']}
    except (OSError,ValueError,KeyError,TypeError):
        return records
    ordered=sorted(records,key=lambda r:r['date'])
    for i,item in enumerate(ordered[:-1]):
        day=item['date']; nxt=ordered[i+1]; level=verified.get(day)
        if item.get('status')!='preliminary' or level is None or level==item['oi']:
            continue
        if previous_weekday(nxt['date'])!=day or nxt.get('status')=='preliminary' or nxt.get('reported_delta') is None:
            continue
        if int(nxt['oi'])-int(nxt['reported_delta'])!=level:
            continue
        # Keep the original observation in the audit rather than reuse a stale daily delta.
        item['previous_version']={k:item.get(k) for k in ('oi','reported_delta','status','source')}
        item['oi']=level
        item['reported_delta']=None
        item['status']='cftc_confirmed'
        item['source']='CFTC 088691 futures-only OI; corroborated by next-session CME reported change'
        item['source_url']='https://publicreporting.cftc.gov/resource/72hh-3qpy.json'
    return ordered

def get_daily_oi(force=False):
    global OI_LAST_CHECK
    with OI_LOCK:
        records=[]
        if OI_STORE.exists():
            try:records=json.loads(OI_STORE.read_text(encoding='utf-8'))
            except (ValueError,OSError):records=[]
        warning=None
        update_status='لم يتم فحص CME في هذا الطلب'
        if force or time.time()-OI_LAST_CHECK>OI_CHECK_INTERVAL:
            OI_LAST_CHECK=time.time()
            try:
                req=Request(CME_PDF,headers={'User-Agent':'Mozilla/5.0 (GoldWeeklyBias personal dashboard)','Accept':'application/pdf'})
                with urlopen(req,timeout=16) as response:
                    if int(response.headers.get('Content-Length','0') or 0)>5_000_000:raise ValueError('PDF كبير جدًا')
                    data=response.read(5_000_001)
                if len(data)>5_000_000:raise ValueError('PDF كبير جدًا')
                new=extract_gc_from_pdf(data)
                by_date={r['date']:r for r in records}
                previous=by_date.get(new['date'])
                update_status=('تقرير CME بتاريخ '+new['date']+' موجود مسبقًا؛ لا توجد قراءة ليوم جديد.' if previous and previous.get('oi')==new['oi'] else 'تم حفظ قراءة CME بتاريخ '+new['date']+' بقيمة OI '+str(new['oi']))
                if previous:
                    # Never downgrade final or independently corroborated levels.
                    if previous.get('status') in ('final','cftc_confirmed') and new.get('status')!='final':
                        new=previous
                    elif previous.get('volume_status')=='final' and new.get('volume_status')=='preliminary':
                        new=previous
                    elif previous.get('oi')!=new.get('oi') or previous.get('reported_delta')!=new.get('reported_delta'):
                        new['previous_version']={k:previous.get(k) for k in ('oi','reported_delta','status','source')}
                    elif previous.get('previous_version'):
                        new['previous_version']=previous['previous_version']
                    if previous.get('volume_status')=='final' and new.get('volume_status')!='final':
                        for key in ('volume','volume_status','volume_source'):
                            new[key]=previous.get(key)
                by_date[new['date']]=new
                records=reconcile_preliminary_with_cot(list(by_date.values()))
                OI_STORE.write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
            except Exception as e:
                warning='تعذر التحديث من CME: '+str(e)+'؛ نعرض البيانات المحفوظة فقط.'
                update_status=warning
        return {'days':records,'source':CME_PDF,'warning':warning,'update_status':update_status,'last_date':records[-1]['date'] if records else None,'historical_note':'التحديث الآلي يجمع الأيام من تاريخ تشغيله؛ التاريخ السابق يحتاج استيرادًا موثقًا.'}

def get_daily_price_series():
    """Yahoo GC=F reference closes, keyed by exchange-local trading date."""
    url='https://query1.finance.yahoo.com/v8/finance/chart/GC%3DF?range=6mo&interval=1d'
    req=Request(url,headers={'User-Agent':'Mozilla/5.0 GoldWeeklyBias/0.4','Accept':'application/json'})
    with urlopen(req,timeout=16) as resp: raw=json.load(resp)
    chart=raw['chart']['result'][0]
    timestamps=chart.get('timestamp') or []
    closes=chart['indicators']['quote'][0]['close']
    if len(timestamps)!=len(closes):raise ValueError('بيانات الأسعار غير مكتملة')
    # Yahoo daily bars may use a timestamp at the start of the exchange session.
    # The metadata timezone is the source's date convention; do not convert to UTC.
    tz_name=chart.get('meta',{}).get('exchangeTimezoneName','America/New_York')
    try: tz=ZoneInfo(tz_name)
    except (KeyError,ValueError):tz=ZoneInfo('America/New_York')
    series={}
    for stamp,close in zip(timestamps,closes):
        if close is not None and float(close)>0:
            date=datetime.fromtimestamp(stamp,tz).strftime('%Y-%m-%d')
            series[date]=round(float(close),3)
    return series

def get_daily_analysis(force=False):
    oi_data=get_daily_oi(force=force)
    records=sorted(oi_data['days'],key=lambda r:r['date'])
    try:
        prices=get_daily_price_series()
        price_error=None
    except Exception as exc:
        prices={}
        price_error=str(exc)
    dates=sorted(prices)
    previous_prices={date:prices[dates[i-1]] for i,date in enumerate(dates) if i>0}
    rows=[]
    by_date={r['date']:r for r in records}
    date_index={d:i for i,d in enumerate(dates)}
    # Expose missing CME days as explicit gaps, rather than silently skipping them.
    # Stop at the most recent stored CME session: a live price bar is not a completed OI report.
    last_date=records[-1]['date'] if records else None
    session_dates=sorted(set(by_date) | set(d for d in dates if last_date and d<=last_date))[-80:]
    previous=None
    for date in session_dates:
        item=by_date.get(date)
        oi=int(item['oi']) if item else None
        close=prices.get(date)
        previous_close=previous_prices.get(date)
        idx=date_index.get(date)
        previous_price_date=dates[idx-1] if idx is not None and idx>0 else None
        audit=audit_oi(item,previous,previous_price_date) if item else {
            'oi_delta':None,'oi_pct':None,'oi_delta_source':'unavailable',
            'oi_saved_delta':None,'oi_discrepancy':None,'oi_mismatch':None,
            'oi_reconciliation':'missing_oi','oi_prior_saved_date':previous['date'] if previous else None,
            'oi_expected_prior_date':previous_weekday(date),'oi_status':None,'oi_source':None,'oi_previous_version':None}
        oi_delta=audit['oi_delta']
        price_delta=round(close-previous_close,3) if close is not None and previous_close is not None else None
        price_pct=round(100*price_delta/previous_close,3) if price_delta is not None and previous_close else None
        if price_delta is None or oi_delta is None or price_delta==0 or oi_delta==0:
            category='insufficient_or_flat'
        else:
            category=('price_up' if price_delta>0 else 'price_down')+'__'+('oi_up' if oi_delta>0 else 'oi_down')
        volume=(item or {}).get('volume')
        idx=date_index.get(date)
        prior_dates=dates[idx-20:idx] if idx is not None and idx>=20 else []
        prior=[by_date.get(d,{}).get('volume') for d in prior_dates]
        avg20=round(sum(prior)/20,2) if len(prior)==20 and all(v is not None and v>0 for v in prior) else None
        relvol=round(volume/avg20,3) if volume is not None and avg20 else None
        rows.append({'volume':volume,'volume_source':(item or {}).get('volume_source'),'volume_status':(item or {}).get('volume_status'),
                     'volume_avg20':avg20,'volume_ratio20':relvol,
                     'date':date,'close':close,'price_delta':price_delta,'price_pct':price_pct,
                     'oi':oi,**audit,
                     'category':category,'price_matched':close is not None})
        if item: previous=item
    return {'rows':rows,'oi_update_status':oi_data['update_status'],'oi_warning':oi_data['warning'],
            'price_warning':price_error,'price_source':'Yahoo Finance GC=F daily reference close (not official CME settlement)',
            'oi_source':oi_data['source'],
            'note':'CME GC all-expiries total OI and Yahoo GC=F continuous reference prices are not the same instrument. Yahoo prices can roll between contracts. These are descriptive co-movements, not Managed Money positioning or trading signals.'}



class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT),**kw)
    def do_GET(self):
        parsed=urlsplit(self.path)
        route=parsed.path
        refresh=parse_qs(parsed.query).get('refresh',['0'])[0]=='1'
        if route in ('/api/cot','/api/prices','/api/oi','/api/daily-analysis'):
            try:
                if route=='/api/oi': data=get_daily_oi(force=refresh)
                elif route=='/api/daily-analysis': data=get_daily_analysis(force=refresh)
                elif route=='/api/prices': data=get_reference_prices()
                else: data=get_cot()
                payload={'ok':True,'data':data};code=200
            except Exception as e:
                payload={'ok':False,'error':str(e)};code=503
            body=json.dumps(payload,ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header('Content-Type','application/json; charset=utf-8')
            self.send_header('Cache-Control','no-store')
            self.send_header('Content-Length',str(len(body)))
            self.end_headers();self.wfile.write(body)
        else:super().do_GET()

if __name__=='__main__':
    print('افتح http://localhost:8765 في المتصفح')
    ThreadingHTTPServer(('127.0.0.1',8765),Handler).serve_forever()
