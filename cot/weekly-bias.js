(()=>{
const $=id=>document.getElementById(id);
const fmt=x=>Number(x).toLocaleString('en-US');
const signed=x=>(x>0?'+':'')+fmt(x);
const net=w=>w.long-w.short;
let ar=false;try{ar=localStorage.getItem('econintel-language')==='ar'}catch{}
const t=(a,b)=>ar?a:b;
if(!ar)document.querySelectorAll('#weeklyBiasPanel [data-en]').forEach(el=>el.textContent=el.dataset.en);
let weeks=null;
function evaluateFourWeeks(all,index){
  if(index<4)return null;
  const current=all[index],legacy=current.date<'2026-12-14',day=86400000;
  let baseIndex=index-4;
  if(!legacy){
    const target=Date.parse(current.date)-28*day;
    let distance=Infinity;baseIndex=-1;
    for(let i=index-1;i>=0;i--){
      const delta=Math.abs(Date.parse(all[i].date)-target);
      if(delta<=distance){distance=delta;baseIndex=i;}
      if(Date.parse(all[i].date)<target-3*day)break;
    }
    if(baseIndex<0||distance>3*day||index-baseIndex<4)return null;
    for(let i=baseIndex+1;i<=index;i++){
      const gap=(Date.parse(all[i].date)-Date.parse(all[i-1].date))/day;
      if(gap<=0||gap>10)return null;
    }
  }
  const base=all[baseIndex],count=index-baseIndex;
  const dL=current.long-base.long,dS=current.short-base.short,dN=net(current)-net(base),dO=current.oi-base.oi;
  let nSteps=0,up=0,down=0,flat=0;const arrows=[];
  for(let i=baseIndex+1;i<=index;i++){
    const change=net(all[i])-net(all[i-1]);nSteps+=Math.sign(change);
    if(change>0){up++;arrows.push('↑')}else if(change<0){down++;arrows.push('↓')}else{flat++;arrows.push('→')}
  }
  const positive=dN>0,negative=dN<0;
  const bias=positive?'BUY':negative?'SELL':'NEUTRAL';
  const subtype=positive?(dL>0?'بناء مراكز Long':'تحسن صافي التموضع دون بناء Long صافٍ'):negative?(dS>0?'زيادة مراكز Short':'تراجع صافي التموضع دون بناء Short صافٍ'):'صافي التموضع لم يتغير';
  const netPctOI=base.oi>0?100*dN/base.oi:null; const aligned=positive?up:negative?down:null;
  return {bias,subtype,nSteps,up,down,flat,dL,dS,dN,dO,netPctOI,aligned,baseDate:base.date,count,legacy,arrows,days:(Date.parse(current.date)-Date.parse(base.date))/day};
}

function unavailable(message){
  $('bias').textContent=t('بيانات غير كافية','NO DATA');$('bias').className='pill neutral';
  $('plan').textContent=message;$('metrics').innerHTML='';$('reasons').innerHTML='';$('confirmation').textContent='';
}
function renderWeeklyBias(){
  if(!weeks)return;
  const last=weeks.at(-1),model=evaluateFourWeeks(weeks,weeks.length-1);
  if(!model){unavailable(t('لا توجد بيانات كافية لحساب انحياز أربعة أسابيع.','Insufficient data to calculate the four-week bias.'));return}
  const {bias,dL,dS,dN,dO,subtype,up,down,flat,count,aligned,netPctOI,arrows,baseDate,days}=model;
  $('bias').textContent=bias;$('bias').className='pill '+(bias==='BUY'?'buy':bias==='SELL'?'sell':'neutral');
  $('plan').textContent=(bias==='BUY'?t('الانحياز المؤسسي موجب: صافي المراكز ارتفع خلال فترة الرصد. لا يدل ذلك وحده على قوة التحول أو إشارة دخول.','Positive institutional positioning bias: net positions increased over the observation window. This alone does not establish the strength of the shift or signal an entry.'):bias==='SELL'?t('الانحياز المؤسسي سالب: صافي المراكز انخفض خلال فترة الرصد. لا يدل ذلك وحده على قوة التحول أو إشارة دخول.','Negative institutional positioning bias: net positions decreased over the observation window. This alone does not establish the strength of the shift or signal an entry.'):t('الانحياز المؤسسي محايد: إجمالي تغير صافي المراكز يساوي صفرًا.','Neutral institutional positioning bias: cumulative net change is zero.'))+t(' تاريخ النشر: ',' Release date: ')+releaseLabel(last)+t(' (مراكز ',' (Positions ')+shortDate(last.date)+').';
  $('metrics').innerHTML=[
   [t('تغير Long / 4 أسابيع','Change in Long / 4 weeks'),signed(dL)],
   [t('تغير Short / 4 أسابيع','Change in Short / 4 weeks'),signed(dS)],
   [t('تغير Net / 4 أسابيع','Change in Net / 4 weeks'),signed(dN)],
   [t('تغير OI / 4 أسابيع','Change in OI / 4 weeks'),signed(dO)],
   [t('اتساق تغير Net','Consistency of changes in Net'),up+' ↑ / '+down+' ↓ / '+flat+' →'],
   [t('التغيرات الموافقة للاتجاه التراكمي','Changes aligned with cumulative direction'),aligned===null?'—':aligned+' / '+count],
   [t('مدة الرصد (أيام)','Observation window (days)'),days],
   [t('تغير Net نسبةً إلى OI في بداية الفترة','Net change as % of initial OI'),netPctOI===null?'—':(netPctOI>0?'+':'')+netPctOI.toFixed(2)+'%']
  ].map(([label,value])=>'<div class="metric">'+label+'<b>'+value+'</b></div>').join('');
  const subtypeEn=bias==='BUY'?(dL>0?'Building net long positions':'Improving net positioning without net long additions'):bias==='SELL'?(dS>0?'Increasing net short positions':'Deteriorating net positioning without net short additions'):'Net positioning unchanged';
  const reasons=[
   t('تموضع Managed Money: '+subtype+'. تغير Net خلال فترة الرصد: '+signed(dN)+' عقد.','Managed Money positioning: '+subtypeEn+'. Net change over the observation window: '+signed(dN)+' contracts.'),
   t('Long '+signed(dL)+' عقد، وShort '+signed(dS)+' عقد. لا نعتبر تقليص Long مساويًا تلقائيًا لبناء Short.','Long '+signed(dL)+' contracts; Short '+signed(dS)+' contracts. A reduction in longs is not automatically equivalent to opening shorts.'),
   t('إجمالي Open Interest '+(dO>0?'زاد':dO<0?'انخفض':'لم يتغير')+' بمقدار '+fmt(Math.abs(dO))+' عقد. هذا يعكس إجمالي المشاركة ولا يثبت وحده نوع المراكز الجديدة.','Total Open Interest '+(dO>0?'increased by ':dO<0?'decreased by ':'changed by ')+fmt(Math.abs(dO))+' contracts. This reflects aggregate participation and does not establish the type of new positions.'),
   t('اتجاه الصافي بين التقارير: '+arrows.join(' ')+'. الاتساق مؤشر ثانوي ولا يغير الانحياز التراكمي.','Net direction between reports: '+arrows.join(' ')+'. Consistency is secondary and does not change cumulative bias.'),
   t('فترة الرصد: ','Observation window: ')+shortDate(baseDate)+' — '+shortDate(last.date)+'.'
  ];
  $('reasons').innerHTML=reasons.map(x=>'<li>'+x+'</li>').join('');
  const st=$('structure').value;
  const name={unknown:t('غير محدد','Unspecified'),up:t('صاعد','Bullish'),down:t('هابط','Bearish'),sideways:t('عرضي','Sideways')}[st];
  const match=(bias==='BUY'&&st==='up')||(bias==='SELL'&&st==='down'),conflict=(bias==='BUY'&&st==='down')||(bias==='SELL'&&st==='up');
  $('confirmation').textContent=t('هيكل السعر: ','Price structure: ')+name+' — '+(st==='unknown'?t('لم يتم تقييم التأكيد بعد.','Confirmation not yet assessed.'):bias==='NEUTRAL'?t('لا يوجد انحياز مؤسسي للمقارنة.','No directional positioning bias to compare.'):match?t('يؤكد الانحياز المؤسسي.','Supports the positioning bias.'):conflict?t('يتعارض مع الانحياز المؤسسي.','Conflicts with the positioning bias.'):t('لا يقدم تأكيدًا اتجاهيًا واضحًا.','No clear directional confirmation.'))+t(' لا يغير هذا العامل نتيجة ',' This factor does not change the result of ')+bias+'.';
}
async function loadWeeklyBias(){
  weeks=null;unavailable(t('جارٍ جلب بيانات COT...','Loading COT data...'));$('bias').textContent=t('بانتظار البيانات','AWAITING DATA');
  try{weeks=await fetchCotWeeks();renderWeeklyBias()}catch(e){unavailable(t('تعذر جلب بيانات COT.','Could not retrieve COT data.'))}
}
$('structure').addEventListener('change',renderWeeklyBias);
window.loadWeeklyBias=loadWeeklyBias;
loadWeeklyBias();
})();