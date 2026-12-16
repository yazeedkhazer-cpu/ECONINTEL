/* ECONINTEL Forward Inflation Pressure v0.1 — directional research, not a calibrated nowcast.
 Do not interpret as exact CPI/PCE predictions. Last-revised FRED snapshot, not point-in-time.
 Families are treated separately; market/commodity monthly averages may be partial. */
(function(root){
'use strict';
const ok=x=>typeof x==='number'&&Number.isFinite(x);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const mon=s=>/^\d{4}-(0[1-9]|1[0-2])$/.test(s)?12*Number(s.slice(0,4))+Number(s.slice(5)):null;
const fmt=(n,s='%')=>ok(n)?(n>=0?'+':'')+n.toFixed(2)+s:'—';
function recent(d,id,k=2) {
 const x=d?.series?.[id],meta=d?.catalog?.find(c=>c.id===id);
 if(!x||x.status!=='connected'||!Array.isArray(x.history)||x.history.length<k||meta?.frequency==='quarterly')return null;
 const a=x.history.slice(-k);
 if(a.some((p,i)=>!Array.isArray(p)||mon(p[0])===null||!ok(p[1])||(i&&mon(p[0])!==mon(a[i-1][0])+1)))return null;
 return {v:a.map(p=>p[1]),period:a.at(-1)[0],partial:!!x.partialPeriod,freq:meta.frequency};
}
function mom(d,id,lag=0){
 const h=recent(d,id,lag+2);if(!h)return null;const end=h.v[h.v.length-1-lag],prev=h.v[h.v.length-2-lag];
 return prev>0?(end/prev-1)*100:null;
}
function momentum(d,id){
 const x=mom(d,id),p=mom(d,id,1);
 return x===null||p===null?null:{now:x,previous:p,diff:x-p,period:d.series[id].period,partial:!!d.series[id].partialPeriod};
}
// Complementary nominal demand evidence; no additional vote in the inflation engine.
function producerPrices(d){
 const rows=['ppi','coreppi'].map(id=>{
  const h=recent(d,id,3);if(!h||h.partial||h.v.some(x=>x<=0))return null;
  return {period:h.period,now:Number(mom(d,id).toFixed(1)),previous:Number(mom(d,id,1).toFixed(1))};
 });
 const [total,core]=rows;
 if(!total||!core||total.period!==core.period)return null;
 return {period:total.period,total,core};
}
function consumerSpending(d){
 const rows=['retail','retailcore'].map(id=>{
  const h=recent(d,id,3);if(!h||h.partial||h.v.some(x=>x<=0))return null;
  const [a,b,c]=h.v;
  return {period:h.period,now:Number(((c/b-1)*100).toFixed(1)),previous:Number(((b/a-1)*100).toFixed(1))};
 });
 const [total,core]=rows;
 if(!total||!core||total.period!==core.period)return {state:'missing'};
 const period=total.period;
 const a=total.now-total.previous,b=core.now-core.previous;
 const state=a<=0&&b<=0&&(a<0||b<0)?'slowing':a>=0&&b>=0&&(a>0||b>0)?'accelerating':a===0&&b===0?'stable':'mixed';
 return {state,period,total,core};
}
function percent(d,id){
 const h=recent(d,id,2);return h&&h.v[0]>0?{value:(h.v[1]/h.v[0]-1)*100,partial:h.partial,period:h.period}:null;
}
function pointChange(d,id){
 const h=recent(d,id,2);return h?{value:h.v[1]-h.v[0],partial:h.partial,period:h.period}:null;
}
function indicator(id,label,data,kind,threshold=0.15){
 if(!data)return {id,label,signal:0,available:false,reason:'السلسلة غير متاحة أو الفترة غير متصلة'};
 let v=kind==='momchange'?data.diff:data.value;
 let signal=v<=-threshold?-1:v>=threshold?1:0;
 return {id,label,signal,available:true,value:v,period:data.period,
   partial:!!data.partial,unit:kind==='points'?' نقطة مئوية':'%',reason:''};
}
function family(id,label,indicators,note){
 const usable=indicators.filter(x=>x.available);
 // Headline and core PPI overlap: one combined vote, neutral when their signals conflict.
 let votes=usable.map(x=>x.signal);
 if(id==='producers'){
  const pair=usable.filter(x=>['ppi','coreppi'].includes(x.id));
  votes=usable.filter(x=>!['ppi','coreppi'].includes(x.id)).map(x=>x.signal);
  if(pair.length)votes.push(Math.sign(pair.reduce((n,x)=>n+x.signal,0)));
 }
 const up=votes.filter(x=>x>0).length,down=votes.filter(x=>x<0).length;
 const dir=!usable.length?'missing':down>up?'down':up>down?'up':'mixed';
 return {id,label,dir,usable:usable.length,total:indicators.length,indicators,note,
   partial:usable.some(x=>x.partial)};
}
function evaluate(d){
 const groups=[
 family('energy','الطاقة والوقود',[
  indicator('brent','Brent · تغير متوسط السعر الشهري',percent(d,'brent'),'change',3),
  indicator('gasoline','بنزين التجزئة · تغير متوسط السعر الشهري',percent(d,'gasoline'),'change',2),
  indicator('wti','WTI · تغير متوسط السعر الشهري',percent(d,'wti'),'change',3)
 ],'الطاقة تؤثر غالبًا أولًا على التضخم العام. متوسط الشهر الجاري جزئي وليس قراءة نهائية.'),
 family('producers','أسعار المنتجين وتكاليف المدخلات',[
  indicator('ppi','PPI الطلب النهائي · تغير الزخم الشهري',momentum(d,'ppi'),'momchange',0.15),
  indicator('coreppi','Core PPI · تغير الزخم الشهري',momentum(d,'coreppi'),'momchange',0.15),
  indicator('ppicomm','PPI السلع · تغير الزخم الشهري',momentum(d,'ppicomm'),'momchange',0.25),
  indicator('import','أسعار الواردات · تغير الزخم الشهري',momentum(d,'import'),'momchange',0.15)
 ],'تغير PPI لا ينتقل بالكامل أو مباشرة إلى CPI وPCE؛ لا نتعامل معه كمساهمة سعرية.'),
 family('housing','السكن الرسمي',[
  indicator('cpishelter','Shelter CPI · تغير الزخم الشهري',momentum(d,'cpishelter'),'momchange',0.08),
  indicator('cpioer','OER · تغير الزخم الشهري',momentum(d,'cpioer'),'momchange',0.08),
  indicator('cpirent','Rent CPI · تغير الزخم الشهري',momentum(d,'cpirent'),'momchange',0.08)
 ],'سكن CPI مؤشر متأخر؛ غياب الإيجارات الجديدة Zillow/BLS يمنع اعتباره إشارة قيادة مستقلة.'),
 family('demand','طلب الأسر وتكاليف الأجور',[
  indicator('realpce','الإنفاق الحقيقي · تغير الزخم الشهري',momentum(d,'realpce'),'momchange',0.12),
  indicator('retail','التجزئة · تغير الزخم الشهري',momentum(d,'retail'),'momchange',0.25),
  indicator('wages','الأجر الاسمي · تغير الزخم الشهري',momentum(d,'wages'),'momchange',0.08)
 ],'إشارات غير مباشرة قد تعكس تباطؤ الطلب، دون إثبات انتقاله للتضخم.'),
 family('expectations','توقعات التضخم وتسعير السندات',[
  indicator('breakeven5','تعادل تضخم 5 سنوات · تغير بالنقاط',pointChange(d,'breakeven5'),'points',0.10),
  indicator('breakeven10','تعادل تضخم 10 سنوات · تغير بالنقاط',pointChange(d,'breakeven10'),'points',0.10),
  indicator('mich','توقع ميشيغان لسنة · تغير بالنقاط',pointChange(d,'mich'),'points',0.20)
 ],'TIPS يتأثر بمخاطر التضخم والسيولة؛ ليس توقعًا صافيًا أو احتمال قرار فائدة.'),
 family('underlying','استمرارية التضخم الأساسي',[
  indicator('corepce','Core PCE · تغير الزخم الشهري',momentum(d,'corepce'),'momchange',0.08),
  indicator('corecpi','Core CPI · تغير الزخم الشهري',momentum(d,'corecpi'),'momchange',0.08),
  indicator('sticky','Sticky CPI 12m · تغير بالنقاط',pointChange(d,'sticky'),'points',0.15)
 ],'هذه مؤشرات استمرارية متأخرة، وتُستخدم كاختبار مضاد لا كإنذار مبكر.'),
 ];
 // Measured inflation direction: compare recent 3-month annualized pace with 6-month pace.
 function measured(id){
  const h=recent(d,id,7);if(!h||h.partial||h.v.some(x=>x<=0))return null;
  const a=h.v.at(-1),m3=((a/h.v.at(-4))**4-1)*100,m6=((a/h.v[0])**2-1)*100;
  const diff=m3-m6;return {id,m3,m6,diff,period:h.period,state:diff>0.35?'rising':diff<-0.35?'easing':'stable'};
 }
 function observed(ids){
  const readings=ids.map(measured).filter(Boolean);
  const states=[...new Set(readings.map(x=>x.state))];
  return {state:!states.length?'insufficient':states.length===1?states[0]:'mixed',readings,partial:false};
 }
 const headline=observed(['cpi','pce']),core=observed(['corecpi','corepce']);
 const labels={easing:'التضخم يتباطأ',rising:'التضخم يتسارع',stable:'التضخم مستقر نسبيًا',mixed:'اتجاهات متباينة',insufficient:'أدلة غير كافية'};
 const period=d?.series?.corepce?.period||null;
 const external=d?.unconnected||[];
 const waiting=['zori','ism_man_prices','ism_services_prices','sp_flash_input','gscpi','sce_1y']
  .filter(id=>external.some(x=>x.id===id));
 return {headline:{...headline,label:labels[headline.state]},core:{...core,label:labels[core.state]},
  groups,referencePeriod:period,asOf:d?.generatedAt||null,
  connected:Object.values(d?.series||{}).filter(x=>x.status==='connected').length,
  waiting,limitations:'التشخيص يصف وتيرة التضخم المرصودة خلال 3 و6 أشهر؛ المحاور المساندة تشرح الضغوط ولا تحدد اتجاه المؤشر مباشرة.'};
}
function mount(){
 const stats=document.getElementById('stats');if(!stats||document.getElementById('forward-inflation-outlook'))return;
 const box=document.createElement('section');box.className='panel';box.id='forward-inflation-outlook';
 box.style.margin='20px 0';box.style.padding='20px';
 const hero=stats.closest('.inflation-content')?.querySelector('.hero')||document.querySelector('.hero');
 if(hero)hero.insertAdjacentElement('beforebegin',box);
 else stats.insertAdjacentElement('afterend',box);
 box.textContent='جاري حساب مؤشرات اتجاه التضخم...';

 const en=(()=>{try{return localStorage.getItem('econintel-language')!=='ar'}catch{return true}})(), L=(ar,eng)=>en?eng:ar;
 const wrap=stats.closest('.inflation-content');
 const report=document.createElement('section');report.className='labor-health-hero labor-executive';
 box.before(report);
 if(hero)report.before(hero);
 const detail=document.createElement('details');detail.className='panel labor-research-details';const title=document.createElement('summary');title.textContent=L('الأدلة التفصيلية لمصادر الضغوط','Detailed pressure evidence');detail.append(title);box.before(detail);const db=document.createElement('div');db.className='labor-research-body';detail.append(db);db.append(box);
 const rates=stats.closest('section');if(rates)rates.after(detail);const evidence=document.createElement('div');evidence.className='inflation-evidence';detail.before(evidence);
 const sectionNames=[L('حالة التضخم ومصادر الضغط','Inflation conditions and pressure sources'),L('المؤشرات الاقتصادية والرسوم','Economic indicators and charts'),L('المصادر غير المتصلة','Pending data sources')];
 if(wrap){const sections=[...wrap.children].filter(x=>x.tagName==='SECTION'&&x!==report&&x!==rates);sections.slice(0,3).forEach((section,i)=>{const el=document.createElement('details');el.className='panel labor-research-details';const s=document.createElement('summary');s.textContent=sectionNames[i];el.append(s);section.before(el);const body=document.createElement('div');body.className='labor-research-body';el.append(body);body.append(section)});}
 const coverage=document.createElement('section');coverage.className='panel labor-methodology-box';const footer=wrap?.querySelector('footer');if(footer)footer.before(coverage);
 function renderReport(d,r){
 const states={easing:L('التضخم يتباطأ','Inflation is slowing'),rising:L('التضخم يتسارع','Inflation is accelerating'),stable:L('التضخم مستقر نسبيًا','Inflation is broadly stable'),mixed:L('اتجاهات متباينة','Mixed inflation trends'),insufficient:L('أدلة غير كافية','Insufficient evidence')};
 const status={down:L('ضغوط تتراجع','Easing pressure'),up:L('ضغوط ترتفع','Rising pressure'),mixed:L('إشارات مختلطة','Mixed signals'),missing:L('بيانات ناقصة','Insufficient data')};
 const heads={energy:L('الطاقة والوقود','Energy and fuel'),producers:L('أسعار المنتجين والواردات','Producer and import prices'),housing:L('السكن','Housing'),demand:L('الطلب والأجور','Demand and wages'),expectations:L('توقعات التضخم','Inflation expectations'),underlying:L('استمرارية التضخم الأساسي','Underlying inflation persistence')};
 const notes={
 energy:[L('تراجع ضغوط الطاقة يعكس هدوء أسعار الطاقة.','Easing energy pressures reflect cooling energy prices.'),L('ارتفاع ضغوط الطاقة يعكس ارتفاع أسعار الطاقة.','Rising energy pressures reflect higher energy prices.')],
 producers:[L('تباطؤ تكاليف المنتجين والواردات يعكس هدوء تكاليف المدخلات.','Slower producer and import cost momentum reflects easing input costs.'),L('تسارع تكاليف المدخلات يعكس ارتفاع تكاليف المدخلات.','Accelerating input costs reflects rising input costs.')],
 housing:[L('تباطؤ زخم السكن يدعم انحسار التضخم الأساسي، لكنه مؤشر متأخر.','Slower shelter momentum supports easing core inflation, but shelter is a lagging measure.'),L('تسارع زخم السكن يشير إلى استمرار ضغوط التضخم الأساسي.','Accelerating shelter momentum points to persistent core inflation pressure.')],
 demand:[L('الإشارات من الإنفاق والأجور تميل للهدوء، ما يشير إلى هدوء ضغط الطلب.','Spending and wage signals tend to ease, indicating easing demand pressure.'),L('الإشارات من الإنفاق والأجور تميل للارتفاع، ما يشير إلى ارتفاع ضغط الطلب.','Spending and wage signals tend to rise, indicating rising demand pressure.')],
 expectations:[L('تراجع توقعات التضخم وتسعير التعادل يعكس هدوء توقعات المشاركين في السوق.','Cooling expectations and breakevens reflect lower market-implied inflation expectations.'),L('ارتفاع التوقعات وتسعير التعادل يعكس ارتفاع توقعات المشاركين في السوق.','Rising expectations and breakevens reflect higher market-implied inflation expectations.')],
 underlying:[L('مؤشرات التضخم الأساسي والمستمر تميل للهدوء، دون إثبات أن الانحسار مستدام.','Underlying inflation measures tend to cool, without proving lasting disinflation.'),L('مؤشرات التضخم الأساسي والمستمر تشير إلى ضغوط أكثر رسوخًا.','Underlying inflation measures point to more persistent pressures.')]
 };
 const spending=consumerSpending(d);
 const spendingLabels={slowing:L('زخم الإنفاق يتباطأ','Slower spending momentum'),accelerating:L('زخم الإنفاق يتسارع','Stronger spending momentum'),stable:L('زخم مستقر','Stable momentum'),mixed:L('إشارات مختلطة','Mixed signals'),missing:L('بيانات غير كافية','Insufficient data')};
 let spendingText=L('لا تتوفر قراءتان متزامنتان وكاملتان للمبيعات الإجمالية والمبيعات باستثناء السيارات.','Comparable, complete readings for total and ex-auto sales are not yet available.');
 if(spending.state!=='missing'){
 const pct=x=>(x>0?'+':'')+x.toFixed(1)+'%';
 const {total,core,period,state}=spending;
 const change=state==='slowing'?L('زخم مبيعات التجزئة يتباطأ، ما يشير إلى هدوء الطلب الاستهلاكي.','Retail sales momentum is slowing, indicating softer consumer demand.'):state==='accelerating'?L('زخم مبيعات التجزئة يتسارع، ما يشير إلى تحسن الطلب الاستهلاكي.','Retail sales momentum is strengthening, indicating firmer consumer demand.'):state==='stable'?L('وتيرة المبيعات مستقرة مقارنة بالشهر السابق.','Sales growth is unchanged from the previous month.'):L('المؤشران لا يعطيان اتجاهًا موحدًا للطلب.','The two measures do not establish a common demand direction.');
 const flat=total.now===0&&core.now===0?L('المبيعات الاسمية مستقرة تقريبًا هذا الشهر.','Nominal retail sales were broadly flat this month.')+' ':'';
 spendingText=L('فترة البيانات: ','Data period: ')+period+' · '+L('مبيعات التجزئة: ','Retail Sales: ')+pct(total.now)+L(' مقابل ',' vs ')+pct(total.previous)+' · '+L('مبيعات التجزئة باستثناء السيارات: ','Core Retail Sales (ex-autos): ')+pct(core.now)+L(' مقابل ',' vs ')+pct(core.previous)+'. '+flat+change+' '+L('هذه تغيرات شهرية معدلة موسميًا وليست معدلة للتضخم؛ لا تقيس القوة الشرائية الحقيقية مباشرة.','These are seasonally adjusted monthly changes, not inflation-adjusted; they do not directly measure real purchasing power.');
 }
 const consumerHtml='<div class="labor-report-paragraph"><h3>'+L('الإنفاق الاستهلاكي','Consumer Spending')+' <span class="labor-report-status neutral">— '+esc(spendingLabels[spending.state])+'</span></h3><p>'+esc(spendingText)+'</p><p><a href="https://fred.stlouisfed.org/series/RSAFS" target="_blank" rel="noopener">'+L('إجمالي المبيعات','Total sales')+'</a> · <a href="https://fred.stlouisfed.org/series/RSFSXMV" target="_blank" rel="noopener">'+L('باستثناء السيارات','Ex-auto sales')+'</a> · Census / FRED</p></div>';
 const ppi=producerPrices(d);
 const ppiText=(()=>{
  if(!ppi)return L('قراءات أسعار المنتجين العامة والأساسية المتزامنة غير متاحة بعد.','Comparable headline and core producer price readings are not yet available.');
  const pct=x=>(x>0?'+':'')+x.toFixed(1)+'%';
  const {total,core,period}=ppi;
  let msg=L('فترة البيانات: ','Data period: ')+period+' · '+L('أسعار المنتجين العامة: ','Headline PPI: ')+pct(total.now)+L(' مقابل ',' vs ')+pct(total.previous)+' · '+L('أسعار المنتجين الأساسية (باستثناء الغذاء والطاقة): ','Core PPI (ex-food and energy): ')+pct(core.now)+L(' مقابل ',' vs ')+pct(core.previous)+'. ';
  if(total.now<0&&core.now>0)msg+=L('رغم انخفاض أسعار المنتجين العامة، تستمر الأسعار الأساسية في الارتفاع؛ الإشارة متباينة ولا تعني انحسارًا عامًا للضغوط.','Headline producer prices fell, but core prices continued to rise: the evidence is mixed, not a broad easing of pressure.');
  else if(total.now>0&&core.now<0)msg+=L('ارتفعت الأسعار العامة رغم انخفاض الأسعار الأساسية؛ الإشارة متباينة.','Headline prices rose while core prices fell; signals are mixed.');
  else if(total.now<total.previous&&core.now<core.previous)msg+=L('تباطأت وتيرة تغير المؤشرين.','Momentum slowed in both measures.');
  else if(total.now>total.previous&&core.now>core.previous)msg+=L('تسارعت وتيرة تغير المؤشرين.','Momentum accelerated in both measures.');
  else msg+=L('لا يعطي المؤشران إشارة موحدة لتغير الزخم.','The two readings do not establish a common momentum direction.');
  return msg;
 })();
 const items=r.groups.map(g=>{let msg=g.dir==='down'?notes[g.id][0]:g.dir==='up'?notes[g.id][1]:g.dir==='missing'?L('لا تتوفر قراءات كافية لهذا المحور.','There is insufficient evidence for this area.'):L('الإشارات لا تعطي اتجاهًا حاسمًا؛ لا يوجد اتجاه حالي محسوم.','Signals do not establish a clear direction; the current direction is inconclusive.');
 if(g.id==='producers')msg+=' '+ppiText;
 if(g.id==='energy'){for(const id of ['brent','gasoline']){const x=g.indicators.find(i=>i.id===id);if(x?.available&&Math.abs(x.value)>=2){const name=id==='brent'?'Brent':L('البنزين','Gasoline');msg+=' '+(en?name+' '+(x.value<0?'fell':'rose')+' approximately '+Math.abs(x.value).toFixed(1)+'% versus the previous monthly average.':name+' '+(x.value<0?'انخفض':'ارتفع')+' بنحو '+Math.abs(x.value).toFixed(1)+'% مقارنة بمتوسط الشهر السابق.');}}}
 if(g.partial)msg+=' '+L('بعض القراءات للشهر الجاري غير المكتمل.','Some readings cover an incomplete month.');
 return '<div class="labor-report-paragraph"><h3>'+esc(heads[g.id])+' <span class="labor-report-status '+(g.dir==='down'?'support':g.dir==='up'?'weak':'neutral')+'">— '+esc(status[g.dir])+'</span></h3><p>'+esc(msg)+'</p></div>'+(g.id==='demand'?consumerHtml:'')}).join('');
 evidence.innerHTML='<div class="section-title"><h2>'+L('الأدلة التي تدعم التقييم أو تعارضه','Evidence behind the assessment')+'</h2></div><div class="labor-pillar-grid">'+r.groups.map(g=>'<article class="labor-pillar '+(g.dir==='down'?'support':g.dir==='up'?'weak':g.dir==='missing'?'missing':'neutral')+'"><h3>'+esc(heads[g.id])+'</h3><strong>'+esc(status[g.dir])+'</strong><p>'+esc(g.dir==='down'?notes[g.id][0]:g.dir==='up'?notes[g.id][1]:L('لا يوجد اتجاه حاسم','No decisive direction'))+'</p></article>').join('')+'</div><div class="section-title"><h2>'+L('التفاصيل البحثية','Research details')+'</h2></div>';const measuredText=[...r.headline.readings,...r.core.readings].map(x=>esc(({cpi:'CPI',pce:'PCE',corecpi:'Core CPI',corepce:'Core PCE'})[x.id])+' ('+esc(x.period)+'): '+x.m3.toFixed(2)+'% / '+x.m6.toFixed(2)+'%').join(' · ');const age=Date.now()-Date.parse(r.asOf);const fresh=Number.isFinite(age)&&age>=-864e5&&age<7*864e5;
 report.innerHTML='<div class="eyebrow">'+L('التقرير التنفيذي','EXECUTIVE INFLATION REPORT')+'</div><h2>'+esc(fresh?states[r.headline.state]:L('البيانات تحتاج تحديثًا','Data need refreshing'))+'</h2><p style="margin-bottom:14px">'+esc(L('التضخم الأساسي: ','Core inflation: ')+(fresh?states[r.core.state]:L('التقييم معلق','Assessment suspended')))+'</p>'+(fresh?'<p>'+L('زخم 3 أشهر مقابل 6 أشهر (سنويًا): ','Annualized 3-month vs 6-month momentum: ')+esc(measuredText||L('غير متاح','Unavailable'))+'</p>'+items:'<p>'+L('لا يصدر تقييم حالي من بيانات غير حديثة.','No current assessment is issued using stale data.')+'</p>')+'<p style="color:#a9b8cc;margin-top:12px">'+L('الاتجاه يُقاس من المعدلات المرصودة. تباطؤ التضخم يعني أن وتيرة ارتفاع الأسعار تتراجع، وليس بالضرورة أن الأسعار تنخفض.','Direction uses observed inflation rates. Slowing inflation means prices are rising more slowly, not necessarily falling.')+'</p>';
 coverage.innerHTML='<h2>'+L('المنهجية وتغطية البيانات','Research methodology & data coverage')+'</h2><div class="labor-coverage-grid"><div><b>'+r.connected+'/'+d.catalog.length+'</b><span>'+L('سلاسل متصلة','Connected series')+'</span></div><div><b>'+r.groups.length+'</b><span>'+L('محاور ضغوط الأسعار','Price-pressure groups')+'</span></div><div><b>'+r.groups.reduce((n,g)=>n+g.usable,0)+'</b><span>'+L('إشارات قابلة للتحليل في المحرك','Usable directional signals')+'</span></div><div><b>'+d.unconnected.filter(x=>x.id!=='cleveland_nowcast').length+'</b><span>'+L('مصادر قيد الربط','Pending sources')+'</span></div></div><p>'+L('المؤشرات المتصلة تدعم البحث؛ المحرك الاتجاهي يستخدم مجموعة محددة من السلاسل دون احتساب كل السلاسل كأصوات مستقلة. المصادر وفترات القياس موضحة في التفاصيل أعلاه.','Connected series support research; the directional engine uses a defined subset rather than counting each series as an independent vote. Sources and reference periods are shown in the details above.')+'</p>';
 }
 report.textContent=L('جاري إعداد التقرير الاقتصادي...','Preparing economic report...');
 const fill=d=>{
 const r=evaluate(d);renderReport(d,r);
 const labels={down:L('ضغوط تتراجع','Easing pressure'),up:L('ضغوط ترتفع','Rising pressure'),mixed:L('إشارات مختلطة','Mixed signals'),missing:L('غير متاح','Unavailable')};
 box.innerHTML=r.groups.map(g=>'<details style="border:1px solid #2c4159;border-radius:10px;padding:12px;margin:8px 0"><summary>'+esc(g.label)+' · '+esc(labels[g.dir])+'</summary>'+g.indicators.map(i=>'<div style="font-size:13px;margin:6px 0">'+esc(i.label)+': '+(i.available?fmt(i.value,i.unit):L('غير متاح','Unavailable'))+(i.partial?L(' (شهر جزئي)',' (partial month)'):'')+'</div>').join('')+'</details>').join('');
 };
 const reloadReport=()=>fetch('data/inflation-latest.json?t='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(fill)
 .catch(e=>{box.textContent='تعذّر قراءة بيانات التضخم: '+e.message;report.textContent=L('تعذر تحميل التقرير.','Unable to load report.');});reloadReport();document.getElementById('refresh')?.addEventListener('click',reloadReport);
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
}
root.ECON_INFLATION_FORWARD_MOUNT=mount;root.ECON_INFLATION_FORWARD={evaluate,recent,mom,momentum,consumerSpending,producerPrices};
})(typeof window!=='undefined'?window:globalThis);
