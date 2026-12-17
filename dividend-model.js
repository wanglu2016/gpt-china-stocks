'use strict';
const Dividends = (() => {
  const ok = Number.isFinite;
  const ratio = (n,d) => ok(n) && d>0 ? n/d*100 : null;

  // Keep issuer amounts independent from security prices, including A/H pairs.
  function issuer(raw,record={},report={}) {
    const [id,name,ind,py,,a,hk,h,s] = raw;
    const single = id.length===5;
    const shares = report.shares || s || record.quote?.[1];
    const history = new Map((record.rows||[]).map(([year,profit,cash,rate,,dps,eps])=>{
      const amount = single ? dps : cash;
      const income = single ? eps : profit;
      return [year,{year,amount,income,rate:income>0 && ok(amount)?rate:null,
        perShare:single?amount:ok(amount)&&shares>0?amount/shares:null}];
    }));
    const end = Math.max(2025,...history.keys());
    const first = Math.min(end-4,...history.keys());
    const years = Array.from({length:end-first+1},(_,i)=>history.get(first+i)||{year:first+i});
    const five = years.slice(-5), last=five.at(-1), prev=five.at(-2);
    const full = five.every(r=>ok(r.amount));
    const paid = five.filter(r=>r.amount>0).length;
    const complete = five.filter(r=>ok(r.amount)).length;
    const cuts = full?five.filter((r,i)=>i && r.amount<five[i-1].amount).length:null;
    const high = last.amount>0 && (last.income<=0 || last.rate>100) && ok(last.income);
    const divergence = ok(last.amount)&&last.amount<prev.amount&&ok(prev.rate)&&last.rate>prev.rate;
    const floor = full && five.every(r=>ok(r.perShare)) ? Math.min(...five.map(r=>r.perShare)) : null;
    const minimum = full ? five.reduce((min,r)=>r.amount<min.amount?r:min) : null;
    const payout = full && five.every(r=>ok(r.income)) ?
      ratio(five.reduce((v,r)=>v+r.amount,0),five.reduce((v,r)=>v+r.income,0)):null;
    return {id,name,ind,py:report.py||py,a:a||record.quote?.[0],hk,h,shares,single,
      years,five,end,last,prev,paid,complete,cuts,high,divergence,floor,minimum,payout,partial:record.partial};
  }
  function securities(c,fx) {
    const pair=!c.single&&!!c.hk;
    const rows=[];
    if(!c.single) rows.push(['A',c.id,c.a,1]);
    if(c.hk) rows.push([pair?'H':'港',c.hk,c.h,fx]);
    return rows.map(([market,code,price,exchange])=>{
      const cost=price*exchange;
      const yieldNow=ratio(c.last.perShare,cost);
      const low=ratio(c.floor,cost);
      const gap=pair&&c.a>0&&c.h>0&&c.last.perShare>0?
        ratio(c.last.perShare,c.h*fx)-ratio(c.last.perShare,c.a):null;
      return {c,market,code,price,exchange,pair,yieldNow,low,gap};
    });
  }
  function scenario(dps,price,exchange,cut,deduct,capital) {
    if(![dps,price,exchange,cut,deduct,capital].every(ok)||price<=0||exchange<=0||capital<0||
      cut<0||cut>100||deduct<0||deduct>100)return null;
    const net=dps*(1-cut/100)*(1-deduct/100);
    const rate=ratio(net,price*exchange);
    return {rate,amount:capital*rate/100};
  }
  return {issuer,securities,scenario,ratio};
})();
if(typeof module!=='undefined')module.exports=Dividends;
