'use strict';
const assert=require('node:assert/strict');
require('../assets/inflation-forward.js');
const m=globalThis.ECON_INFLATION_FORWARD;
assert.equal(typeof m.evaluate,'function');
function make(values,partial=false){
 const months=Array.from({length:5},(_,i)=>'2026-'+String(i+7).padStart(2,'0'));
 return {catalog:[{id:'brent',kind:'commodity',frequency:'daily'}],series:{brent:{status:'connected',partialPeriod:partial,period:months.at(-1),history:values.map((v,i)=>[months[i],v])}},unconnected:[]};
}
assert.equal(m.recent(make([10,11,12,13,14]),'brent',2).period,'2026-11');
assert.equal(m.mom(make([10,11,12,13,14]),'brent'),(14/13-1)*100);
let missing=make([10,11,12,13,14]);
missing.series.brent.history.splice(3,1);
assert.equal(m.mom(missing,'brent'),null,'No silent comparison across missing observation months');
const easing=make([100,105,108,100,85],true),e=m.evaluate(easing);
assert.equal(e.groups.length,6);
assert.equal(e.groups[0].dir,'down');
assert.equal(e.groups[0].partial,true);
assert.equal(e.headline.state,'insufficient','Do not infer economy-wide direction from oil alone');
const empty={series:{},catalog:[],unconnected:[]};
assert.equal(m.evaluate(empty).core.state,'insufficient');
console.log('Forward inflation research: continuity, partial periods and coverage tests passed');

// Observed inflation is determined by measured CPI/PCE momentum, not commodity votes.
function observed(rates){let v=100;const history=[['2026-01',v],...rates.map((r,i)=>['2026-'+String(i+2).padStart(2,'0'),v*=1+r/100])];return {catalog:[{id:'cpi',kind:'price',frequency:'monthly'}],series:{cpi:{status:'connected',period:history.at(-1)[0],history}},unconnected:[]};}
assert.equal(m.evaluate(observed([1,1,1,.2,.2,.2])).headline.state,'easing');
assert.equal(m.evaluate(observed([.2,.2,.2,1,1,1])).headline.state,'rising');
assert.equal(m.evaluate(observed([.3,.3,.3,.3,.3,.3])).headline.state,'stable');

const months=['2026-09','2026-10','2026-11'];
const retailData={catalog:['retail','retailcore'].map(id=>({id,frequency:'monthly'})),series:Object.fromEntries([['retail',[100,100.3,100.3]],['retailcore',[100,100.6,100.6]]].map(([id,values])=>[id,{status:'connected',period:months.at(-1),history:values.map((v,i)=>[months[i],v])}])),unconnected:[]};
let spending=m.consumerSpending(retailData);
assert.equal(spending.state,'slowing');
assert.equal(spending.total.now,0);
assert.equal(spending.total.previous,.3);
assert.equal(spending.core.previous,.6);
assert.equal(m.evaluate(retailData).groups.length,6);
assert.equal(m.evaluate(retailData).groups.find(g=>g.id==='demand').total,3);
retailData.series.retailcore.history[2][0]='2026-12';
assert.equal(m.consumerSpending(retailData).state,'missing');
console.log('Consumer spending: comparisons and no duplicate votes passed');

const ppiData={catalog:['ppi','coreppi'].map(id=>({id,frequency:'monthly'})),series:Object.fromEntries([['ppi',[159.792,159.931,159.731]],['coreppi',[156.315,156.299,156.991]]].map(([id,values])=>[id,{status:'connected',period:months.at(-1),history:values.map((v,i)=>[months[i],v])}])),unconnected:[]};
const prices=m.producerPrices(ppiData);
assert.equal(prices.total.now,-.1);
assert.equal(prices.core.now,.4);
assert.equal(m.evaluate(ppiData).groups.find(g=>g.id==='producers').dir,'mixed','Conflicting headline/core PPI share one neutral vote');
assert.equal(m.evaluate(ppiData).groups.length,6);
