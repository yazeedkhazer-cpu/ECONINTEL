
// COT publication dates, distinct from Tuesday observation dates.
// Primary sources: CFTC 2026 release schedule and CFTC historical special announcements.
// If a date lacks an official release reference, show the usual following Friday as
// ESTIMATED, not a verified historical release date.
const CFTC_RELEASE_SCHEDULE='https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm';
const CFTC_SPECIAL_ANNOUNCEMENTS='https://www.cftc.gov/MarketReports/CommitmentsofTraders/HistoricalSpecialAnnouncements/index.htm';
const RELEASE_OVERRIDES={
  // 2025 government-shutdown catch-up (CFTC 09 Dec 2025 revised announcement).
  '2025-09-30':'2025-11-19','2025-10-07':'2025-11-21','2025-10-14':'2025-11-25',
  '2025-10-21':'2025-12-02','2025-10-28':'2025-12-05','2025-11-04':'2025-12-09',
  '2025-11-10':'2025-12-10','2025-11-18':'2025-12-12','2025-11-25':'2025-12-15',
  '2025-12-02':'2025-12-17','2025-12-09':'2025-12-19','2025-12-16':'2025-12-23',
  '2025-12-23':'2025-12-29',
  // National day of mourning.
  '2025-01-07':'2025-01-13',
  // 2023 ION cyber-incident: sequential publication of backlog.
  '2023-01-31':'2023-02-24','2023-02-07':'2023-03-03','2023-02-14':'2023-03-08',
  '2023-02-21':'2023-03-10','2023-02-28':'2023-03-14','2023-03-07':'2023-03-16',
  '2023-03-14':'2023-03-21',
  // Other documented exceptional dates.
  '2021-06-15':'2021-06-21','2020-12-21':'2020-12-28'
};
// Published 2026 timetable, directly transcribed from the official CFTC page.
const RELEASES_2026=[
  '01-05','01-09','01-16','01-23','01-30','02-06','02-13','02-20','02-27',
  '03-06','03-13','03-20','03-27','04-03','04-10','04-17','04-24',
  '05-01','05-08','05-15','05-22','05-29','06-05','06-12','06-22','06-26',
  '07-06','07-10','07-17','07-24','07-31','08-07','08-14','08-21','08-28',
  '09-04','09-11','09-18','09-25','10-02','10-09','10-16','10-23','10-30',
  '11-06','11-16','11-20','11-30','12-04','12-11','12-16','12-18','12-23','12-30'
].map(x=>'2026-'+x);
// From the CFTC semiweekly calendar effective December 16, 2026. Dates are scheduled, not proof of publication.
const RELEASES_2027=[
 '01-04','01-06','01-08','01-13','01-15','01-20','01-22','01-27','01-29',
 '02-03','02-05','02-10','02-12','02-17','02-19','02-24','02-26',
 '03-03','03-05','03-10','03-12','03-17','03-19','03-24','03-26','03-31',
 '04-02','04-07','04-09','04-14','04-16','04-21','04-23','04-28','04-30',
 '05-05','05-07','05-12','05-14','05-19','05-21','05-26','05-28',
 '06-02','06-04','06-09','06-11','06-16','06-21','06-23','06-25','06-30',
 '07-02','07-07','07-09','07-14','07-16','07-21','07-23','07-28','07-30',
 '08-04','08-06','08-11','08-13','08-18','08-20','08-25','08-27',
 '09-01','09-03','09-08','09-10','09-15','09-17','09-22','09-24','09-29',
 '10-01','10-06','10-08','10-13','10-15','10-20','10-22','10-27','10-29',
 '11-03','11-05','11-10','11-15','11-17','11-19','11-24','11-29',
 '12-01','12-03','12-08','12-10','12-15','12-17','12-22','12-27','12-29'
].map(x=>'2027-'+x);
const SEMIWEEKLY_START='2026-12-14';
function releaseMetadata(asOf){
  if(RELEASE_OVERRIDES[asOf])return {date:RELEASE_OVERRIDES[asOf],status:'confirmed',source:'CFTC — إعلان خاص',sourceUrl:CFTC_SPECIAL_ANNOUNCEMENTS};
  const d=new Date(asOf+'T12:00:00Z');
  if(Number.isNaN(d.getTime()))throw new Error('تاريخ المراكز غير صالح: '+asOf);
  if(asOf>=SEMIWEEKLY_START){
    // Monday positions are due Wednesday; Wednesday positions are due Friday.
    // Match delayed dates only within the corresponding release window.
    const weekday=d.getUTCDay();
    d.setUTCDate(d.getUTCDate()+2);
    const expected=d.toISOString().slice(0,10);
    const maxDelay=weekday===3?3:2;
    const scheduled=(weekday===1||weekday===3)?[...RELEASES_2026,...RELEASES_2027].find(x=>x>=expected && Date.parse(x+'T12:00:00Z')-d.getTime()<=maxDelay*86400000):null;
    if(scheduled)return {date:scheduled,status:'scheduled',source:'CFTC — جدول النشر نصف الأسبوعي (مجدول، قابل للتغيير)',sourceUrl:CFTC_RELEASE_SCHEDULE};
    return {date:expected,status:'estimated',source:'موعد تقديري وفق النظام نصف الأسبوعي؛ يحتاج تحققًا من العطلات والنشر الفعلي',sourceUrl:CFTC_RELEASE_SCHEDULE};
  }
  if(asOf>='2025-12-30' && asOf<'2027-01-01'){
    const expected=RELEASES_2026.find(x=>x>asOf && (Date.parse(x+'T12:00:00Z')-d.getTime())<=9*86400000);
    if(expected)return {date:expected,status:'scheduled',source:'CFTC — جدول نشر 2026 (مجدول، قابل للتغيير)',sourceUrl:CFTC_RELEASE_SCHEDULE};
  }
  // Published on following Friday in ordinary weeks: NOT official historical confirmation.
  const nextFriday=(5-d.getUTCDay()+7)%7;
  d.setUTCDate(d.getUTCDate()+nextFriday);
  return {date:d.toISOString().slice(0,10),status:'estimated',source:'موعد الجمعة المعتاد (غير موثّق)',sourceUrl:CFTC_RELEASE_SCHEDULE};
}
function releaseInfo(w){return w.release||releaseMetadata(w.date)}
function releaseDay(w){return releaseInfo(w).date}
function releaseLabel(w){const r=releaseInfo(w);return (r.status==='estimated'?'≈ ':r.status==='scheduled'?'† ':'')+shortDate(r.date)}
function sourceStatus(w){const r=releaseInfo(w);return r.status==='confirmed'?'تاريخ منشور في إعلان رسمي':r.status==='scheduled'?'بحسب جدول CFTC الرسمي، مجدول وليس إثباتًا للنشر الفعلي':'تاريخ تقديري، يحتاج توثيقًا'}
function shortDate(iso){const a=String(iso).split('-');return a.length===3?`${a[2]}/${a[1]}/${a[0]}`:iso}
async function fetchCotWeeks(){let j;try{let r=await fetch('api/cot.json',{cache:'no-store'});j=await r.json()}catch{}if(!j?.ok){const url=new URL('https://publicreporting.cftc.gov/resource/72hh-3qpy.json');url.search=new URLSearchParams({'$where':"cftc_contract_market_code = '088691'",'$order':'report_date_as_yyyy_mm_dd DESC','$limit':'262'});let r=await fetch(url);if(!r.ok)throw Error('CFTC HTTP '+r.status);const data=await r.json();let weeks=data.map(x=>({date:String(x.report_date_as_yyyy_mm_dd).slice(0,10),oi:Number(x.open_interest_all),long:Number(x.m_money_positions_long_all),short:Number(x.m_money_positions_short_all)})).reverse();if(weeks.length<6||weeks.some((w,i)=>!/^\\d{4}-\\d{2}-\\d{2}$/.test(w.date)||![w.oi,w.long,w.short].every(Number.isFinite)||w.oi<=0||w.long<0||w.short<0||(i>0&&w.date<=weeks[i-1].date)))throw Error('Invalid CFTC data');j={ok:true,data:{weeks,current:weeks.at(-1),previous:weeks.at(-2),source:url.origin,type:'Disaggregated Futures Only',contract:'088691'}}}if(!j.data?.weeks||j.data.weeks.length<6)throw Error('عدد التقارير غير كافٍ');return j.data.weeks.map(w=>({...w,release:releaseMetadata(w.date)}));}
