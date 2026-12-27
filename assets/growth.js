/* ECONINTEL US economic growth — observed data, not forecasts. */
(function(root){'use strict';
const en=()=>{try{return localStorage.getItem('econintel-language')!=='ar'}catch{return true}};
const L=(a,b)=>en()?b:a;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const fmt=(x,unit='%',signed=true)=>finite(x)?(signed&&x>0?'+':'')+x.toFixed(2)+unit:'—';
const idx=p=>/^\d{4}-Q[1-4]$/.test(p)?Number(p.slice(0,4))*4+Number(p.slice(-1)):/^\d{4}-(0[1-9]|1[0-2])$/.test(p)?Number(p.slice(0,4))*12+Number(p.slice(5)):null;
function endDate(p){if(idx(p)===null)return NaN;const q=p.includes('Q'),y=+p.slice(0,4),m=q?+p.slice(-1)*3:+p.slice(5);return Date.UTC(y,m,0);}
function stats(d,id,now=Date.now()){
 const meta=d?.catalog?.find(s=>s.id===id),s=d?.series?.[id],h=s?.history;
 if(!meta||!Array.isArray(h)||!h.length)return null;
 const last=h.at(-1),q=meta.frequency==='quarterly',age=(now-endDate(last[0]))/864e5;
 const fresh=s.status==='connected'&&finite(last[1])&&Number.isFinite(age)&&age>=-3&&age<=(q?150:75);
 function calc(n,offset=0,annual=false,rate=false){
  const a=h.at(-1-offset),b=h.at(-1-offset-n);
  if(h.length<=offset+n||!a||!b||idx(a[0])===null||idx(b[0])===null||idx(a[0])-idx(b[0])!==n||!finite(a[1])||!finite(b[1]))return null;
  if(rate)return a[1]-b[1];if(a[1]<=0||b[1]<=0)return null;
  return (Math.pow(a[1]/b[1],annual?4:1)-1)*100;
 }
 const rate=meta.role==='rate';
 return {meta,last,history:h,fresh,status:s.status,sourceMode:s.sourceMode,short:calc(1,0,q&&!rate,rate),previous:calc(1,1,q&&!rate,rate),three:q?null:calc(3,0,false,rate),year:calc(q?4:12,0,false,rate),quarter:q,rate};
}
function diagnosis(d,now=Date.now()){
 const g=stats(d,'realgdp',now),p=stats(d,'realpce',now),i=stats(d,'industrial',now),b=stats(d,'investment',now);
 const valid=(s,key)=>!!s?.fresh&&finite(s[key]);
 const usable=valid(g,'short');
 const monthly=[p,i].filter(s=>valid(s,'three'));
 const q=usable?g.short:null;
 let title=L('بيانات غير كافية','Insufficient data');
 if(usable){const trend=valid(g,'previous')?q-g.previous:null;title=q<0?L('انكماش الناتج الحقيقي','Real output contracting'):q===0?L('الناتج الحقيقي مستقر','Real output flat'):trend===null?L('الناتج الحقيقي يتوسع','Real output expanding'):trend>0.1?L('النمو الحقيقي يتسارع','Real growth accelerating'):trend< -0.1?L('النمو الحقيقي يتباطأ','Real growth slowing'):L('النمو الحقيقي مستقر نسبيًا','Real growth broadly steady');}
 let summary=usable?L('الناتج الحقيقي '+g.last[0]+' : '+fmt(q)+' سنويًا مقابل '+fmt(g.previous)+' في الربع السابق.','Real GDP '+g.last[0]+': '+fmt(q)+' annualized vs '+fmt(g.previous)+' in the preceding quarter.'):L('لا توجد قراءة فصلية حديثة وكافية للناتج الحقيقي.','A current, sufficient real GDP reading is unavailable.');
 if(monthly.length){const up=monthly.filter(s=>s.three>0).length,down=monthly.filter(s=>s.three<0).length;summary+=' '+(up&&down?L('الإنفاق والإنتاج يعطيان إشارات متباينة.','Spending and production show mixed signals.'):up===monthly.length?L('المؤشرات الشهرية المتاحة ترتفع خلال 3 أشهر.','Available monthly indicators rose over three months.'):down===monthly.length?L('المؤشرات الشهرية المتاحة تنخفض خلال 3 أشهر.','Available monthly indicators fell over three months.'):L('الإشارات الشهرية المتاحة ليست حاسمة.','Available monthly evidence is inconclusive.'));}
 if(monthly.length<2)summary+=' '+L('تغطية المؤشرات الشهرية ناقصة.','Monthly coverage is incomplete.');
 const notes=[{id:'realgdp',s:g,key:'short',title:L('الناتج الحقيقي','Real output'),suffix:L('فصلي محوّل سنويًا','Quarter-on-quarter annualized')},{id:'realpce',s:p,key:'three',title:L('طلب الأسر','Household demand'),suffix:L('خلال 3 أشهر','Over three months')},{id:'industrial',s:i,key:'three',title:L('الإنتاج الصناعي','Industrial output'),suffix:L('خلال 3 أشهر','Over three months')},{id:'investment',s:b,key:'short',title:L('استثمار الشركات','Business investment'),suffix:L('فصلي محوّل سنويًا','Quarter-on-quarter annualized')}];
 return {title,summary,notes,coverage:notes.filter(x=>valid(x.s,x.key)).length};
}
let data=null,loading=false,error=false;
async function load(){if(loading)return;loading=true;try{const r=await fetch('data/growth-latest.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(d.schemaVersion!==1||!Array.isArray(d.catalog)||!d.series||!Array.isArray(d.surveys))throw Error('schema');data=d;error=false;}catch(e){error=true;}finally{loading=false;root.dispatchEvent(new Event('econ-growth-updated'));}}
function overview(){return data?diagnosis(data):{title:error?L('التقييم غير متاح','Assessment unavailable'):L('جاري تحميل البيانات','Loading data'),summary:L('الناتج الحقيقي والطلب والإنتاج والاستثمار.','Real GDP, demand, production and investment.')};}
function card(note){const s=note.s,v=s?.fresh?s[note.key]:null;let label=finite(v)?v>0?'up':v<0?'down':'flat':'flat';
 return '<div class="growth-kpi"><small>'+esc(note.title)+'</small><strong class="'+label+'">'+fmt(v)+'</strong><span>'+esc(note.suffix)+'</span><small>'+esc(s?.last?.[0]||'—')+'</small></div>';}
function table(){
 return '<div class="growth-table-wrap"><table class="growth-table"><thead><tr><th>'+L('المؤشر','Indicator')+'</th><th>'+L('الفترة','Period')+'</th><th>'+L('آخر تغير','Latest change')+'</th><th>'+L('3 أشهر','3 months')+'</th><th>'+L('سنوي','YoY')+'</th><th>'+L('المصدر','Source')+'</th></tr></thead><tbody>'+data.catalog.map(m=>{const s=stats(data,m.id);let u=s?.rate?L(' نقطة',' pp'):'%';let state=s?.fresh?'': ' <small class="growth-warn">('+L('غير حديث','Not current')+')</small>';
 return '<tr><td>'+esc(en()?m.en:m.ar)+state+'</td><td>'+esc(s?.last?.[0]||'—')+'</td><td>'+fmt(s?.short,u)+(s?.quarter&&finite(s.short)?' <small>SAAR</small>':'')+'</td><td>'+fmt(s?.three,u)+'</td><td>'+fmt(s?.year,u)+'</td><td><a href="'+esc(m.url)+'" target="_blank" rel="noopener">'+esc(m.provider)+' ↗</a></td></tr>';}).join('')+'</tbody></table></div>';
}
function render(){
 const d=overview();let head='<div class="page-head"><div><div class="eyebrow">ECONINTEL · GROWTH INTELLIGENCE</div><h1>'+L('النمو الاقتصادي الأمريكي','US Economic Growth')+'</h1><p>'+L('تشخيص النمو الفعلي والطلب والإنتاج والاستثمار، دون تنبؤات.','Observed output, demand, production and investment — no forecasts.')+'</p></div><button class="secondary" data-growth-refresh>↻ '+L('تحديث العرض','Refresh view')+'</button></div>';
 if(!data)return head+'<div class="panel growth-panel">'+esc(d.title)+'</div>';
 let notes=d.notes.map(card).join(''),survey=data.surveys.map(s=>{const age=(Date.now()-Date.parse(s.release))/864e5;return '<div class="growth-kpi"><small>'+esc(en()?s.en:s.ar)+'</small><strong>'+fmt(s.value,'',false)+'</strong><span>'+L('السابق','Previous')+' '+fmt(s.previous,'',false)+' · '+fmt(s.value-s.previous,L(' نقطة',' pp'))+'</span><small>'+esc(s.period)+' · '+esc(s.release)+'</small><a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+L('التقرير الأصلي','Original release')+' ↗</a>'+(age>45||age<0?'<small class="growth-warn">'+L('قراءة قديمة؛ لا تستخدم للتقييم','Outdated; excluded from assessment')+'</small>':'')+'</div>';}).join('');
 const coverage=data.catalog.filter(m=>stats(data,m.id)?.fresh).length;
 return head+'<div class="growth-meta">'+L('لقطة البيانات: ','Data snapshot: ')+esc(data.generatedAt.slice(0,16).replace('T',' '))+' · '+coverage+'/'+data.catalog.length+' '+L('سلسلة حديثة','current series')+(error?' · '+L('تعذر التحديث؛ آخر لقطة معروضة','Refresh unavailable; last snapshot shown'):'')+(data.mode==='verified_snapshot'?' · '+L('لقطة أولية موثقة','Verified initial snapshot'):'')+'</div>'+
 '<section class="panel growth-panel growth-exec"><div class="eyebrow">'+L('التقرير التنفيذي','EXECUTIVE GROWTH REPORT')+'</div><h2>'+esc(d.title)+'</h2><p>'+esc(d.summary)+'</p><div class="growth-grid">'+notes+'</div><p class="growth-note">'+L('التشخيص الفصلي يستند إلى الناتج الحقيقي؛ الإنفاق والإنتاج والاستثمار أدلة مكملة لا أصوات مستقلة في درجة مركبة.','The quarterly diagnosis is anchored to real GDP; spending, industry and investment provide context, not independent votes in a composite score.')+'</p></section>'+
 '<section class="panel growth-panel"><h2>'+L('مسوح النشاط الاقتصادي PMI','Business surveys · PMI')+'</h2><p>'+L('قراءات منشورة موثقة (تحديث يدوي حاليًا). فوق 50 يدل على توسع القطاع، وتحت 50 على انكماش. لا تدخل في الحكم الآلي.','Verified published readings (currently manually updated). Above 50 signals sector expansion; below 50 contraction. Excluded from the automated diagnosis.')+'</p><div class="growth-grid surveys">'+survey+'</div></section>'+
 '<details class="panel growth-panel" open><summary>'+L('المؤشرات والبيانات الداعمة','Indicators & supporting data')+'</summary><p>'+L('التغير الشهري للمؤشرات الشهرية، والفصلي المحوّل سنويًا (SAAR) للمؤشرات الفصلية، ما لم تكن نسبة مئوية.','Monthly change for monthly series; annualized quarter-on-quarter (SAAR) for quarterly series, except rate levels shown in percentage points.')+'</p>'+table()+'</details>'+
 '<details class="panel growth-panel"><summary>'+L('المنهجية والمصادر','Methodology & sources')+'</summary><p>'+L('الناتج الحقيقي يقيس الإنتاج بعد استبعاد التضخم. التغير الفصلي المحوّل سنويًا = ((الحالي ÷ السابق)^4 − 1) × 100؛ تغير 3 أشهر والسنوي غير محوّلين. الفرق في معدلات الطاقة الإنتاجية بالنقاط المئوية. فجوة ±0.1 نقطة في معدل نمو GDP تعتبر استقرارًا نسبيًا (قاعدة وصفية غير معايرة). تستبعد السلاسل المتقادمة أو الناقصة من التشخيص؛ قد تظل قيمها معلّمة في الجدول. جميع البيانات قابلة للمراجعة وتواريخها فترات قياس وليست أوقات نشر. لا يعني ربع سلبي واحد ركودًا.','Real GDP removes inflation. Annualized quarterly growth = ((current / previous)^4 − 1) × 100; 3-month and year-over-year changes are not annualized. Capacity-utilization changes are percentage points. A ±0.1 pp GDP growth difference is descriptive stability (uncalibrated rule). Stale or missing series are excluded from diagnosis and flagged in the table. Data may be revised; periods are not publication timestamps. One negative quarter does not establish recession.')+'</p></details>';
}
root.ECON_GROWTH={stats,diagnosis,load,overview,render};
if(typeof module!=='undefined'&&module.exports)module.exports=root.ECON_GROWTH;
})(typeof window!=='undefined'?window:globalThis);
