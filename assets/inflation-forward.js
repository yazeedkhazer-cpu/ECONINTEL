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
 const usable=indicators.filter(x=>x.available),up=usable.filter(x=>x.signal>0).length,down=usable.filter(x=>x.signal<0).length;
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
 const pick=ids=>groups.filter(x=>ids.includes(x.id));
 function outlook(ids,required){
  const subset=pick(ids).filter(x=>x.dir!=='missing'),up=subset.filter(x=>x.dir==='up').length,down=subset.filter(x=>x.dir==='down').length,mixed=subset.filter(x=>x.dir==='mixed').length;
  const active=subset.length;
  const state=active<required?'insufficient':down>=2&&down>up?'easing':up>=2&&up>down?'rising':'mixed';
  return {state,up,down,mixed,active,required,partial:subset.some(x=>x.partial)};
 }
 const headline=outlook(['energy','producers','housing','demand','expectations'],3);
 const core=outlook(['producers','housing','demand','expectations','underlying'],4);
 const labels={easing:'إشارات تميل لانحسار الضغوط',rising:'إشارات تميل لزيادة الضغوط',mixed:'إشارات متعارضة — لا اتجاه محسوم',insufficient:'أدلة غير كافية'};
 const period=d?.series?.corepce?.period||null;
 const external=d?.unconnected||[];
 const waiting=['zori','ism_man_prices','ism_services_prices','sp_flash_input','gscpi','sce_1y','cleveland_nowcast']
  .filter(id=>external.some(x=>x.id===id));
 return {headline:{...headline,label:labels[headline.state]},core:{...core,label:labels[core.state]},
  groups,referencePeriod:period,asOf:d?.generatedAt||null,
  connected:Object.values(d?.series||{}).filter(x=>x.status==='connected').length,
  waiting,calibrated:false,limitations:'هذه قراءة اتجاهية مشروطة لا تتنبأ برقم CPI أو PCE، ولا تثبت أنها تسبق السوق. البيانات مراجعة وقد تتأخر عن تاريخ النشر، وبيانات شهر الطاقة الحالي جزئية، وPMI/Zillow غير متصلين. لا توجد نسب نجاح أو احتمالات مُعايرة.'};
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
 const detail=document.createElement('details');detail.className='panel labor-research-details';const title=document.createElement('summary');title.textContent=L('الأدلة التفصيلية للتقييم الاستشرافي','Detailed forward-looking evidence');detail.append(title);box.before(detail);const db=document.createElement('div');db.className='labor-research-body';detail.append(db);db.append(box);
 const rates=stats.closest('section');if(rates)rates.after(detail);const evidence=document.createElement('div');evidence.className='inflation-evidence';detail.before(evidence);
 const sectionNames=[L('حالة التضخم ومصادر الضغط','Inflation conditions and pressure sources'),L('مختبر التوقعات التجريبي','Experimental forecast workbench'),L('المؤشرات الاقتصادية والرسوم','Economic indicators and charts'),L('المصادر غير المتصلة','Pending data sources')];
 if(wrap){const sections=[...wrap.children].filter(x=>x.tagName==='SECTION'&&x!==report&&x!==rates);sections.slice(0,4).forEach((section,i)=>{const el=document.createElement('details');el.className='panel labor-research-details';const s=document.createElement('summary');s.textContent=sectionNames[i];el.append(s);section.before(el);const body=document.createElement('div');body.className='labor-research-body';el.append(body);body.append(section)});}
 const coverage=document.createElement('section');coverage.className='panel labor-methodology-box';const footer=wrap?.querySelector('footer');if(footer)footer.before(coverage);
 function renderReport(d,r){
 const states={easing:L('ضغوط تميل للانحسار','Pressures tending to ease'),rising:L('ضغوط تميل للارتفاع','Pressures tending to rise'),mixed:L('إشارات متعارضة','Mixed signals'),insufficient:L('أدلة غير كافية','Insufficient evidence')};
 const status={down:L('ضغوط تتراجع','Easing pressure'),up:L('ضغوط ترتفع','Rising pressure'),mixed:L('إشارات مختلطة','Mixed signals'),missing:L('بيانات ناقصة','Insufficient data')};
 const heads={energy:L('الطاقة والوقود','Energy and fuel'),producers:L('أسعار المنتجين والواردات','Producer and import prices'),housing:L('السكن','Housing'),demand:L('الطلب والأجور','Demand and wages'),expectations:L('توقعات التضخم','Inflation expectations'),underlying:L('استمرارية التضخم الأساسي','Underlying inflation persistence')};
 const notes={
 energy:[L('تراجع ضغوط الطاقة قد يخفف التضخم العام.','Easing energy pressures may reduce headline inflation.'),L('ارتفاع ضغوط الطاقة قد يرفع التضخم العام.','Rising energy pressures may lift headline inflation.')],
 producers:[L('تباطؤ تكاليف المنتجين والواردات قد يقلل انتقال الضغوط للأسعار النهائية.','Slower producer and import cost momentum may reduce pressure on consumer prices.'),L('تسارع تكاليف المدخلات قد يرفع ضغوط الأسعار النهائية.','Accelerating input costs may raise consumer-price pressures.')],
 housing:[L('تباطؤ زخم السكن يدعم انحسار التضخم الأساسي، لكنه مؤشر متأخر.','Slower shelter momentum supports easing core inflation, but shelter is a lagging measure.'),L('تسارع زخم السكن يشير إلى استمرار ضغوط التضخم الأساسي.','Accelerating shelter momentum points to persistent core inflation pressure.')],
 demand:[L('الإشارات من الإنفاق والأجور تميل للهدوء، ما قد يخفف ضغط الطلب.','Spending and wage signals tend to ease, potentially reducing demand pressure.'),L('الإشارات من الإنفاق والأجور تميل للارتفاع، ما قد يدعم ضغوط الطلب.','Spending and wage signals tend to rise, potentially sustaining demand pressure.')],
 expectations:[L('تراجع توقعات التضخم وتسعير التعادل يخفف إشارات المخاطر المستقبلية.','Cooling expectations and breakevens suggest reduced future inflation risk.'),L('ارتفاع التوقعات وتسعير التعادل يشير إلى مخاطر تضخمية أعلى.','Rising expectations and breakevens suggest higher inflation risk.')],
 underlying:[L('مؤشرات التضخم الأساسي والمستمر تميل للهدوء، دون إثبات أن الانحسار مستدام.','Underlying inflation measures tend to cool, without proving lasting disinflation.'),L('مؤشرات التضخم الأساسي والمستمر تشير إلى ضغوط أكثر رسوخًا.','Underlying inflation measures point to more persistent pressures.')]
 };
 const items=r.groups.map(g=>{let msg=g.dir==='down'?notes[g.id][0]:g.dir==='up'?notes[g.id][1]:g.dir==='missing'?L('لا تتوفر قراءات كافية لهذا المحور.','There is insufficient evidence for this area.'):L('الإشارات لا تعطي اتجاهًا حاسمًا؛ نحتاج إلى تأكيد من القراءات المقبلة.','Signals do not establish a clear direction; further readings are needed.');
 if(g.id==='energy'){for(const id of ['brent','gasoline']){const x=g.indicators.find(i=>i.id===id);if(x?.available&&Math.abs(x.value)>=2){const name=id==='brent'?'Brent':L('البنزين','Gasoline');msg+=' '+(en?name+' '+(x.value<0?'fell':'rose')+' approximately '+Math.abs(x.value).toFixed(1)+'% versus the previous monthly average.':name+' '+(x.value<0?'انخفض':'ارتفع')+' بنحو '+Math.abs(x.value).toFixed(1)+'% مقارنة بمتوسط الشهر السابق.');}}}
 if(g.partial)msg+=' '+L('بعض القراءات للشهر الجاري غير المكتمل.','Some readings cover an incomplete month.');
 return '<div class="labor-report-paragraph"><h3>'+esc(heads[g.id])+' <span class="labor-report-status '+(g.dir==='down'?'support':g.dir==='up'?'weak':'neutral')+'">— '+esc(status[g.dir])+'</span></h3><p>'+esc(msg)+'</p></div>'}).join('');
 evidence.innerHTML='<div class="section-title"><h2>'+L('الأدلة التي تدعم التقييم أو تعارضه','Evidence behind the assessment')+'</h2></div><div class="labor-pillar-grid">'+r.groups.map(g=>'<article class="labor-pillar '+(g.dir==='down'?'support':g.dir==='up'?'weak':g.dir==='missing'?'missing':'neutral')+'"><h3>'+esc(heads[g.id])+'</h3><strong>'+esc(status[g.dir])+'</strong><p>'+esc(g.dir==='down'?notes[g.id][0]:g.dir==='up'?notes[g.id][1]:L('لا يوجد اتجاه حاسم','No decisive direction'))+'</p></article>').join('')+'</div><div class="section-title"><h2>'+L('التفاصيل البحثية','Research details')+'</h2></div>';const age=Date.now()-Date.parse(r.asOf);const fresh=Number.isFinite(age)&&age>=-864e5&&age<7*864e5;
 report.innerHTML='<div class="eyebrow">'+L('التقرير التنفيذي','EXECUTIVE INFLATION REPORT')+'</div><h2>'+esc(fresh?states[r.headline.state]:L('البيانات تحتاج تحديثًا','Data need refreshing'))+'</h2><p style="margin-bottom:14px">'+esc(L('التضخم الأساسي: ','Core inflation: ')+(fresh?states[r.core.state]:L('التقييم معلق','Assessment suspended')))+'</p>'+(fresh?items:'<p>'+L('لا يصدر تقييم حالي من بيانات غير حديثة.','No current assessment is issued using stale data.')+'</p>')+'<p style="color:#a9b8cc;margin-top:12px">'+L('هذه قراءة اتجاهية بحثية أولية وليست توقعًا رقميًا مثبت الدقة.','This is a preliminary directional research assessment, not an accuracy-validated numerical forecast.')+'</p>';
 coverage.innerHTML='<h2>'+L('المنهجية وتغطية البيانات','Research methodology & data coverage')+'</h2><div class="labor-coverage-grid"><div><b>'+r.connected+'/'+d.catalog.length+'</b><span>'+L('سلاسل متصلة','Connected series')+'</span></div><div><b>'+r.groups.length+'</b><span>'+L('محاور استشرافية','Forward-looking groups')+'</span></div><div><b>'+r.groups.reduce((n,g)=>n+g.usable,0)+'</b><span>'+L('إشارات قابلة للتحليل في المحرك','Usable directional signals')+'</span></div><div><b>'+d.unconnected.length+'</b><span>'+L('مصادر قيد الربط','Pending sources')+'</span></div></div><p>'+L('المؤشرات المتصلة تدعم البحث؛ المحرك الاتجاهي يستخدم مجموعة محددة من السلاسل دون احتساب كل السلاسل كأصوات مستقلة. المصادر وفترات القياس موضحة في التفاصيل أعلاه.','Connected series support research; the directional engine uses a defined subset rather than counting each series as an independent vote. Sources and reference periods are shown in the details above.')+'</p>';
 }
 report.textContent=L('جاري إعداد التقرير الاقتصادي...','Preparing economic report...');
 const label={down:'تخفيف الضغوط',up:'زيادة الضغوط',mixed:'إشارات متباينة',missing:'غير متاح'};
 const fill=d=>{
  const r=evaluate(d),h=r.headline,c=r.core;renderReport(d,r);
  const readableDate=r.asOf?new Intl.DateTimeFormat('ar-JO',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Amman'}).format(new Date(r.asOf)):'غير متاح';
  const headlineLabel=h.state==='easing'?'ضغوط تميل للانحسار':h.label;
  const coreLabel=c.state==='easing'?'إشارات هدوء مع مخاطر مستمرة':c.label;
  const energy=r.groups.find(x=>x.id==='energy');
  const production=r.groups.find(x=>x.id==='producers');
  const underlying=r.groups.find(x=>x.id==='underlying');
  const find=(group,id)=>group?.indicators.find(x=>x.id===id);
  const brent=find(energy,'brent'),gasoline=find(energy,'gasoline'),ppi=find(production,'ppi'),sticky=find(underlying,'sticky');
  const causes=[];
  const periodMonth=d?.series?.brent?.period||'';
  const monthText=/^\d{4}-\d{2}$/.test(periodMonth)?
    new Intl.DateTimeFormat('ar-JO',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(periodMonth+'-01T00:00:00Z')):'الفترة الأخيرة';
  if(brent?.available && Math.abs(brent.value)>=2)
    causes.push('متوسط Brent في '+monthText+(brent.value<0?' أقل':' أعلى')+' بنحو '+Math.abs(brent.value).toFixed(1)+'% من الشهر السابق');
  if(gasoline?.available && Math.abs(gasoline.value)>=2)
    causes.push('البنزين '+(gasoline.value<0?'أقل':'أعلى')+' بنحو '+Math.abs(gasoline.value).toFixed(1)+'%');
  if(ppi?.available && Math.abs(ppi.value)>=0.15)
    causes.push('زخم PPI '+(ppi.value<0?'انخفض':'ارتفع')+' عن الشهر السابق');
  if(sticky?.available && sticky.signal>0)
    causes.push('بعض مؤشرات التضخم المستمر ارتفعت');
  if(!causes.length)causes.push('الإشارات القيادية متباينة أو لا تتوافر بيانات كافية لتحديد السبب');
  const label={down:'تخفيف الضغوط',up:'زيادة الضغوط',mixed:'إشارات متباينة',missing:'غير متاح'};
  box.innerHTML='<div style="font-size:12px;color:#9ab9d8;font-weight:600">الملخص التنفيذي · قراءة استشرافية أولية — '+esc(readableDate)+'</div>'+
   '<h2 style="margin:10px 0 8px">إلى أين يتجه التضخم الأمريكي؟</h2>'+
   '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:16px 0">'+
   [['التضخم العام','الأشهر القريبة',headlineLabel],['التضخم الأساسي','الأشهر القادمة',coreLabel]].map(([title,horizon,reading])=>
    '<div style="border:1px solid #38516b;border-radius:12px;padding:16px"><small>'+esc(title)+'</small>'+
    '<h3 style="margin:8px 0 4px">'+esc(reading)+'</h3><small style="color:#a2b6ce">'+esc(horizon)+'</small></div>').join('')+
   '</div><p><strong>ليش؟</strong> '+esc(causes.join('، '))+'. '+(c.state==='easing'?'لكن التضخم الأساسي ما زال يحتاج تأكيدًا قبل اعتبار الهدوء مستدامًا.':'اتجاه التضخم الأساسي لم يُحسم بعد.')+'</p>'+
   '<p style="font-size:12px;color:#c3af80;margin-top:9px">'+
    (h.partial||c.partial?'بعض المقارنات تعتمد على شهر أسعار جزئي وغير مكتمل. ':'')+
    'هذه فرضيات اتجاهية أولية وليست توقعات مثبتة الدقة. تاريخ العرض هو تاريخ تحديث البيانات وليس موعد صدور CPI/PCE.</p>'+
   '<details style="margin-top:14px;border-top:1px solid #38516b;padding-top:12px"><summary style="cursor:pointer;font-weight:600">عرض الأدلة المؤيدة والمعارضة بالتفصيل</summary>'+
   '<p style="font-size:12px;color:#b7c6d7">محاور التضخم العام: '+h.down+' تهدأ · '+h.up+' ترتفع · '+h.mixed+' مختلطة. المحاور الأساسية: '+c.down+' تهدأ · '+c.up+' ترتفع · '+c.mixed+' مختلطة.</p>'+
   '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px">'+
    r.groups.map(g=>'<details style="border:1px solid #2c4159;border-radius:10px;padding:12px"><summary style="cursor:pointer"><b>'+
    esc(g.label)+'</b> · '+esc(label[g.dir])+'</summary><p style="font-size:12px">'+esc(g.note)+'</p>'+
    g.indicators.map(i=>'<div style="font-size:13px;margin:6px 0">'+esc(i.label)+': '+(i.available?fmt(i.value,i.unit):'غير متاح')+
       (i.partial?' (شهر جزئي)':'')+'</div>').join('')+'</details>').join('')+'</div>'+
   '<p style="font-size:12px;color:#a8b8cd;margin-top:14px">مصادر لم تُربط بعد: '+esc(r.waiting.join(' · ')||'لا يوجد')+
   '<br>'+esc(r.limitations)+'</p></details>';
 };
 const reloadReport=()=>fetch('data/inflation-latest.json?t='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(fill)
 .catch(e=>{box.textContent='تعذّر قراءة بيانات التوقع الاتجاهي: '+e.message;report.textContent=L('تعذر تحميل التقرير.','Unable to load report.');});reloadReport();document.getElementById('refresh')?.addEventListener('click',reloadReport);
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
}
root.ECON_INFLATION_FORWARD_MOUNT=mount;root.ECON_INFLATION_FORWARD={evaluate,recent,mom,momentum};
})(typeof window!=='undefined'?window:globalThis);
