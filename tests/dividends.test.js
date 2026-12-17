'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inflateSync}=require('node:zlib');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const {issuer,securities,scenario}=require('../dividend-model');
const data={window:{}};
for(const f of ['snapshot','benchmarks','research'])vm.runInNewContext(readFileSync('data/'+f+'.js','utf8'),data);
const reports=vm.runInNewContext('reports',data);
const unpack=s=>JSON.parse(inflateSync(Buffer.from(s,'base64')));
const p=unpack(data.window.SNAPSHOT),b=unpack(data.window.BENCHMARKS);
const rows=p.rows.flatMap(r=>securities(issuer(r,b[r[0]],reports[r[0]]),p.fx));
const find=code=>rows.find(r=>r.code===code);
test('分开两地报价，使用同一派现，港元转人民币',()=>{
  assert.equal(rows.length,5475);
  assert.equal(new Set(rows.map(r=>r.code)).size,5475);
  assert.equal(rows.filter(r=>r.market==='H').length,211);
  const a=find('600585'),h=find('00914');
  assert.equal(a.c,h.c);
  assert.equal(a.c.minimum.year,2024);
  assert.equal(a.c.cuts,3);
  assert.equal(a.c.last.perShare,44.84159/reports['600585'].shares);
  assert.equal(a.yieldNow,a.c.last.perShare/17.85*100);
  assert.equal(h.yieldNow,a.c.last.perShare/(17.02*p.fx)*100);
  assert.equal(h.gap,h.yieldNow-a.yieldNow);
  assert.equal(find('00700').c.last.perShare,4.787066);
  assert.equal(find('09988').c.end,2026);
  for(const r of rows){
    assert.ok(r.low===null || r.low<=r.yieldNow);
    if(r.c.complete<5)assert.equal(r.low,null);
    if(r.c.last.income<=0)assert.equal(r.c.last.rate,null);
  }
});
test('缺记录、零分红、亏损、逆向变化和超额派现',()=>{
  const raw=['123456','样本','other','',null,1,null,null,1];
  const record={rows:[[2021,2,1,50],[2022,2,0,0],[2024,10,3,30],[2025,4,2,50]]};
  assert.equal(issuer(raw,record).floor,null);
  record.rows.push([2023,-1,1,null]);
  const c=issuer(raw,record);
  assert.equal(c.floor,0);
  assert.ok(c.divergence);
  assert.equal(c.cuts,2);
  assert.equal(c.payout,7/17*100);
  assert.ok(issuer(raw,{rows:[[2025,-1,1,null]]}).high);
});
test('减派和股息扣减依次计算，零股息和未录入分开',()=>{
  const r=scenario(1,10,1,50,20,10000);
  assert.equal(r.amount,400);
  assert.equal(scenario(0,10,1,0,0,10000).amount,0);
  for(const n of [null,undefined,NaN])assert.equal(scenario(n,10,1,0,0,10000),null);
  assert.equal(scenario(1,0,1,0,0,10000),null);
});
