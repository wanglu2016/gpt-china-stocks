
'use strict';
// A row is attached to the fiscal year. Never infer zero distributions from missing observations.
function attachHistory(c,record={}){
  const lookup=new Map((record.rows||[]).map(([year,profit,cash,rate,pe,dps,eps,rev,ocf])=>[year,{year,profit,cash,rate,pe,dps,eps,rev,ocf}]));
  c.quote=record.quote;
  if(c.quote&&!c.hk&&!c.a){
    [c.a,c.shares]=c.quote;
    c.cap=rnd(c.a*c.shares,4);
  }
  c.periodic=record.partial;
  c.hkOnly=c.id.length===5;
  if(c.hkOnly&&!c.r&&lookup.size){
    c.end=Math.max(...lookup.keys());
    const n=c.end-Math.min(...lookup.keys())+1;
    for(const [field,src] of [['ni','profit'],['rev','rev'],['cash','ocf']]){
      c[field]=Array.from({length:n},(_,i)=>lookup.get(c.end-n+1+i)?.[src]??null);
    }
  }
  if(!c.hkOnly){
    c.ni=c.ni.map((v,i)=>lookup.get(c.end-c.ni.length+1+i)?.profit??v);
  }
  const first=Math.min(c.end-(c.ni.length||1)+1,...lookup.keys());
  const end=Math.max(c.end,...lookup.keys());
  c.history=Array.from({length:end-first+1},(_,i)=>lookup.get(first+i)||{year:first+i});
  c.typical=Finance.typical(c.history);
}
function payoutSummary(c){
  const t=c.typical;
  return t.use?`近五个财年中 ${t.sample.length} 年可比，中位数 ${fmt(t.rate,2)}%`:
    t.center>100?'中位数超过 100%，暂不外推':'近五个财年可比数据不足三年';
}
function payoutLabel(row){
  if(row.profit<=0&&finite(row.profit))return '不适用';
  return finite(row.rate)?fmt(row.rate,2)+'%':'—';
}
function payoutOptions(c){
  const last=c.history.at(-1);
  const opts=[[0,'不分红']];
  if(c.typical.use&&c.typical.rate>0)opts.unshift([c.typical.rate,'中位数']);
  if(finite(last.rate)&&last.rate>0&&last.rate<=100&&rnd(last.rate,2)!==c.typical.rate)opts.push([rnd(last.rate,2),last.year+' 年']);
  return `<div class="payInfo"><div class="rateChoices">${opts.map(([v,name])=>`<button data-rate="${v}">${name} ${fmt(v,v===0?0:2)}%</button>`).join('')}</div>
    <small>${payoutSummary(c)}。${c.typical.use?'可点选或拖动滑块，历史分红未必持续。':'默认不计未来分红，实际派息未知。'}</small>
    <button data-tab="payout">查历年分红与利润 ${icon('arrow')}</button></div>`;
}
function getPE(c,row){
  return market==='A'?row.pe:null;
}
function referenceSet(c){
  return c.history.slice(-10).map(row=>getPE(c,row)).filter(v=>v>0&&finite(v));
}
function peSource(c){
  return market==='A'?'A 股静态市盈率取次年 6 月末市值除以该年归母利润，只列正利润年份。':'港股估值单独计算，未用 A 股市盈率替代。';
}
function payoutSource(c){
  if(!c.hkOnly)return link('https://data.eastmoney.com/stockdata/'+c.id+'.html','东方财富 · 股利支付率')+'　'+link('https://data.eastmoney.com/yjfp/detail/'+c.id+'.html','分红方案');
  return link('https://emweb.securities.eastmoney.com/PC_HKF10/pages/home/index.html?code='+c.hk,'东方财富 · 港股 F10');
}
function settleInputs(){
  document.querySelectorAll('[data-rate]').forEach(el=>el.setAttribute('aria-pressed',String(+el.dataset.rate===params.payout)));
}
function viewModel(){
  if(active==='check')overview();else calculator();
}
function redraw(){
  if(active==='check')compare();else update();
}


function interim(c){
  if(!c.periodic)return '';
  const [profit,cash,ex]=c.periodic;
  return `<div class="interim"><b>2026 中期</b>　归母利润 ${fmt(profit,2)} 亿，已派 ${fmt(cash,2)} 亿，${profit>0?'占上半年利润的 <b>'+fmt(100*cash/profit,2)+'%</b>':'上半年亏损，不计算比例'}。<small>${ex} 除息，单列，不并入全年中位数。</small></div>`;
}
function payouts(c,short=false){
  const rows=c.history.slice(short?-5:0).reverse();
  const hk=c.hkOnly;
  const per=hk?'每股收益':'归母利润',div=hk?'每股现金':'现金分红';
  const showPE=!short&&market==='A';
  return `<div class="row payTitle"><h2>${short?'近五年分红':'历年分红'}${hk?' · 每股估算':''}</h2>${short?'<button data-tab="payout">全部年份 '+icon('arrow')+'</button>':'<button data-tab="check">回到门槛 '+icon('arrow')+'</button>'}</div>
    <small>${hk?'按人民币元折算，每股现金 ÷ 基本每股收益':'人民币亿元，实际现金分红 ÷ 当年归母利润'}</small>
    ${!short?payoutChange(c)+interim(c):''}
    <div class="scroll"><table class="payTable years"><thead><tr><th>财年</th><th>分红比例</th><th>${per}</th><th>${div}</th>${showPE?'<th>次年 6 月估值</th>':''}</tr></thead>
    <tbody>${rows.map(x=>`<tr><th>${x.year}</th><td class="percent ${x.rate>100?'red':''}">${payoutLabel(x)}</td><td>${hk?fmt(x.eps,3):fmt(x.profit,2)}</td><td>${hk?fmt(x.dps,4):fmt(x.cash,2)}</td>${showPE?`<td>${x.pe>0?fmt(x.pe,2)+' 倍':'—'}</td>`:''}</tr>`).join('')}</tbody></table></div>
    ${short?interim(c):''}
    <p class="payNote">${payoutSummary(c)}。亏损或利润为零时不算比例，“—”表示数据缺失。${hk?'现金包括可识别的特别现金股息，不含实物分派。':''}</p>`;
}
function payoutView(){
  const c=current;
  const sample=c.history.slice(-5);
  const all=sample.length===5&&!c.hkOnly&&sample.every(x=>finite(x.cash)&&finite(x.profit));
  const profit=all&&sample.reduce((v,x)=>v+x.profit,0);
  const paid=all&&sample.reduce((v,x)=>v+x.cash,0);
  $('#section').innerHTML=`<section class="card payoutFull">${payouts(c)}
    ${profit>0?`<div class="explain">这五年合计赚了 <b>${fmt(profit,2)} 亿</b>，派了 <b>${fmt(paid,2)} 亿</b>。把五年当成一笔生意，累计分红占利润 <b>${fmt(paid/profit*100,2)}%</b>。利润较多的年份在累计比例里权重更高。</div>`:''}
    <div class="prose"><h3>读这张表时要注意什么？</h3>
    <p>${c.hkOnly?'按东方财富港股 F10 的所属财年，加总已除息的每股现金方案（含特别现金股息，可选以股代息按现金额计），除以当年基本每股收益。按报告期末附近的汇率折算为人民币，币种、拆股、回购及加权股数会让结果偏离公司公告的总额比例。未取得完整年度方案时留空。':'按东方财富 F10 的实施口径，年中和年末按所属财年合计，次年发放的末期股息归回原财年。A、H 两地持有人对应同一家公司的总分红。这里不计股份回购，分红比例也不等于用股价作分母的股息率。中期仅展示可单独核实的派息，缺少该行不代表没有分红。'}</p>
    <p>分红超过利润的年份照实保留，可能动用了以前的积累。试算只在最近五个财年有至少三个可比值且中位数不超过 100% 时使用中位数，其他情况先按不分红。${market==='A'?peSource(c):''}${c.id==='09988'?'阿里巴巴为 3 月财年。':''}${c.id==='00016'?'新鸿基地产为 6 月财年。':''}</p>
    <div class="refs">${payoutSource(c)} ${filing(c)} ${c.id==='600585'?link('https://static.cninfo.com.cn/finalpage/2026-03-25/1225028857.PDF','2025 中期金额及末期预案')+' '+link('https://static.cninfo.com.cn/finalpage/2026-06-26/1225388338.PDF','2025 末期实施')+' '+link('https://static.cninfo.com.cn/finalpage/2026-09-23/1225577206.PDF','2026 中期实施'):''}</div>
    <div class="bottom"><button data-tab="past">看历年财报</button><button class="primary" data-tab="check">回到回报门槛</button></div></div></section>`;
}
function overview(){calculator(true)}
function compare(){
  const c=current,p=getP(),out=$('#result'),recent=$('#recent'),sim=$('#sim');
  settleInputs();
  document.querySelectorAll('[data-start]').forEach(el=>el.classList.toggle('sel',params.base===(el.dataset.start==='last'?c.ni.at(-1):c.trailing)));
  if(!recent.children.length)recent.innerHTML=payouts(c,true);
  if(!p){
    out.innerHTML='<h2>补齐买入条件后查看回报门槛</h2><p>请检查买入价格、总股本和起始利润等输入。缺失的利润没有按零计算。</p>';
    sim.innerHTML='';return;
  }
  const price=shareGuess()?'卖价':'卖出市值';
  const showPrice=val=>fmt(val/p.factor,shareGuess()?2:1);
  const series=referenceSet(c),mid=median(series);
  const cases=[['近四季',c.trailing],[c.end+' 年',c.ni.at(-1)],['五年中位',estimate('mid')],['历年最高',estimate('peak')]];
  const list=cases.filter(([,x],i)=>x>0&&cases.findIndex(([,v])=>v===x)===i);
  if(p.future>0&&!list.some(([,x])=>p.future===x))list.push(['自填',p.future]);
  const ask=Finance.hurdle(p,p.future);
  const basis=finite(c.trailing)&&p.base===c.trailing?'近四季':p.base===c.ni.at(-1)?c.end+' 财年':'自填';
  const peRange=series.length>=3?`近十个财年有 ${series.length} 个可比值，市盈率从 <b>${fmt(Math.min(...series),1)}</b> 到 <b>${fmt(Math.max(...series),1)}</b> 倍，中位数 <b>${fmt(mid,1)} 倍</b>。`:'';
  let readout='';
  if(ask){
    const none=Finance.hurdle({...p,payout:0},p.future);
    const count=series.filter(x=>x>=ask.multiple).length;
    let note='';
    if(ask.multiple===0)note='按这组假设，单靠分红就达到了目标，需特别核对派息能力。';
    else if(series.length>=3){
      const x=solve({...p,pe:mid});
      note=`${peRange}其中 <b>${count} 次</b>达到所需倍数。${x==null?'':`如果仅按中位数卖出，末年需赚 <b>${fmt(x)} 亿元</b>。`}`;
    }else if(p.base>0){
      const baseMultiple=p.cost/p.base;
      note=`按起始利润计算，买入时为 <b>${fmt(baseMultiple,1)} 倍</b>。若卖出时倍数不变，这种盈利情景的年化回报为 <b>${signed(irr({...p,pe:baseMultiple},p.future))}</b>。`;
    }
    readout=`<div class="readout"><div class="keyLine"><span>第 ${p.years} 年赚 ${fmt(p.future)} 亿元时</span><span>目标年化 ${p.target}%</span></div>
    <div class="answer"><b>${fmt(ask.multiple,1)} <em>倍</em></b><span>所需卖出市盈率<br>对应${price} ${showPrice(ask.sale)} ${unit()}</span></div>
    ${note?`<p>${note}</p>`:''}
    <small>${p.payout>0?`若不分红，门槛为 ${fmt(none.multiple,1)} 倍。`:'本情景暂不计分红。'}分红折现后可覆盖买入成本的 ${fmt(ask.coverage)}%。</small></div>`;
  }
  out.innerHTML=`<div class="row"><h2>卖到多少倍，才能达到目标？</h2><button class="subtle" data-act="help">怎么算 ${icon('info')}</button></div>
    <p class="asklead">${(shareGuess()?(market==='A'?p.a===c.a:p.h===c.h):p.cap===c.cap)?htmlDate(c)+' 快照 · ':''}按 ${showPrice(p.cost)} ${unit()}买入，持有 ${p.years} 年，目标年化 ${p.target}%。点选历史利润作为末年情景。</p>
    ${list.length?`<div class="scenarioRows"><div class="srow head"><span>利润情景</span><span>末年赚 / 亿</span><span>${price} / ${unit()}</span><span>需多少倍</span></div>
    ${list.map(([name,x])=>{
      const result=Finance.hurdle(p,x);
      return `<button class="srow" data-pick="${x}" aria-pressed="${p.future===x}"><span>${name}</span><span>${fmt(x,x<10?2:1)}</span><span>${showPrice(result.sale)}</span><strong>${fmt(result.multiple,1)} 倍</strong></button>`;
    }).join('')}</div>`:''}
    ${readout||'<div class="explain">末年仍亏损时，市盈率法不适用。若要研究扭亏，请选取上方正利润情景，或自填扭亏后的利润。</div>'}
    <small class="note">${series.length>=3?peSource(c)+'历史次数不代表未来概率。':market==='H'?'暂无同口径的港股历史估值序列。':'历史正利润估值点不足三个。'} 从${basis}利润 ${fmt(p.base,2)} 亿元直线过渡，正利润的 ${p.payout}% 用于分红。${p.base===c.trailing&&bridges[c.id]?.warning?bridges[c.id].warning:''}${p.base<=0?'起点亏损，扭亏前不计分红。':''}</small>`;
  if(!sim.querySelector('[data-k=future]')){
    sim.innerHTML=`<div class="card custom"><div class="row"><h3>换成自己的盈利判断</h3>${input('future','末年利润','亿元',.00001,1e8)}</div>
      <div id="pairCompare"></div><p>${c.point||brief(c)}</p>
      <div class="bottom"><button data-tab="evidence">${c.r?'查经营证据':'核对经营数据'}</button><button data-tab="calc">自己设定卖出倍数 ${icon('arrow')}</button></div></div>`;
  }
  const other=market==='A'?'H':'A';
  const otherCost=(market==='A'?p.h*p.fx:p.a)*p.shares;
  $('#pairCompare').innerHTML=c.id.length===6&&c.hk&&ask&&otherCost>0?`<div class="pair"><b>${other} 股对照</b>　同样的盈利和分红，${other} 股需要 ${fmt(Finance.hurdle({...p,cost:otherCost},p.future).multiple,1)} 倍。<button data-market="${other}">切换 ${other} 股 →</button><small>两边股息均扣减 ${p.tax}%，每港元折 ${p.fx} 元人民币，汇率固定。</small></div>`:'';
}


function payoutChange(c){
  const rows=c.history.slice(-5);
  const a=rows[0],b=rows.at(-1);
  const cash=c.hkOnly?'dps':'cash';
  if(rows.length<5||!finite(a.rate)||!finite(b.rate)||!finite(a[cash])||!finite(b[cash]))return '';
  const income=c.hkOnly?'eps':'profit';
  const unit=c.hkOnly?' 元':' 亿',places=c.hkOnly?3:2;
  const rose=b.rate>a.rate,down=b[cash]<a[cash];
  const trends=rose&&down?'分红比例上升，派的钱却少了':b.rate<a.rate&&b[cash]>a[cash]?'分红比例下降，派的钱却多了':'分红比例和派现金额怎样变化？';
  const n=(v,d=places)=>fmt(v,d)+unit;
  return `<div class="changes"><h3>${trends}</h3><p>${a.year} 至 ${b.year} 财年，分红比例从 <b>${fmt(a.rate,2)}%</b> 变为 <b>${fmt(b.rate,2)}%</b>。</p>
  <div>${[[income,c.hkOnly?'每股收益':'归母利润'],[cash,c.hkOnly?'每股现金':'派现总额']].map(([k,title])=>`<section><small>${title}</small><span>${n(a[k])} → ${n(b[k])}</span><strong>${a[k]>0?signed((b[k]/a[k]-1)*100):'起点为零'}</strong></section>`).join('')}</div></div>`;
}

