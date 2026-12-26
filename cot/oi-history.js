(()=>{
'use strict';
const $=id=>document.getElementById(id);
let ar=false;try{ar=localStorage.getItem('econintel-language')==='ar'}catch{}
const t=(a,e)=>ar?a:e,fmt=n=>Number(n).toLocaleString('en-US'),signed=n=>(n>0?'+':'')+fmt(n),pct=n=>(n>0?'+':'')+n.toFixed(2)+'%';
const ms=d=>Date.parse(d+'T00:00:00Z'),validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(ms(d))&&new Date(ms(d)).toISOString().slice(0,10)===d;
let records=[],published=[],local=false,seq=0;
function normalize(rows){return [...new Map(rows.filter(r=>validDate(r.date)&&Number.isSafeInteger(r.oi)&&r.oi>=0).map(r=>[r.date,r])).values()].sort((a,b)=>a.date.localeCompare(b.date))}
function setData(rows,reset=false){
 records=rows;const first=rows[0]?.date||'',last=rows.at(-1)?.date||'';
 for(const id of ['oiStart','oiEnd']){$(id).min=first;$(id).max=last}
 if(reset||!$('oiStart').value||$('oiStart').value<first||$('oiStart').value>last)$('oiStart').value=first;
 if(reset||!$('oiEnd').value||$('oiEnd').value>last||$('oiEnd').value<first)$('oiEnd').value=last;
 render();
}
function empty(message){$('oiMetrics').innerHTML='';$('oiChart').innerHTML='<text x="450" y="120" text-anchor="middle">'+message+'</text>';$('oiRange').textContent=''}
function render(){
 const from=$('oiStart').value,to=$('oiEnd').value;
 if(!records.length){empty(t('لا توجد قراءات محفوظة','No stored observations'));return}
 if(!from||!to||from>to){empty(t('اختر فترة صحيحة','Select a valid date range'));return}
 const rows=records.filter(r=>r.date>=from&&r.date<=to);
 if(!rows.length){empty(t('لا توجد قراءات ضمن الفترة','No observations in the selected period'));return}
 const first=rows[0],last=rows.at(-1),change=last.oi-first.oi,compare=rows.length>1;
 $('oiMetrics').innerHTML=[
 [t('العقود في البداية','First OI'),fmt(first.oi)],[t('العقود في النهاية','Last OI'),fmt(last.oi)],
 [t('التغير التراكمي','Cumulative change'),compare?signed(change):'—'],
 [t('التغير %','Change %'),compare&&first.oi>0?pct(100*change/first.oi):'—'],
 [t('القراءات المتاحة','Stored observations'),fmt(rows.length)]
 ].map(([k,v])=>'<div class="metric">'+k+'<b>'+v+'</b></div>').join('');
 const min=Math.min(...rows.map(r=>r.oi)),max=Math.max(...rows.map(r=>r.oi)),lo=max===min?Math.max(0,min-1):min,hi=max===min?max+1:max;
 const x0=93,x1=870,y0=28,y1=198,a=ms(first.date),b=ms(last.date);
 const x=d=>a===b?(x0+x1)/2:x0+(ms(d)-a)/(b-a)*(x1-x0),y=n=>y1-(n-lo)/(hi-lo)*(y1-y0);
 const grid=[hi,(hi+lo)/2,lo].map(n=>'<line x1="'+x0+'" x2="'+x1+'" y1="'+y(n)+'" y2="'+y(n)+'"/><text x="'+(x0-8)+'" y="'+(y(n)+4)+'" text-anchor="end">'+fmt(Math.round(n))+'</text>').join('');
 const lines=rows.slice(1).map((r,i)=>{const p=rows[i],gap=(ms(r.date)-ms(p.date))/86400000>4;return '<line x1="'+x(p.date)+'" y1="'+y(p.oi)+'" x2="'+x(r.date)+'" y2="'+y(r.oi)+'" style="stroke:var(--green);stroke-width:2.5;'+(gap?'stroke-dasharray:5 6;opacity:.65;':'')+'vector-effect:non-scaling-stroke"/>'}).join('');
 const dots=rows.map((r,i)=>'<circle cx="'+x(r.date)+'" cy="'+y(r.oi)+'" r="'+(i===rows.length-1?4:2.3)+'"><title>'+r.date+' · '+fmt(r.oi)+'</title></circle>').join('');
 $('oiChart').innerHTML=grid+lines+dots+'<text x="'+x0+'" y="224" text-anchor="start">'+first.date+'</text>'+(compare?'<text x="'+x1+'" y="224" text-anchor="end">'+last.date+'</text>':'');
 $('oiRange').textContent=t('القراءات الفعلية: ','Actual observations: ')+first.date+' — '+last.date+' · '+fmt(rows.length)+t(' قراءة، وليست بالضرورة جلسات متتالية.',' observations, not necessarily consecutive sessions.')+(rows.some(r=>r.status==='preliminary')?t(' تتضمن بيانات أولية قابلة للمراجعة.',' Includes preliminary data subject to revision.'):'');
}
async function fetchPublished(reset=false){
 const token=++seq;if(!local)$('oiStatus').textContent=t('جار تحميل بيانات CME...','Loading published CME data…');
 try{const r=await fetch('api/oi.json',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();if(!j.ok||!Array.isArray(j.data?.days))throw Error('Unavailable');if(token!==seq)return;
 published=normalize(j.data.days);if(local)return;
 const fullEnd=$('oiEnd').value===records.at(-1)?.date;
 setData(published,reset||!records.length);
 if(fullEnd&&published.length){$('oiEnd').value=published.at(-1).date;render()}
 $('oiStatus').textContent=published.length?t('قراءات CME المنشورة: ','Published CME observations: ')+fmt(published.length)+' · '+t('حتى ','Through ')+published.at(-1).date:t('لا توجد قراءات منشورة.','No published observations.');
 if(j.data.warning)$('oiStatus').textContent+=t(' · تعذر تحديث المصدر؛ تعرض البيانات المحفوظة.',' · Source refresh unavailable; stored observations shown.');
 }catch(e){if(token===seq&&!local){$('oiStatus').textContent=t('تعذر تحديث بيانات CME.','Could not refresh CME data.');if(!records.length)empty(t('البيانات غير متوفرة','Data unavailable'));}}
}
function csvCells(line){let a=[],v='',q=false;for(let i=0;i<line.length;i++){let c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){v+='"';i++}else q=!q}else if(c===','&&!q){a.push(v.trim());v=''}else v+=c}a.push(v.trim());return a}
function parseDateOI(v){v=String(v||'').trim().replace(/^"|"$/g,'');let m=v.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;m=v.match(/^(\d{1,2})[\/](\d{1,2})[\/](\d{4})$/);if(m)return `${m[3]}-${m[1].padStart(2,'0')}-${m[2].padStart(2,'0')}`;return null}

async function importOI(event){
 const f=event.target.files?.[0];if(!f)return;
 try{const lines=(await f.text()).replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim());const head=csvCells(lines[0]||'').map(x=>x.toLowerCase().replace(/[^a-z0-9]/g,''));const di=head.findIndex(x=>['date','tradedate','businessdate','reportdate'].includes(x)),oi=head.findIndex(x=>['openinterest','totalopeninterest','oi'].includes(x));if(di<0||oi<0)throw Error('columns');
 const raw=lines.slice(1).map(l=>{const c=csvCells(l),v=String(c[oi]??'').replace(/,/g,'').trim();return {date:parseDateOI(c[di]),oi:v?Number(v):NaN}});
 const rows=normalize(raw);if(rows.length<2||rows.length!==raw.length)throw Error('invalid');
 local=true;setData(rows,true);$('oiStatus').textContent=t('ملف محلي غير متحقق من مصدره تلقائيًا: ','Local CSV (source not independently verified): ')+f.name+' · '+fmt(rows.length);
 }catch(e){$('oiStatus').textContent=t('تعذر قراءة CSV. تحقق من التواريخ وإجمالي OI وعدم التكرار. البيانات السابقة لم تتغير.','Invalid CSV. Check dates, total OI and duplicates. Previous data is unchanged.')}
}
$('oiStart').addEventListener('change',render);$('oiEnd').addEventListener('change',render);
$('oiReset').addEventListener('click',()=>setData(records,true));
$('oiFile').addEventListener('change',importOI);
$('oiRestore').addEventListener('click',()=>{local=false;$('oiFile').value='';setData(published,true);fetchPublished()});
$('refresh').addEventListener('click',()=>fetchPublished());
fetchPublished(true);
})();