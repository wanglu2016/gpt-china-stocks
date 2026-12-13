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

test('反推所需卖价和市盈率，无需选卖出倍数，并验证分红、股本变动与股息扣减',()=>{
  const {hurdle}=require('../model.js');
  for(const years of [1,5,10])for(const dilution of [-10,0,25])for(const base of [-150,0,120])
    for(const payout of [0,45,100])for(const target of [0,10,23]){
      const a={...p,years,dilution,base,payout,target,tax:20};
      const {multiple,sale,dividends}=hurdle(a,130);
      if(multiple>0) near(irr({...a,pe:multiple},130),target);
      else assert(dividends>=p.cost);
      near(sale,130*multiple/(1+dilution/100)**years);
      near(multiple,hurdle({...a,pe:999},130).multiple);
    }
  near(hurdle(p,100).multiple,10*1.1**5);
  assert.equal(hurdle(p,-5),null);
  near(hurdle({...p,base:5000,payout:100},100).multiple,0);
});
test('分红以最近五个财年为窗口，明确为零可用，缺口、亏损和超过百分之百的中位数不盲目外推',()=>{
  const {typical}=require('../model.js');
  const trial=arr=>typical(arr.map(rate=>({rate})));
  assert.equal(trial([99,0,25.62,0,null,45]).rate,12.81);
  assert.equal(trial([10,20,null]).use,false);
  assert.equal(trial([0,0,0]).use,true);
  assert.equal(trial([20,120,150]).use,false);
});

test('全目录年度记录与报价，A/H 共用分红，亏损、缺项与零分红分开',()=>{
  const context={window:{},Finance:require('../model.js'),finite:Number.isFinite,rnd:(x,n)=>+x.toFixed(n)};
  for(const f of ['data/snapshot','data/benchmarks','data/research','reference'])vm.runInNewContext(readFileSync(__dirname+'/../'+f+'.js','utf8'),context);
  const read=key=>JSON.parse(inflateSync(Buffer.from(context.window[key],'base64')));
  const b=read('BENCHMARKS'),s=read('SNAPSHOT');
  let rates=0,hasRate=0,quotes=0,interim=0;
  for(const [id,name,ind,py,cap,a,hk,h,shares,rev,ni,cash,equity] of s.rows){
    const c={id,name,ind,py,cap,a,hk,h,shares,rev,ni,cash,equity,end:s.end};
    context.attachHistory(c,b[id]);
    if(c.shares&&(c.a||c.h))quotes++;
    if(c.periodic)interim++;
    if(c.history.some(x=>x.rate!=null))hasRate++;
    if(id==='600585'){
      near(c.typical.rate,48.68);near(c.history.at(-1).rate,55.2708);
      near(c.periodic[1],6.7958998);assert.equal(hk,'00914');
      near(median(c.history.slice(-10).map(x=>x.pe)),9.7085);
    }
    if(id==='01810')near(c.history.at(-1).rate,0);
    if(id==='03690')assert.equal(c.history.at(-1).rate,null);
    if(id==='00700')near(c.history.at(-1).rate,19.3425);
    if(id==='09888')assert.equal(c.history.at(-1).rate,null);
    for(const row of c.history){
      if(row.rate==null)continue;
      rates++;assert(row.profit>0&&row.rate>=0);
      const check=c.hkOnly?row.dps/row.eps:row.cash/row.profit;
      assert(Math.abs(row.rate-check*100)<Math.max(.01,row.rate*.0001),id+' '+row.year);
    }
  }
  assert.equal(quotes,5263);assert.equal(hasRate,5162);assert.equal(rates,47102);
  assert.equal(interim,802);
});
