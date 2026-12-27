const assert=require('node:assert/strict');
const g=require('../assets/growth.js');
const data=require('../data/growth-latest.json');
const now=Date.parse('2026-12-27T12:00:00+03:00');
assert.equal(data.catalog.length,26);
const sample={catalog:[{id:'realgdp',frequency:'quarterly',role:'growth'}],series:{realgdp:{status:'connected',history:[['2026-Q1',100],['2026-Q2',101],['2026-Q3',103]]}}};
assert.ok(Math.abs(g.stats(sample,'realgdp',now).short-((103/101)**4-1)*100)<1e-9);
assert.equal(g.diagnosis(sample,now).title,'Real growth accelerating');
assert.equal(g.stats(sample,'realgdp',Date.parse('2027-06-01')).fresh,false);
const broken=structuredClone(sample);broken.series.realgdp.history=[['2026-Q1',100],['2026-Q3',103]];
assert.equal(g.stats(broken,'realgdp',now).short,null);
assert.equal(g.diagnosis(broken,now).title,'Insufficient data');
global.localStorage={getItem:()=> 'ar'};
assert.equal(g.diagnosis(sample,now).title,'النمو الحقيقي يتسارع');
console.log('Growth calculation, language and freshness tests passed');

const signed={catalog:[{id:'trade',frequency:'monthly',role:'signed'},{id:'inventorycontrib',frequency:'quarterly',role:'contribution'}],series:{trade:{status:'connected',history:[['2026-09',-100],['2026-10',-120]]},inventorycontrib:{status:'connected',history:[['2026-Q2',-1],['2026-Q3',1.82]]}}};
assert.equal(g.stats(signed,'trade',now).short,-20);assert.equal(g.stats(signed,'inventorycontrib',now).short,1.82);assert.equal(g.narrative(data,now).length,6);assert.equal(g.surveyStats({surveys:[{id:'ism',period:'2026-11',status:'stale',value:55,previous:54}]},'ism',now).fresh,false);
