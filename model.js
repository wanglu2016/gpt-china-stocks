/* All company totals in RMB 100m. Each flow is scaled to today's share count.
   No price lookup, time series fitting or recommendation is performed here. */
'use strict';
const Finance=(()=>{
  const valid=Number.isFinite;
  function flows(p,final){
    let result=[];
    for(let t=1;t<=p.years;t++){
      const profit=p.base+(final-p.base)*t/p.years;
      const shareRatio=(1+p.dilution/100)**t;
      const cash=Math.max(0,profit)*p.payout/100*(1-p.tax/100)/shareRatio;
      const exit=t===p.years?Math.max(0,final)*p.pe/shareRatio:0;
      result.push({profit,cash,exit});
    }
    return result;
  }
  function discount(flows,r){
    return flows.reduce((pv,f,i)=>pv+(f.cash+f.exit)/(1+r)**(i+1),0);
  }
  const value=(p,final)=>discount(flows(p,final),p.target/100);
  function solve(p){
    if(value(p,0)>=p.cost) return null; // early dividends alone cover entry cost
    let lo=0, hi=p.cost*(1+p.target/100)**p.years*(1+p.dilution/100)**p.years/p.pe;
    for(let i=0;i<70;i++){
      let mid=(lo+hi)/2;
      if(value(p,mid)<p.cost) lo=mid; else hi=mid;
    }
    return (lo+hi)/2;
  }
  function irr(p,final){
    const f=flows(p,final);
    if(!f.some(d=>d.cash+d.exit>0))return -100;
    let lo=-1,hi=1;
    while(discount(f,hi)>p.cost)hi*=2;
    for(let i=0;i<88;i++){
      const r=(lo+hi)/2;
      if(discount(f,r)>p.cost)lo=r;else hi=r;
    }
    return (lo+hi)*50;
  }
  const median=arr=>{
    const a=arr.filter(valid).sort((a,b)=>a-b);
    return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null;
  };
  // Solve for the terminal multiple, not earnings. All money is per original stake.
  // The zero lower bound means dividends by themselves already meet the target.
  function hurdle(p,final){
    if(!(final>0)||!valid(final)||!(p.cost>0))return null;
    const q={...p,pe:0};
    const dividends=value(q,final);
    const sale=Math.max(0,p.cost-dividends)*(1+p.target/100)**p.years;
    const multiple=sale*(1+p.dilution/100)**p.years/final;
    return {dividends,sale,multiple,coverage:100*dividends/p.cost};
  }
  function typical(series){
    const sample=series.slice(-5).map(x=>x?.rate).filter(valid);
    const center=sample.length>=3?median(sample):null;
    const use=valid(center)&&center>=0&&center<=100;
    return {sample,center,use,rate:use?Math.round(center*100)/100:0};
  }
  return {flows,value,solve,irr,median,hurdle,typical};
})();
if(typeof module!=='undefined')module.exports=Finance;
