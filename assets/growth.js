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
 const rate=meta.role==='rate',difference=['rate','index','ratio','signed','contribution'].includes(meta.role),contribution=meta.role==='contribution';
 return {meta,last,history:h,fresh,status:s.status,sourceMode:s.sourceMode,short:contribution?last[1]:calc(1,0,q&&!difference,difference),previous:contribution?h.at(-2)?.[1]:calc(1,1,q&&!difference,difference),three:q?null:calc(3,0,false,difference),year:contribution?null:calc(q?4:12,0,false,difference),quarter:q,rate,difference};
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
 const pd=stats(d,'privatedemand',now);if(valid(pd,'short'))summary+=' '+L('الطلب المحلي الخاص الحقيقي '+fmt(pd.short)+' بمعدل سنوي ('+pd.last[0]+').','Real private domestic demand '+fmt(pd.short)+' annualized ('+pd.last[0]+').');
 if(monthly.length<2)summary+=' '+L('تغطية المؤشرات الشهرية ناقصة.','Monthly coverage is incomplete.');
 const notes=[{id:'realgdp',s:g,key:'short',title:L('الناتج الحقيقي','Real output'),suffix:L('فصلي محوّل سنويًا','Quarter-on-quarter annualized')},{id:'realpce',s:p,key:'three',title:L('طلب الأسر','Household demand'),suffix:L('خلال 3 أشهر','Over three months')},{id:'industrial',s:i,key:'three',title:L('الإنتاج الصناعي','Industrial output'),suffix:L('خلال 3 أشهر','Over three months')},{id:'investment',s:b,key:'short',title:L('استثمار الشركات','Business investment'),suffix:L('فصلي محوّل سنويًا','Quarter-on-quarter annualized')}];
 return {title,summary,notes,coverage:notes.filter(x=>valid(x.s,x.key)).length};
}

function surveyStats(d,id,now=Date.now()){
 const s=d?.surveys?.find(x=>x.id===id);if(!s)return null;
 const age=(now-endDate(s.period||''))/864e5;
 return {...s,fresh:s.status==='connected'&&finite(s.value)&&finite(s.previous)&&Number.isFinite(age)&&age>=-1&&age<=45};
}
const groupNames=()=>({output:L('الناتج المحلي والدخل','Output and income'),demand:L('الاستهلاك والقوة الشرائية','Consumption and purchasing power'),industry:L('الصناعة والإنتاج','Industry and production'),business:L('الاستثمار ونشاط الشركات','Investment and business activity'),housing:L('الإسكان والبناء','Housing and construction'),trade:L('التجارة والإنفاق الحكومي','Trade and government spending')});
const unit=s=>s?.meta.role==='rate'||s?.meta.role==='contribution'?L(' نقطة مئوية',' pp'):s?.meta.role==='index'?L(' نقطة',' pts'):s?.meta.role==='ratio'?'':s?.meta.role==='signed'?' $M':'%';
const label=s=>en()?s.meta.en:s.meta.ar;
const valid=(s,k)=>!!s?.fresh&&finite(s[k]);
const amount=(s,k)=>fmt(s?.[k],unit(s));
function narrative(d,now=Date.now()){
 const S=id=>stats(d,id,now), V=(id,k)=>valid(S(id),k);
 const change=(id,k)=>{const s=S(id);if(!valid(s,k))return '';const period=k==='three'?L('خلال 3 أشهر','over three months'):k==='year'?L('سنويًا','year-on-year'):s.quarter&&!s.difference?L('فصليًا بمعدل سنوي','quarter-on-quarter annualized'):L('مقارنة بالفترة السابقة','versus the prior period');return label(s)+' ('+s.last[0]+') '+amount(s,k)+' '+period+'.';};
 const level=id=>{const s=S(id);if(!s?.fresh)return '';return label(s)+' ('+s.last[0]+'): '+fmt(s.last[1],s.meta.role==='rate'?'%':s.meta.role==='signed'?' $M':'',false)+'.';};
 const cmp=(id,k)=>{const s=S(id);return valid(s,k)?s[k]:null;};
 const desc=(pairs,threshold=0)=>{const vals=pairs.map(([id,k])=>cmp(id,k)).filter(finite);if(!vals.length)return 'missing';if(vals.some(v=>v>threshold)&&vals.some(v=>v< -threshold))return 'mixed';if(vals.every(v=>v>=-threshold)&&vals.some(v=>v>threshold))return 'up';if(vals.every(v=>v<=threshold)&&vals.some(v=>v< -threshold))return 'down';return 'mixed';};
 const group=(id,status,parts)=>{const intro={output:{up:L('الناتج والدخل والطلب الخاص المتاح تشير إلى توسع النشاط الحقيقي.','Available output, income and private demand readings point to real expansion.'),down:L('تشير القراءات المتاحة إلى ضعف النشاط الحقيقي.','Available readings indicate weakness in real activity.')},demand:{up:L('الإنفاق الحقيقي والدخل يشيران إلى تماسك الطلب الاستهلاكي.','Real spending and income point to resilient household demand.'),down:L('الإنفاق والدخل يشيران إلى ضعف الطلب الاستهلاكي.','Spending and income point to softer household demand.')},industry:{up:L('اتجاه الإنتاج واستغلال الطاقة يدعم النشاط الصناعي.','Production and utilization trends support industrial activity.'),down:L('اتجاه الإنتاج واستغلال الطاقة يشير إلى ضعف صناعي.','Production and utilization trends indicate industrial weakness.')},business:{up:L('الاستثمار والطلبات المتاحة تدعم النشاط الاستثماري.','Available investment and orders support business activity.'),down:L('الاستثمار والطلبات المتاحة تشير إلى تباطؤ النشاط الاستثماري.','Available investment and orders indicate softer business activity.')},housing:{up:L('توسع نشاط البناء خلال الأشهر الأخيرة.','Construction activity expanded over recent months.'),down:L('تراجع نشاط البناء خلال الأشهر الأخيرة.','Construction activity declined over recent months.')}}[id]?.[status]||(id!=='trade'&&status==='mixed'?L('الإشارات متباينة ولا تدعم اتجاهًا واحدًا.','The available evidence is mixed rather than pointing in one direction.'):id!=='trade'&&status==='missing'?L('التغطية غير كافية لتقييم الاتجاه.','Coverage is insufficient to assess the direction.'):'');return {id,title:groupNames()[id],status,body:[intro,...parts].filter(Boolean).join(' ')||L('القراءات الحديثة اللازمة غير متاحة بعد.','Required current readings are not yet available.')};};
 const output=desc([['realgdp','short'],['realgdi','short'],['privatedemand','short']]);
 const dg=S('realgdp'),di=S('realgdi'),pd=S('privatedemand');
 let quality='';
 if(valid(dg,'short')&&valid(pd,'short')&&dg.last[0]===pd.last[0])quality=pd.short>0?L('الطلب الخاص الحقيقي يتوسع بعد استبعاد المخزون والتجارة والحكومة.','Private domestic demand is expanding after excluding inventories, trade and government.'):L('الطلب الخاص الحقيقي لا ينمو رغم قراءة الناتج؛ جودة النمو تحتاج الحذر.','Private domestic demand is not growing; the GDP headline needs caution.');
 if(valid(dg,'short')&&valid(di,'short')&&dg.last[0]===di.last[0]&&Math.sign(dg.short)!==Math.sign(di.short))quality+=' '+L('الناتج والدخل يختلفان في الاتجاه.','Output and income disagree on direction.');
 const surveys=['ismman','ismservices','ismmanorders','ismservicesorders'].map(id=>surveyStats(d,id,now)).filter(s=>s?.fresh);
 const surveyText=surveys.map(s=>(en()?s.en:s.ar)+' ('+s.period+'): '+fmt(s.value,'',false)+' '+(s.value>50?L('توسع','expansion'):s.value<50?L('انكماش','contraction'):L('استقرار','unchanged'))+' '+L('مقابل','vs')+' '+fmt(s.previous,'',false)+'.').join(' ');
 const surveyMissing=surveys.length<4?L('بعض قراءات ISM غير متاحة من المصدر بصورة مؤكدة؛ لم تدخل في التقرير.','Some ISM readings are not verified from the source; excluded from this assessment.'):'';
 const demand=desc([['realpce','three'],['realincome','three'],['realretail','three']]);
 const industry=desc([['industrial','three'],['capacity','three']]);
 const biz=desc([['investment','short'],['equipment','short'],['structures','short'],['coreorders','three']]);
 const housing=desc([['starts','three'],['permits','three']]);
 const contributions=['inventorycontrib','netexportcontrib','govcontrib'].map(S).filter(s=>s?.fresh&&dg?.fresh&&s.last[0]===dg.last[0]);
 let tradeText=contributions.map(s=>label(s)+' '+amount(s,'short')+' ('+s.last[0]+').').join(' ');
 const tb=S('trade');let tradeDirection='';
 if(valid(tb,'short'))tradeDirection=tb.last[1]<0&&tb.short<0?L('اتسع العجز التجاري الاسمي.','The nominal trade deficit widened.'):tb.last[1]<0&&tb.short>0?L('ضاق العجز التجاري الاسمي.','The nominal trade deficit narrowed.'):L('الميزان التجاري الاسمي لا يحدد وحده مساهمة التجارة في الناتج الحقيقي.','The nominal trade balance alone does not establish trade’s contribution to real GDP.');
 return [
 group('output',output,[change('realgdp','short'),change('realgdi','short'),change('privatedemand','short'),quality,change('nomgdp','short')]),
 group('demand',demand,[change('realpce','three'),change('realincome','three'),change('realretail','three'),change('retail','short'),level('saving'),change('saving','three'),level('sentiment'),change('sentiment','short'),L('الادخار والمعنويات سياق للطلب، وليس ارتفاعهما أو انخفاضهما حكمًا مستقلًا على النمو.','Saving and sentiment provide context, not independent judgments on growth.')]),
 group('industry',industry,[change('industrial','three'),change('industrial','short'),level('capacity'),change('capacity','three'),change('durable','short'),surveyText,surveyMissing]),
 group('business',biz,[change('investment','short'),change('equipment','short'),change('structures','short'),change('coreorders','three'),change('inventories','three'),level('inventoryratio'),change('inventoryratio','three'),L('ارتفاع المخزون قد يعكس توقعات الطلب أو تراكم بضائع غير مباعة؛ تُقرأ النسبة إلى المبيعات معه.','Higher inventories may reflect demand expectations or unsold goods; read them alongside the inventory-to-sales ratio.')]),
 group('housing',housing,[change('starts','three'),change('permits','three'),change('starts','short'),change('permits','short'),L('التصاريح مؤشر نشاط البناء، وليست مساهمة محققة في الناتج.','Permits indicate construction activity, not a realized contribution to GDP.')]),
 group('trade',contributions.length?'mixed':'missing',[level('trade'),change('trade','short'),tradeDirection,change('government','short'),tradeText,L('مساهمات الناتج الرسمية بالنقاط المئوية، لا نسبة تغير الميزان التجاري؛ لا تجمع معدلات نمو المكونات.','Official GDP contributions are percentage points, not changes in the trade balance; component growth rates are not added together.')])
 ];
}
let data=null,loading=false,error=false;
async function load(){if(loading)return;loading=true;try{const r=await fetch('data/growth-latest.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(d.schemaVersion!==1||!Array.isArray(d.catalog)||!d.series||!Array.isArray(d.surveys))throw Error('schema');data=d;error=false;}catch(e){error=true;}finally{loading=false;root.dispatchEvent(new Event('econ-growth-updated'));}}
function overview(){return data?diagnosis(data):{title:error?L('التقييم غير متاح','Assessment unavailable'):L('جاري تحميل البيانات','Loading data'),summary:L('الناتج الحقيقي والطلب والإنتاج والاستثمار.','Real GDP, demand, production and investment.')};}
function table(){
 const rows=data.catalog.map(m=>{const s=stats(data,m.id),u=unit(s);let state=s?.fresh?'': ' <small class="growth-warn">('+L('غير متاح أو غير حديث','Unavailable or not current')+')</small>';
 let raw=s?.fresh?fmt(s.last[1],m.role==='rate'?'%':m.role==='contribution'?L(' نقطة مئوية',' pp'):m.role==='signed'?' $M':'',false):'—';
 return '<tr><td>'+esc(en()?m.en:m.ar)+state+'</td><td>'+esc(s?.last?.[0]||'—')+'</td><td>'+esc(raw)+'</td><td>'+fmt(s?.fresh?s.short:null,u)+(m.role==='contribution'?' †':s?.quarter&&!s.difference&&finite(s.short)?' <small>SAAR</small>':'')+'</td><td>'+fmt(s?.fresh?s.three:null,u)+'</td><td>'+fmt(s?.fresh?s.year:null,u)+'</td><td><a href="'+esc(m.url)+'" target="_blank" rel="noopener">'+esc(m.provider)+' ↗</a></td></tr>';});
 return '<div class="growth-table-wrap"><table class="growth-table"><thead><tr><th>'+L('المؤشر','Indicator')+'</th><th>'+L('الفترة','Period')+'</th><th>'+L('القيمة','Level')+'</th><th>'+L('آخر تغير / مساهمة†','Latest change / contribution†')+'</th><th>'+L('3 أشهر','3 months')+'</th><th>'+L('سنوي','YoY')+'</th><th>'+L('المصدر','Source')+'</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}
function render(){
 const d=overview();let head='<div class="page-head"><div><div class="eyebrow">ECONINTEL · GROWTH INTELLIGENCE</div><h1>'+L('النمو الاقتصادي الأمريكي','US Economic Growth')+'</h1><p>'+L('تشخيص النمو الفعلي والطلب والإنتاج والاستثمار، دون تنبؤات.','Observed output, demand, production and investment — no forecasts.')+'</p></div><button class="btn" data-growth-refresh>↻ '+L('تحديث العرض','Refresh view')+'</button></div>';
 if(!data)return head+'<div class="panel growth-panel">'+esc(d.title)+'</div>';
 const coverage=data.catalog.filter(m=>stats(data,m.id)?.fresh).length, sc=data.surveys.filter(m=>surveyStats(data,m.id)?.fresh).length;
 const report=narrative(data).map(x=>{const status={up:L('اتجاه داعم للنمو','Supportive direction'),down:L('اتجاه ضعيف','Weak direction'),mixed:L('إشارات متباينة / سياق','Mixed signals / context'),missing:L('بيانات غير كافية','Insufficient data')}[x.status];return '<article class="growth-report-row"><h3>'+esc(x.title)+' <small class="'+x.status+'">'+esc(status)+'</small></h3><p>'+esc(x.body)+'</p></article>';}).join('');
 const surveys=data.surveys.map(x=>{const s=surveyStats(data,x.id);return '<tr><td>'+esc(en()?x.en:x.ar)+'</td><td>'+esc(x.period||'—')+'</td><td>'+fmt(s?.fresh?s.value:null,'',false)+'</td><td>'+fmt(s?.fresh?s.previous:null,'',false)+'</td><td>'+ (s?.fresh?L('متصل','Connected'):L('غير مؤكد / غير متاح','Unverified / unavailable'))+'</td><td>'+(x.url?'<a href="'+esc(x.url)+'" target="_blank" rel="noopener">ISM ↗</a>':'ISM')+'</td></tr>';}).join('');
 const links=(data.surveyLinks||[]).map(x=>'<p><a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(en()?x.en:x.ar)+' ↗</a> — '+L('رابط المصدر فقط؛ لا توجد تغذية آلية موثقة بعد.','Source link only; no verified automated feed yet.')+'</p>').join('');
 return head+'<div class="growth-meta">'+L('آخر جلب منشور: ','Last published retrieval: ')+esc(data.generatedAt.slice(0,16).replace('T',' '))+' UTC · '+coverage+'/'+data.catalog.length+' '+L('FRED حديثة','current FRED series')+' · ISM '+sc+'/'+data.surveys.length+(error?' · '+L('تعذر التحديث؛ آخر لقطة معروضة','Refresh unavailable; last snapshot shown'):'')+'</div>'+
 '<section class="labor-health-hero labor-executive growth-panel growth-exec"><div class="eyebrow">'+L('التقرير التنفيذي للنمو الاقتصادي','EXECUTIVE ECONOMIC GROWTH REPORT')+'</div><h2>'+esc(d.title)+'</h2><p>'+esc(d.summary)+'</p>'+report+'<p class="growth-note">'+L('الحكم الرئيسي على معدل النمو الفصلي يستند إلى الناتج الحقيقي؛ المحاور الستة تشرح نقاط القوة والضعف وليست أصواتًا أو توقعات مستقلة.','The quarterly headline is anchored to real GDP. The six pillars explain strengths and weaknesses without treating correlated measures as independent votes or forecasts.')+'</p></section>'+
 '<details class="panel growth-panel"><summary>'+L('المؤشرات والبيانات الداعمة','Indicators & supporting data')+' ('+data.catalog.length+')</summary><p>'+L('التغير الشهري للمؤشرات الشهرية، والفصلي السنوي للمؤشرات الفصلية؛ تغير معدلات ومؤشرات ونسب محددة بالفرق المطلق. † مساهمة في نمو الناتج وليست تغيرًا في المساهمة.','Monthly change for monthly series; annualized quarterly change for quarterly levels. Rates, indices, ratios, and balances use absolute changes. † Contribution to GDP growth, not a change in contribution.')+'</p>'+table()+'</details>'+
 '<details class="panel growth-panel"><summary>'+L('مسوح النشاط الاقتصادي ومصادرها','Business surveys and sources')+'</summary><p>'+L('تسترجع قراءات ISM آليًا من التقرير المنشور؛ لا تعرض أرقامًا غير مؤكدة. فوق 50 يدل على توسع القطاع وتحت 50 على انكماش.','ISM readings are retrieved automatically from published reports; unverified numbers are hidden. Above 50 = sector expansion; below 50 = contraction.')+'</p><div class="growth-table-wrap"><table class="growth-table"><thead><tr><th>'+L('المؤشر','Indicator')+'</th><th>'+L('الفترة','Period')+'</th><th>'+L('الحالي','Current')+'</th><th>'+L('السابق','Previous')+'</th><th>'+L('الحالة','Status')+'</th><th>'+L('المصدر','Source')+'</th></tr></thead><tbody>'+surveys+'</tbody></table></div>'+links+'</details>'+
 '<section class="panel growth-panel labor-methodology-box"><div class="eyebrow">'+L('الشفافية البحثية','RESEARCH METHODOLOGY & DATA COVERAGE')+'</div><h2>'+L('كيف توصلنا إلى النتيجة؟','How was this assessment reached?')+'</h2><div class="labor-coverage-grid"><div><b>'+ (data.catalog.length+data.surveys.length)+'</b><span>'+L('مؤشرًا في إطار البحث','Indicators in research framework')+'</span></div><div><b>'+ (coverage+sc)+'/'+(data.catalog.length+data.surveys.length)+'</b><span>'+L('قراءات حديثة مؤكدة','Current verified readings')+'</span></div><div><b>6</b><span>'+L('محاور للتحليل','Analytical pillars')+'</span></div><div><b>3 / 12</b><span>'+L('أشهر للمقارنة','Months for comparisons')+'</span></div></div><p>'+L('المصادر: BEA، Census، الاحتياطي الفيدرالي، FRED، جامعة ميشيغان، ISM. فحص مجدول أيام العمل أربع مرات بتوقيت UTC؛ المؤشرات نفسها شهرية أو فصلية. لا تُستخدم السلاسل المتقادمة أو غير المؤكدة. النمو الفصلي المحوّل سنويًا = ((الحالي / السابق)^4 − 1) × 100؛ نطاق ±0.1 نقطة لتغير وتيرة الناتج قاعدة وصفية غير معايرة. لا يعني ربع سلبي واحد ركودًا.','Sources: BEA, Census, Federal Reserve, FRED, University of Michigan, ISM. Scheduled checks four times each weekday UTC; underlying releases are monthly or quarterly. Stale and unverified series are excluded. Annualized quarterly growth = ((current / previous)^4 − 1) × 100; ±0.1 pp GDP momentum is an uncalibrated descriptive band. One negative quarter does not establish recession.')+'</p></section>';
}
root.ECON_GROWTH={stats,diagnosis,narrative,surveyStats,load,overview,render};
if(typeof module!=='undefined'&&module.exports)module.exports=root.ECON_GROWTH;
})(typeof window!=='undefined'?window:globalThis);
