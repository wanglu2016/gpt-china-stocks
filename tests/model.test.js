'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { inflateSync } = require('node:zlib');
const vm = require('node:vm');
const { flows, value, solve, irr, median } = require('../model.js');
const p = {cost:1000, base:100, dilution:0, tax:0, years:5, target:10, payout:0, pe:10};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7*Math.max(1,Math.abs(b)),a+' vs '+b);
test('无分红的闭式解、持平利润和利润中位数',()=>{
  near(solve(p),100*1.1**5); near(irr(p,100),0);
  near(median([null,0,-1,3,9]),1.5);
});
test('股息扣减、股本增发与末年卖出',()=>{
  const a={...p,years:1,payout:50,tax:20,dilution:10};
  near(value(a,100),1040/1.1/1.1); near(solve(a),1000*1.1*1.1/10.4);
  near(irr({...p,payout:100},100),10);
  assert(solve({...p,payout:35})<solve(p));
  assert(solve({...p,dilution:5})>solve(p));
});
test('亏损时不发股息，分红已覆盖成本时不输出正利润门槛',()=>{
  const f=flows({...p,base:-100,payout:50},50);
  near(f[0].cash,0); near(f[3].cash,10);near(f[4].cash,25);
  assert.equal(solve({...p,base:5000,payout:100}),null);
  near(irr({...p,base:-100},0),-100);
});
test('用不同年数、利润、稀释和回报率检验正反两算',()=>{
  for(const years of [1,3,5,10])for(const dilution of [-15,0,30])for(const base of [-10,0,125])
    for(const payout of [0,30,100])for(const target of [0,10,30]){
      const a={...p,years,dilution,base,payout,target,tax:20};
      const x=solve(a);
      if(x==null)assert(value(a,0)>=a.cost);
      else {near(value(a,x),a.cost);near(irr(a,x),target)}
    }
});
test('目录唯一性、两地报价、专题原文与利润区间',()=>{
  const context={window:{}};
  const source=['snapshot','research'].map(f=>readFileSync(__dirname+'/../data/'+f+'.js','utf8')).join('\n');
  vm.runInNewContext(source+';Object.assign(window,{focus,reports,urls,bridges})',context);
  const {SNAPSHOT, focus,reports,urls,bridges}=context.window;
  const pack=JSON.parse(inflateSync(Buffer.from(SNAPSHOT,'base64')));
  const all=new Map(pack.rows.map(c=>[c[0],c]));
  assert.equal(all.size,5264);assert.equal(pack.rows.length,all.size);
  const hk=pack.rows.filter(c=>c[6]);
  assert.equal(hk.length,257);assert.equal(new Set(hk.map(c=>c[6])).size,257);
  assert.equal(hk.filter(c=>c[0].length===6).length,211);
  assert(hk.every(c=>c[7]>0&&c[8]>0&&(c[0].length===5||c[5]>0)));
  assert.equal(focus.length,13);assert.equal(Object.keys(bridges).length,11);
  for(const id of focus){
    const row=all.get(id),r=reports[id];
    assert(row&&r.checks.length===2&&r.sources.length>0&&row[8]>0);
    assert.ok((r.ni||row[10]).length>=5);
    assert(r.sources.every(([,k])=>urls[k].startsWith('https://')));
  }
  for(const row of all.values()){
    assert(row[2] in pack.sectors);
    assert(row[4]>0||row[7]*row[8]>0);
    assert.equal(row[9].length,row[10].length);
  }
  const a={...p,pe:12,payout:40,base:45.512,cost:17.85*52.77060044};
  near(Number(solve(a).toFixed(1)),109.8);
  assert(solve({...a,cost:17.02*pack.fx*52.77060044})<solve(a));
});
