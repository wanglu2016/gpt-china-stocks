'use strict';
const $=s=>document.querySelector(s);
const {solve,value,flows,irr,median}=Finance;
const finite=Number.isFinite;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=n=>`<svg class="ic" aria-hidden="true"><use href="#${n}"/></svg>`;
const fmt=(n,d=1)=>finite(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const signed=(n,d=1)=>finite(n)?(n>0?'+':'')+fmt(n,d)+'%':'—';
const amount=n=>!finite(n)?'—':Math.abs(n)<.1&&n!==0?fmt(n*10000,1)+' 万':fmt(n,Math.abs(n)<10?2:1)+' 亿';
const rnd=(v,d=4)=>Number(v.toFixed(d));
const tag=(key,text)=>`<button data-act="${key}">${text}</button>`;
const link=(url,txt)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(txt)} ↗</a>`;
const key='cn.equity.notebook.v1',modal=$('#modal'),work=$('#work');
const defaults={years:5,target:10,dilution:0,tax:0};
const byID=new Map(), byHK=new Map(), drafts=new Map();
let restoreTab=null;
let stocks, sectors, fx, current, side='focus',active='check',market='A',params,book=[],hits=[],pointer=-1,timer,displayed=50,filter='';
const choices=['回报门槛','历年分红','经营证据','历年财报','详细试算'];
const paths=['check','payout','evidence','past','calc'];
const shareGuess=()=>params.units==='share';
const unit=()=>shareGuess()?market==='A'?'元':'港元':'亿元';
const stockcode=c=>[c.id.length===6?c.id:null,c.hk].filter(Boolean).join(' / ');
const isBank=c=>['bank','broker','insur'].includes(c.ind);
const date=c=>c.hk?'2026-11-13':'2026-10-30';
const htmlDate=c=>date(c).replaceAll('-','.');
function toast(str){clearTimeout(timer);$('#toast').textContent=str;$('#toast').classList.add('visible');timer=setTimeout(()=>$('#toast').classList.remove('visible'),2600)}
function writeBook(next){
  try{localStorage.setItem(key,JSON.stringify(next));book=next;$('#count').textContent=book.length||'';return true}
  catch{toast('浏览器拒绝本地存储，请允许存储或使用导出功能');return false}
}
async function init(){
  const source=Uint8Array.from(atob(window.BENCHMARKS),x=>x.charCodeAt(0));window.BENCHMARKS=null;
  const benchmarks=await new Response(new Blob([source]).stream().pipeThrough(new DecompressionStream('deflate'))).json();
  const bytes=Uint8Array.from(atob(window.SNAPSHOT),x=>x.charCodeAt(0));window.SNAPSHOT=null;
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const pack=await new Response(stream).json();sectors=pack.sectors;fx=pack.fx;
  stocks=pack.rows.map(([id,name,ind,py,cap,a,hk,h,shares,rev,ni,cash,equity])=>{
    const r=reports[id];
    const c={id,name,ind,py,cap,a,hk,h,shares,ni,rev,cash,equity,end:pack.end,r,...r};
    attachHistory(c,benchmarks[id]);
    const bridge=bridges[id];
    if(bridge)c.trailing=rnd((bridge.q4??(c.ni.at(-1)-bridge.prior))+bridge.now,3);
    c.search=[id,hk,name,c.py,sectors[ind],name.replace(/[-*].*$/,'')].join(' ').toLowerCase();
    byID.set(id,c);if(hk)byHK.set(hk,c);return c;
  });
  stocks.sort((a,b)=>(b.cap||b.h*b.shares*fx)-(a.cap||a.h*a.shares*fx));
  try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved)) book=saved.filter(e=>byID.has(e.id)&&e.params&&e.time)}catch{}
  $('#count').textContent=book.length||'';
  route();
  addEventListener('hashchange',route);
  const search=$('#query');
  search.addEventListener('input',suggest);
  search.addEventListener('focus',suggest);
  search.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();closeSearch();search.blur();return}
    if(!hits.length)return;
    if(e.key==='Enter'){e.preventDefault();choose(hits[Math.max(pointer,0)]);return}
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();pointer=(pointer+(e.key==='ArrowDown'?1:-1)+hits.length)%hits.length;
      $('#matches').querySelectorAll('button').forEach((el,i)=>el.classList.toggle('hover',i===pointer));
      $('#matches .hover')?.scrollIntoView({block:'nearest'});
    }
  });
  document.addEventListener('keydown',e=>{if(e.key==='/'&&!modal.open&&!e.target.closest('input,textarea,select')){e.preventDefault();search.focus()}});
  document.addEventListener('click',handle);
  document.addEventListener('input',edit);
  document.addEventListener('change',e=>{if(e.target.id==='filter'){filter=e.target.value;displayed=50;sidebar()}});
}
function closeSearch(){$('#matches').hidden=true;hits=[];pointer=-1}
function suggest(){
  const s=$('#query').value.trim().toLowerCase().replace(/^(sh|sz|hk)[. :]?(?=\d)|[.](sh|sz|hk)$/g,'');
  const exact=byID.get(s)||(s.length>=3?byHK.get(s.padStart(5,'0')):null);
  hits=s?[...new Set([exact,...stocks.filter(c=>c.search.includes(s))])].filter(Boolean).slice(0,12):focus.map(i=>byID.get(i));
  pointer=-1;
  $('#matches').innerHTML=`<small>${s?'匹配公司':'专题研究'} · 全库 ${fmt(stocks.length,0)} 家</small>`+hits.map(c=>`<button data-id="${c.id}" data-h="${s&&c.hk===s.padStart(5,'0')?'H':''}"><b>${esc(c.name)}</b><span>${stockcode(c)}</span><small>${c.r?'有专题':sectors[c.ind]}</small></button>`).join('')+
  (hits.length?'':'<p>没有找到该公司。试试完整代码或简称，港股仅覆盖部分公司。</p>');
  $('#matches').hidden=false;
}
function choose(c,force){
  const val=force?'':$('#query').value.trim().toLowerCase().replace(/^hk[. :]?|\.hk$/g,'');
  const useH=force==='H'||(val&&c.hk===val.padStart(5,'0'))||c.id.length===5;
  closeSearch();$('#query').value='';$('#query').blur();
  const hash='#'+(useH?c.hk:c.id);
  if(location.hash===hash)route();else location.hash=hash;
}
function route(){
  const [raw,tab]=location.hash.slice(1).split('/');
  current=byID.get(raw)||byHK.get(raw)||byID.get('600585');
  market=raw===current.hk||current.id.length===5?'H':'A';active=restoreTab||(paths.includes(tab)?tab:'check');restoreTab=null;
  params=drafts.get(current.id)||make(current);drafts.set(current.id,params);
  if(!current.r&&side==='focus'){side='all';filter='';displayed=50}
  if((side==='AH'&&(!current.hk||current.id.length===5))||(filter&&current.ind!==filter)){side='all';filter=''}
  render();window.scrollTo(0,0);
}
function make(c){
  const base=c.ni.at(-1)??null;
  return {...defaults,units:c.shares?'share':'total',a:c.a,h:c.h,cap:c.cap,shares:c.shares,fx,
    base:c.trailing??base,pe:c.pe||(isBank(c)?9:15),payout:c.typical.rate,
    future:base>0?base:c.trailing>0?c.trailing:null,revGrowth:0};
}
function sidebar(){
  const group=side==='focus'?focus.map(i=>byID.get(i)):side==='AH'?stocks.filter(c=>c.hk&&c.id.length===6):stocks;
  const options=Object.entries(sectors).map(([k,v])=>`<option value="${k}" ${filter===k?'selected':''}>${v}</option>`).join('');
  let list=side==='focus'?group:group.filter(c=>!filter||c.ind===filter);
  let slice=list.slice(0,displayed);
  if(!slice.includes(current)&&list.includes(current))slice.unshift(current);
  const rows=slice.map(c=>`<button class="stock ${current.id===c.id?'on':''}" data-id="${c.id}">
   <span><b>${esc(c.name)}</b><small>${stockcode(c)}</small></span>${c.r?'<i></i>':''}</button>`).join('');
  $('#side').innerHTML=`<div class="row"><strong>公司目录</strong><small>${fmt(list.length,0)} 家</small></div>
   <div class="segments">${[['focus','专题'],['AH','A+H'],['all','全部']].map(([k,v])=>`<button data-side="${k}" class="${k===side?'sel':''}">${v}</button>`).join('')}</div>
   ${side==='focus'?'':`<select id="filter" aria-label="行业"><option value="">全部行业</option>${options}</select>`}
   <div class="stocklist">${rows||'<p>这个行业暂无配对</p>'}${list.length>displayed?tag('more','再看 50 家 ↓'):''}</div>
   <div class="muted footnote"><i></i> 附公告解读与复查清单</div>`;
}
function render(){
  const code=market==='H'?current.hk:current.id;
  const dest='#'+code+(active!=='check'&&paths.includes(active)?'/'+active:'');
  if(location.hash!==dest&&(location.hash||active!=='check'))history.replaceState(null,'',dest);
  sidebar();const c=current;
  const toggle=c.id.length===6&&c.hk?`<div class="segments markets">${['A','H'].map(m=>`<button data-market="${m}" class="${m===market?'sel':''}">${m} 股 ${m==='A'?c.id:c.hk}</button>`).join('')}</div>`:`<span class="ticker">${market==='A'?'A 股':'港股'} · ${c.id}</span>`;
  work.innerHTML=`<div class="titleline"><div class="title"><h1>${esc(c.name)}</h1>${toggle}<span class="industry">${sectors[c.ind]}</span></div>
    <button class="primary" data-act="save">${icon('bookmark')}记下判断</button></div>
    <div class="topic">${c.topic||'对照历年分红，看这笔投资有多依赖最后卖出的价格。'}</div>
     ${active==='calc'||active==='check'?`<div class="steps" aria-label="快速操作"><button data-act="entry">改${shareGuess()?'买入价':'买入市值'}</button><button data-tab="payout">查历年分红</button><button data-tab="evidence">${c.r?'查经营证据':'看核对清单'}</button></div>`:''}
    <div class="tabs">${choices.map((v,i)=>`<button class="${active===paths[i]?'selected':''}" data-tab="${paths[i]}">${v}</button>`).join('')}</div><div id="section"></div>`;
  if(active==='check')overview();
  else if(active==='payout')payoutView();
  else if(active==='calc')calculator();
  else if(active==='evidence')evidence();
  else if(active==='past')historyView();
  else records();
}
function input(k,label,u,low=0,high=1e8,step='any'){
  return `<label class="field">${label}<span><input type="number" name="${k}" data-k="${k}" step="${step}" min="${low}" max="${high}" value="${params[k]??''}" required aria-label="${label}" inputmode="decimal"><em>${u}</em></span></label>`;
}
function slider(k,label,lo,hi,step,u){
  const width=100*(params[k]-lo)/(hi-lo);
  return `<label class="slide"><span>${label}<output id="out-${k}">${params[k]}${u}</output></span><input type="range" min="${lo}" max="${hi}" step="${step}" value="${params[k]}" data-k="${k}" data-suffix="${u}" aria-label="${label}" style="--progress:${width}%"></label>`;
}
function bridgeNote(c){
  const b=bridges[c.id];
  if(!b)return '';
  const time=b.through||'2026-09';
  const parts=b.q4?'上年第四季度 '+fmt(b.q4,2)+' ＋ 本年前三季度 '+fmt(b.now,2):'上个财年 '+fmt(c.ni.at(-1),2)+' ＋ 本财年前 '+(b.months||9)+' 个月 '+fmt(b.now,2)+' − 上年同期 '+fmt(b.prior,2);
  return `<div class="bridge"><b>截至 ${time} 的近四季利润约 ${amount(c.trailing)}元</b><p>${parts}，单位为亿元。算式展示值有取整。${b.warning||'年报可能经过取整或后续重述，请以正式披露为准。'}</p></div>`;
}
function calculator(simple=false){
  const c=current, s=shareGuess(), quoted=market==='A'?c.a:c.h;
  const entry=s?(market==='A'?'a':'h'):'cap',base=c.ni.at(-1);
  $('#section').innerHTML=`<div class="layout ${simple?'reviewGrid':''}">
    <div class="card visual" id="result"></div>
    <section class="card controls"><div class="row"><h3>${simple?'买入条件':'详细试算'}</h3>${tag('reset',icon('reset')+'重置')}</div>
      <div class="entry">${input(entry,s?'买入价':'买入总市值',unit(),.0001)}</div>
      <small class="snapshot">${s&&!quoted?'请填入股价和下方总股本':`${htmlDate(c)} 快照 · ${s?fmt(quoted,3).replace(/0$/,''):fmt(c.cap)} ${unit()}${s&&!c.hk?'（约）':''}`}${!c.hk?tag('switch',s?'按市值算':'按股价算'):''}</small>
      ${s&&!c.shares?input('shares','总股本','亿股',.0001):''}
      ${slider('years','持有年数',1,10,1,' 年')}${slider('target','目标年化回报',0,30,.5,'%')}${simple?'':slider('pe','假设卖出市盈率',1,60,.5,' 倍')+'<small>仅用于详细试算。回报门槛页无需设置此值。</small>'}
      ${slider('payout','利润分红比例',0,100,.01,'%')}${payoutOptions(c)}
      ${finite(c.trailing)?`<div class="basepick"><small>起始年利润 · 亿元</small><div class="segments"><button data-start="last">年报 ${fmt(c.ni.at(-1))}</button><button data-start="ttm">近四季 ${fmt(c.trailing)}</button></div></div>`:''}
      <details class="more"  ${!finite(base)?'open':''}><summary>${market==='H'?'汇率、股息扣减与股本':'起始利润、股本与股息扣减'}</summary>
      ${market==='H'?input('fx','每港元折合','元',.01,10):''}
      ${input('base','起始年利润','亿元',-1e7,1e7)}
      ${s&&c.shares?input('shares','总股本','亿股',.0001):''}
      ${input('dilution','年股本增减','%',-30,100)}${input('tax','股息扣减','%',0,100)}
      <small>起始利润可替换为你认可的正常年份水平。股本变化不含纯拆股，回购请填负数。扣减默认 0，费税请自行核实。</small></details>
    </section>
    <section id="recent" class="card quick"></section>
    </div><div id="sim"></div>`;
  if(simple)compare();else update();
}
function getP(){
  const s=shareGuess(),h=market==='H';
  const factor=s?params.shares*(h?params.fx:1):1;
  const cost=(s?(h?params.h:params.a):params.cap)*factor;
  if(!finite(cost)||cost<=0||!finite(params.base)||params.dilution===null||params.tax===null)return null;
  return {...params,cost,factor};
}
function edit(e){
  const n=e.target,k=n.dataset.k;if(!k)return;
  params[k]=n.validity.valid&&finite(n.valueAsNumber)?n.valueAsNumber:null;
  if(n.type==='range'){
    $('#out-'+k).textContent=params[k]+n.dataset.suffix;
    n.style.setProperty('--progress',100*(params[k]-Number(n.min))/(n.max-n.min)+'%');
  }
  if(active==='check')compare();else if(['future','revGrowth'].includes(k))simulate();else update();
}
function update(){
  settleInputs();
  const c=current,p=getP(),out=$('#result'),r=$('#recent'),sim=$('#sim');
  r.innerHTML=`<div class="row"><h3>${c.r?c.period+' · 经营线索':'年报核对'}</h3><button data-tab="evidence">${c.r?'看证据':'看清单'} ${icon('arrow')}</button></div><p>${c.point||brief(c)}</p>`;
  document.querySelectorAll('[data-start]').forEach(el=>el.classList.toggle('sel',params.base===(el.dataset.start==='last'?c.ni.at(-1):c.trailing)));
  if(!p){out.innerHTML='<h2>请检查输入条件</h2><p>补全标出的数字，价格、市值和股本都应大于零。</p>';sim.innerHTML='';return}
  const req=solve(p),baseline=c.ni.at(-1),n=c.ni.filter(finite),count=n.filter(v=>v>=req).length;
  const growth=req!==null&&p.base>0?((req/p.base)**(1/p.years)-1)*100:null;
  const per=shareGuess()?req/(p.shares*(1+p.dilution/100)**p.years):null;
  const yr=c.end;
  const label=finite(growth)?`利润年均${growth>=0?'增长':'下降'} <b>${fmt(Math.abs(growth))}%</b>`:'起始利润非正，不计算复合增速';
  out.innerHTML=req===null?`<h2>按此假设，前期分红已覆盖投入</h2><p>即使年利润逐步降到零，所设分红的折现值仍不低于成本。请核对起始利润、分红比例和股本，模型无法反推出唯一的正利润门槛。</p>`:
   `<div class="row"><h3>第 ${p.years} 年需要赚到</h3><button class="subtle" data-act="help">怎么算 ${icon('info')}</button></div>
   <div class="big">${fmt(req,req<10?2:1)} <span>亿元</span></div>
   <div class="subtitle">${label}${per!==null?`<span>相当于每股 <b>${fmt(per,per<1?3:2)}</b> 元人民币</span>`:''}</div>
   ${plot(c,req,p)}
   <div class="legend"><span><i class="history"></i>历史年利润</span><span><i class="needed"></i>第 ${p.years} 年门槛</span><small>单位 · 亿元</small></div>
   <div class="explain">${n.length?`${yr+1-c.ni.length}–${yr} 年有数据的 <b>${n.length}</b> 年里，<b>${count}</b> 年达到这一水平。${count===0&&Math.max(...n)>0?`门槛为历史最高值的 <b>${fmt(req/Math.max(...n),2)}</b> 倍。`:`历史最高为 <b>${amount(Math.max(...n))}</b>元。`}`:'没有可比的年度利润，起始值默认按零处理。请在测算条件中补充数据。'}</div>
   <small class="note">${finite(baseline)&&p.base===baseline?`以 ${yr} 财年利润 ${amount(p.base)}元为起点，未滚动到最新季度。`:`以${c.trailing===p.base?(bridges[c.id].through||"2026-09")+" 末近四季利润":"假设年利润"} ${amount(p.base)}元为起点。`}利润按直线过渡。${bridges[c.id]?.warning&&c.trailing===p.base?bridges[c.id].warning:''}${!n.length?'无年报时建议先把分红设为零。':''}</small>`;
  const pair=c.id.length===6&&c.hk;
  if(pair&&p.shares>0&&p.fx>0&&p.a>0&&p.h>0){
    const x=p.a*p.shares,y=p.h*p.fx*p.shares,other=market==='A'?'H':'A';
    const need=solve({...p,cost:market==='A'?y:x});
    r.insertAdjacentHTML('beforeend',`<div class="pair"><b>换成 ${other} 股</b> · ${other==='H'?fmt(p.h,3)+' 港元':fmt(p.a,2)+' 元'}，同条件下${need===null?'早期分红已覆盖成本':`第 ${p.years} 年需赚 <b>${amount(need)}元</b>`}。<button data-market="${other}">切换 ${other} 股 →</button><small>按 1 港元兑 ${p.fx} 元人民币，两边均扣减股息 ${p.tax}%，两地均按同一退出倍数独立测算，未模拟期末价差。</small></div>`);
  }
  if(!sim.querySelector('#simresult')){
    sim.innerHTML=`<section class="card scenario"><div class="row"><h2>换成你的盈利判断</h2><small>同一组分红与股本假设</small></div>
    <p class="guide">把末年利润改成你认可的数字，查看按此价格买入能得到的回报。这里的初始值仅供试算。</p>
    <div class="opinion">${input('future','最后一年能赚','亿元',.00001,1e8)}
    <div class="preset">${[['ttm','近四季'],['last','年报利润'],['mid','近五年中位数'],['peak','历史最高']].filter(([k])=>estimate(k)>0).map(([k,t])=>`<button data-preset="${k}">${t}</button>`).join('')}</div></div>
    <div id="simresult"></div></section>
    ${!isBank(c)&&c.rev.at(-1)>0?`<section class="card margin"><h2>经营上要做到什么程度？</h2>${slider('revGrowth','假设营收年增速',-15,40,1,'%')}<div id="margin"></div></section>`:''}
    <div class="bottom"><button data-tab="past">${icon('chart')}核对历年财报</button><button data-act="save">${icon('note')}记录这次判断</button></div>`;
  }
  simulate();
}
function estimate(key){
  const n=current.ni, recent=n.slice(-5);
  if(key==='ttm')return current.trailing;
  if(key==='last')return n.at(-1);
  if(key==='mid')return recent.filter(finite).length===5?median(recent):null;
  return Math.max(...n.filter(finite));
}
function simulate(){
  const p=getP(),s=$('#simresult'),c=current;if(!p||!s)return;
  const req=solve(p),rev=c.rev.at(-1);
  if($('#margin')){
    let right=rev*(1+p.revGrowth/100)**p.years;
    const past=c.ni.map((v,i)=>finite(v)&&c.rev[i]>0?v/c.rev[i]*100:null).filter(finite);
    $('#margin').innerHTML=finite(req)?`<p>以 ${c.end} 财年收入 ${amount(rev)}元为起点，${p.years} 年后收入约 ${amount(right)}元。要达到利润门槛，届时每 100 元收入中须有 <b>${fmt(req/right*100,2)} 元</b>归属股东。${past.length?`过去可比年度的中位数为 <b>${fmt(median(past),2)} 元</b>。`:''}</p><small>归母利润 ÷ 合并营收。若有重大投资收益、资产处置或少数股东损益，需拆分判断。</small>`:'请先核对起始利润及分红。';
  }
  if(!(p.future>0)){s.innerHTML='<p class="warn">请填入扭亏或恢复后你认为能实现的正利润。若期末仍亏损，市盈率法不适用。</p>';return}
  const ret=irr(p,p.future),v=value(p,p.future)/p.factor,format=z=>fmt(z,shareGuess()?2:1);
  const pe=[p.pe*.7,p.pe,p.pe*1.3];
  const sequence=flows(p,p.future);
  const exitPV=sequence.at(-1).exit/(1+p.target/100)**p.years;
  const totalPV=v*p.factor;
  const dPV=Math.max(0,totalPV-exitPV);
  const exitShare=exitPV/totalPV*100;
  const stressed=irr({...p,pe:p.pe*.7},p.future);
  const quote=val=>fmt(val/p.factor,shareGuess()?2:1)+' '+unit();
  s.innerHTML=`<div class="metrics"><div><small>按输入成本的年化回报</small><strong>${signed(ret)}</strong></div><div><small>满足 ${p.target}% 年化的${shareGuess()?'买入价':'买入市值'}</small><strong>${format(v)} <em>${unit()}</em></strong></div><div><small>相比输入成本</small><strong>${signed(100*(v*p.factor/p.cost-1))}</strong></div></div>
    <div class="composition"><div class="row"><span>分红现值 <b>${quote(dPV)}</b></span><span>卖出款现值 <b>${quote(exitPV)}</b></span></div>
      <div class="track"><div style="width:${100-exitShare}%"></div></div>
      <p>按目标回报折现，<b>${fmt(exitShare)}%</b> 的价值来自最后卖出的那一笔。假如利润完全兑现，届时市场只给 <b>${rnd(p.pe*.7,2)} 倍</b>市盈率，年化回报将变为 <b>${signed(stressed)}</b>。</p>
    </div>
    <details open class="matrix"><summary>如果利润和估值都看错了</summary>
    <p class="muted">行是第 ${p.years} 年利润，列是那时的市盈率。格内为年化回报，蓝色表示达到目标。</p>
    <table><thead><tr><th>利润 / 估值</th>${pe.map(e=>`<th>${+e.toFixed(2)} 倍</th>`).join('')}</tr></thead>
    <tbody>${[.7,1,1.3].map((k,i)=>`<tr><th>${amount(k*p.future)}</th>${pe.map((e,j)=>{const y=irr({...p,pe:e},p.future*k);return `<td class="${y>=p.target-1e-9?'good':'poor'} ${i===1&&j===1?'center':''}">${signed(y)}</td>`}).join('')}</tr>`).join('')}</tbody></table></details>
    <details class="matrix"><summary>逐年核算分红与卖出收入</summary><p class="muted">按起始总股本折算，单位为人民币亿元。利润为公司实际规模假设，分红和卖出款已考虑股本增减。</p>
    <div class="scroll"><table><thead><tr><th>年份</th><th>年利润</th><th>分红</th><th>卖出款</th><th>折现合计</th></tr></thead><tbody>${flows(p,p.future).map((f,i)=>`<tr><td>第 ${i+1} 年</td><td>${fmt(f.profit,2)}</td><td>${fmt(f.cash,2)}</td><td>${fmt(f.exit,2)}</td><td>${fmt((f.cash+f.exit)/(1+p.target/100)**(i+1),2)}</td></tr>`).join('')}</tbody></table></div></details>`;
}
function plot(c,req,p){
  let history=c.ni.slice(-9), start=c.end-history.length+1;
  if(!history.some(finite))return '<div class="nodata">暂无已核对的历史年报</div>';
  const mobile=innerWidth<660,w=mobile?344:550,h=mobile?185:210;
  if(mobile){history=history.slice(-6);start=c.end-history.length+1}
  const clean=history.filter(finite);
  const hi=Math.max(req,...clean),lo=Math.min(0,...clean),span=hi-lo||1;
  const top=28,bottom=h-32,x0=5,slot=(w-2*x0)/(history.length+1.55),bw=slot*.56;
  const Y=v=>top+(hi-v)*(bottom-top)/span;
  const zero=Y(0),z=Y(req);
  function bar(v,i,label,last){
    const x=x0+slot*(i+.5+(last?.5:0)),y=Y(v||0);
    const t=finite(v)?(Math.abs(v)>=10000?fmt(v/10000,1)+'万':fmt(v,Math.abs(v)<10?1:0)):'—';
    return `<g><title>${label} · ${finite(v)?amount(v)+'元':'未披露'}</title>
    ${finite(v)?`<rect x="${x-bw/2}" y="${Math.min(y,zero)}" width="${bw}" height="${Math.max(Math.abs(y-zero),.8)}" rx="3" fill="${last?'#2858dc':v<0?'#ca7961':'#a4c5d6'}"/>`:''}
    <text x="${x}" y="${y+(v<0?13:-7)}" fill="${last?'#244fca':'#3e586e'}" font-weight="${last?700:500}">${t}</text>
    <text x="${x}" y="${h-4}" fill="${last?'#2655d7':'#687b8f'}">${label}</text></g>`;
  }
  return `<svg role="img" aria-label="历年利润与测算门槛对照" class="plot" viewBox="0 0 ${w} ${h}" text-anchor="middle" font-size="${mobile?11:12}">
  <rect x="${w-1.22*slot}" width="${slot*1.18}" height="${h-19}" rx="7" fill="#eff4ff"/>
  ${[0,.33,.66,1].map(k=>`<path d="M0 ${top+(bottom-top)*k}H${w}" stroke="#e8eef4" stroke-dasharray="3 4"/>`).join('')}
  <path d="M0 ${zero}H${w}" stroke="#c7d5e0"/>
  ${history.map((v,i)=>bar(v,i,start+i,false)).join('')}
  <path d="M0 ${z}H${w-slot*.6}" stroke="#2858dc" stroke-dasharray="4 4" opacity=".7"/>
  ${bar(req,history.length,'第'+p.years+'年',true)}</svg>`;
}
function brief(c){
  const n=c.ni,prior=n.at(-2),end=n.at(-1),rev=c.rev.at(-1);
  if(!finite(end))return '没有核对到可直接使用的年利润。请先打开原始公告，查找归属于上市公司股东的净利润。';
  return `${c.end} 财年归母利润约 ${amount(end)}元，${prior>0?'同比变化 '+signed((end/prior-1)*100)+'。':'上年为 '+amount(prior)+'元。'}${rev>0?'同期营收约 '+amount(rev)+'元。':''}${!isBank(c)&&finite(c.cash.at(-1))?'经营现金净流入约 '+amount(c.cash.at(-1))+'元。':''}`;
}
function checklist(c){
  if(c.checks)return c.checks;
  const line=isBank(c)?'对照普通股每股净资产、资本充足程度与资产质量。检查盈利增长是否依赖提高杠杆。':
    ['metal','chem','coal','oil','steel','bmat'].includes(c.ind)?'分开销量、售价和单位成本。按周期中位价复算毛利，检查高利润是否只来自涨价。':
    ['trade','food','baijiu','light','appl'].includes(c.ind)?'拆分提价、销量和渠道库存，核对收入增长能否被销售回款支持。':
    ['util','transp','telecom'].includes(c.ind)?'把维持现有业务的投入和扩建支出分开，检查经营现金能否覆盖利息与分红。':
    '在年报主营业务分部中，找出贡献最多毛利的产品，对照销量、售价与单位成本。';
  const next=c.ni.at(-1)<=0?'把扭亏所需的主营毛利与期间费用列出来，排除靠一次性处置实现的盈利。':
    isBank(c)?'对照新发股份与每股利润，检查净利润增加后普通股股东分到多少。':
    '检查应收与存货是否比收入增长更快，核对经营现金流与归母利润的差额。';
  return [line,next];
}
function filing(c){
  return [c.id.length===6?link('https://www.cninfo.com.cn/new/fulltextSearch?keyWord='+c.id,'巨潮资讯 · '+c.id):'',c.hk?link('https://www1.hkexnews.hk/search/titlesearch.xhtml?lang=zh','披露易 · 搜 '+c.hk):''].join(' ');
}
function refs(c){
  return `<div class="refs">${(c.sources||[]).map(([title,k])=>link(urls[k],title)).join('')}${filing(c)}</div>`;
}
function evidence(){
  const c=current;
  $('#section').innerHTML=`<section class="card prose">
    <small>${c.r?'专题研究 · '+c.period:'基础数据 · 尚无逐份公告解读'}</small>
    <h2>${c.topic||'先核对盈利的来源'}</h2>
    <h3>${c.r?'公告披露':'年度摘要'}</h3><p>${c.point||brief(c)}</p>
    ${bridgeNote(c)}
    ${c.read?`<h3>我的判断</h3><p>${c.read}</p><h3>还可能怎样解释</h3><p>${c.against}</p>`:''}
    <div class="check"><h3>下一份财报，核对两件事</h3><ol>${checklist(c).map(l=>`<li>${l}</li>`).join('')}</ol></div>
    <h3>原始资料</h3>${refs(c)}<small>公告事实按所列报告期整理，判断和测算为研究假设，未覆盖此后全部披露。</small>
    <div class="bottom">${tag('save','带着核对清单记一笔 '+icon('arrow'))}</div></section>`;
}
function historyView(){
  const c=current,n=c.ni,rev=c.rev;const past=c.ni.filter(finite);
  const start=c.end-n.length+1;
  $('#section').innerHTML=`<section class="card prose"><div class="row"><h2>${esc(c.name)} · 财年数据</h2><small>人民币亿元</small></div>
  <p>${brief(c)}</p>
  ${past.length?`<div class="scroll"><table class="years"><thead><tr><th>财年</th><th>营收</th><th>归属利润</th><th>同比</th><th>${isBank(c)?'期末归母权益':'利润 / 营收'}</th>${c.cash.length&&!isBank(c)?'<th>经营现金流</th>':''}</tr></thead><tbody>
  ${n.map((v,i)=>`<tr><th>${start+i}</th><td>${fmt(rev[i],2)}</td><td class="${v<0?'red':''}">${fmt(v,2)}</td><td>${i>0&&n[i-1]>0&&finite(v)?signed(100*(v/n[i-1]-1)):'—'}</td><td>${isBank(c)?fmt(c.equity[i]):rev[i]>0&&finite(v)?fmt(100*v/rev[i],2)+'%':'—'}</td>${c.cash.length&&!isBank(c)?`<td>${fmt(c.cash[i],2)}</td>`:''}</tr>`).reverse().join('')}</tbody></table></div>
  <p class="muted">${c.id.length===6?'历史金额经过压缩取近似值。归属利润采用归母净利润，银行等还需核对普通股可享利润。':'利润采用公司权益持有人应占口径。'}${c.id==='09988'?'阿里巴巴为截至 3 月底的财年，利润为普通股股东应占。':''} 上年亏损或缺失时省略同比。“—”代表缺失或不适用。历年并表范围可能不同，未统一重述。</p>`:''}
  ${refs(c)}<div class="bottom"><button data-tab="payout">历年分红</button><button data-tab="check">回到门槛 ${icon('arrow')}</button></div></section>`;
}
function show(title,body){
  $('#paper').innerHTML=`<div class="row"><h2>${title}</h2><button aria-label="关闭" data-act="close">${icon('cross')}</button></div>${body}`;
  if(!modal.open)modal.showModal();modal.scrollTop=0;
}
function guide(){
  const c=current;
  show('第一次使用',`<div class="prose walkthrough">
    <p>当前是 <b>${esc(c.name)}</b>。换公司时，在页面顶端输入名称或代码，按回车。想看海螺水泥，可以搜 A 股 600585 或 H 股 00914。</p>
    <h3>第一步　按打算买入的价格试算</h3>
    <p>点“${shareGuess()?'改买入价':'改买入市值'}”，输入你看中的${shareGuess()?'价格':'总市值'}。页面上的初始值是历史快照。拖动滑块设置持有年数和目标年化，数字会立即更新。</p>
    <h3>第二步　查分红，有记录才算</h3>
    <p>点“历年分红”查每年的派息和占利润的比例。近五个财年中有至少三年可比时，用中位数试算。点“不分红”可对照现金回报变化。</p>
    <h3>第三步　比较不同盈利水平的卖出门槛</h3>
    <p>“回报门槛”列出几种历史利润水平。点其中一行，看要实现目标，最后至少要卖到什么价格、相当于多少倍市盈率。如果这个倍数高于以往大多数年份，想想还有哪些证据支持盈利继续增长。历史次数不代表概率。</p>
    <p>如需自己设置卖出倍数，在“详细试算”中看利润门槛和九种回报情景。</p>
    <h3>第四步　留下复查依据</h3>
    <p>打开“经营证据”核对资料。点“记下判断”，写下什么情况出现时自己会改变看法。以后从“研究笔记”还原当时的测算。</p>
    <div class="bottom"><button data-act="help">数据与公式</button><button class="primary" data-act="entry">开始试算</button></div>
  </div>`);
}
function jumpToInput(outcome){
  if(modal.open)modal.close();
  if(!['calc','check'].includes(active)){active='check';render()}
  const target=outcome?$('[data-k="future"]'):null;
  const el=target||$('.controls input:invalid')||$('.entry input');
  if(!el)return;
  const details=el.closest('details');if(details)details.open=true;
  el.focus({preventScroll:true});el.select();
  el.closest('.field').scrollIntoView({block:'center'});
  if(outcome&&!target)toast('请先补齐标出的测算条件');
}
function help(){
  show('数据与计算方法',`<div class="prose">
    <h3>从哪一个数字开始？</h3>
    <p>把买入价替换成你能成交的价格。若只提供总市值，可切换到股价模式，自填买入价与总股本。默认回报是试算目标。分红比例以最近五个财年中至少三个可比年度的中位数为参考，样本不足或中位数超过 100% 时暂不计分红。已有持仓若在考虑继续持有，可用今天能卖出的价格核算机会成本。</p>
    <h3>先算卖出门槛</h3>
    <p>不用填未来市盈率。先把每年的分红折算成今天的钱，从买入成本中扣除。剩余部分按目标回报滚到最后一年，就是那时至少要收回的卖出款。再除以所选情景下归属原股东的末年利润，得到所需市盈率。中途分红已足够时，卖出门槛按零列示。详细试算才需要你设定卖出倍数。</p>
    <h3>详细试算怎样倒推？</h3>
    <p>设买入成本 C = 股价 × 总股本 × 汇率，或直接输入总市值。假设年利润从起始值直线变化到第 N 年的 X。给定分红比例 d、股息扣减 t、年股本增幅 s、卖出市盈率 M 和要求回报 r，求使下式成立的 X。</p>
    <div class="math">C = Σ [max(当年利润, 0) × d × (1 − t) ÷ ((1 + s) × (1 + r))ⁱ] + X × M ÷ ((1 + s) × (1 + r))ᴺ</div>
    <p>起始利润可选近四季的公司，其计算过程见经营证据。起始值改变分红路径和反推门槛，不会改动你填入的末年利润。第 1 到 N 年年末分红，最后一次分红后卖出，卖出价按当年盈利计。求年化时固定 X 反解内部收益率。图里年均增速只比较起点和终点。无正利润基数时不计算增速。未核实全年利润时，须先补充起始利润。</p>
    <p>股本稀释或净回购会改变每股权益。输入总利润时要自行考虑回购、分红对再投资的影响。分红不保证兑现，模型不校验资本需求。默认不扣税费，港元兑人民币汇率保持不变。A/H 分别按同一公司全部股数折算，两个价格不相加。相同条件比较时共用退出倍数与股息扣减比例。</p>
    <h3>覆盖与日期</h3>
    <p>${stocks.length.toLocaleString()} 家公司中，沪深历史样本 5,217 家，另补力勤资源。共有 211 对 A/H，另有 46 家港股样本。港股包含非 H 股公司，未覆盖所有上市公司。蓝点标记的 ${focus.length} 家有单独研究，其余为历史数据和行业核对提示。</p>
    <p>沪深公司采用 2010–2025 年报摘要及 2026-10-30 市值。A/H 两地和其余港股价格采用 2026-11-13 快照，当时每港元折 ${fx} 元。部分股本由市值与同期价格反推，个别使用季报股本。最近报告独立阅读，不把单季数字年化，不自动更新。数据会过期，停牌、配股、拆股和口径调整均需复核。</p>
    <p>历年派息和补充的同日股价来自东方财富。分红按归属财年合计，口径与缺口见“历年分红”。</p>
    <p>所有价格和市值均为历史参考，计算出的价格只适用于所设现金流。样本含幸存者偏差，历史达到某水平的次数不能当作未来概率。</p>
    <div class="refs">${link('https://github.com/wanglu2016/agu-jiangyu/tree/8bd7820fc454fd996ed9afb8f32a46f6714321af','A 股疆域图 · 固定数据版本')}${link('https://github.com/wanglu2016/gpt-china-stocks','项目与口径说明')}</div>
    <small>个人笔记保存在当前浏览器，可手动导出。页面不上传输入，也不调用在线模型。研究用途，不构成投资建议。</small></div>`);
}
function summary(p,m,scenario='calc'){
  const price=p.units==='share'?(m==='A'?fmt(p.a,2)+' 元':fmt(p.h,3)+' 港元'):amount(p.cap)+'元市值';
  return `${price} · ${p.years} 年 · 目标 ${p.target}%${scenario==='calc'?' · 期末 '+p.pe+' 倍':''} · 分红 ${p.payout}%`;
}
function saveForm(){
  const p=getP(),c=current;if(!p){toast('请先补齐买入条件');active='check';render();return}
  const scenario=active==='calc'?'calc':'check';
  const target=Finance.hurdle(p,p.future);
  const req=scenario==='calc'?solve(p):null;
  show('记下判断 · '+esc(c.name),`<form id="write"><p>${summary(p,market,scenario)}</p><p>${scenario==='check'?(target?'所需卖出市盈率 '+fmt(target.multiple,2)+' 倍':'尚未设定正利润情景'):req===null?'当前分红假设已覆盖成本':`第 ${p.years} 年利润门槛约 <b>${amount(req)}元</b>`}${p.future>0?`，我的假设为 <b>${amount(p.future)}元</b>。`:''}</p>
    <label>我认为这家公司能做到什么？<textarea name="reason" maxlength="1600" placeholder="写下关键假设，方便下次财报出来后复查。"></textarea></label>
    <label>哪些证据会改变判断？<textarea name="change" maxlength="1600">${esc(checklist(c).join('\n'))}</textarea></label>
    <label>打算何时复查（可选）<input type="date" name="date"></label>
    <small>只保存在这个浏览器中。复查日期用于排序，不会发送通知。</small>
    <button type="submit" class="primary">保存到研究笔记</button></form>`);
  $('#write').onsubmit=e=>{
    e.preventDefault();const values=Object.fromEntries(new FormData(e.target));
    const item={time:Date.now(),id:c.id,market,scenario,multiple:target?.multiple,params:{...params},req,ret:scenario==='calc'&&p.future>0?irr(p,p.future):null,...values};
    if(writeBook([item,...book])){modal.close();toast('已保存，可在研究笔记复查');if(active==='record')records()}
  };
}
function listBook(all=false){
  const items=book.filter(x=>all||x.id===current.id).sort((a,b)=>Number(!!a.review)-Number(!!b.review)||(a.date||'9999').localeCompare(b.date||'9999'));
  return `<div class="records">${items.map(item=>{
    let c=byID.get(item.id);
    return `<section><div class="row"><b>${esc(c.name)} · ${item.market==='A'?'A 股':'港股'}</b><small>${new Date(item.time).toLocaleDateString('zh-CN')} 记录</small></div>
      <p>${esc(summary(item.params,item.market,item.scenario))}</p>
      <p>${item.scenario==='check'?'所需市盈率 '+fmt(item.multiple,2)+' 倍':'利润门槛 '+(finite(item.req)?amount(item.req)+'元':'—')+' · 年化 '+signed(item.ret)} · 末年利润 ${item.params.future>0?amount(item.params.future)+'元':'—'}</p>
      ${item.reason?`<p class="written">${esc(item.reason)}</p>`:''}
      <div class="check written">${esc(item.change||'未设复查条件')}</div>
      ${item.review?`<p class="written"><b>复查结果</b>　${esc(item.review)}</p>`:''}
      <div class="row"><small>${item.date?'复查日 '+esc(item.date):'未设日期'}</small><div class="row buttons"><button data-load="${item.time}">还原测算</button><button data-review="${item.time}">${item.review?'更新复查':'写复查'}</button><button aria-label="删除记录" data-remove="${item.time}">删除</button></div></div></section>`;
  }).join('')||'<p>还没有记录。把当时的买入条件、盈利判断和可能推翻它的证据一起存下来，下次就能对照。</p>'}</div>`;
}
function records(){
  $('#section').innerHTML=`<div class="card"><div class="row"><h2>${esc(current.name)} · 复查笔记</h2>${tag('book','全部笔记 ↗')}</div>${listBook()}${tag('save','＋ 记下本次判断')}</div>`;
}
function notebook(){show('研究笔记',`<button data-tab="record">只看${esc(current.name)}的笔记</button><p>保存在当前浏览器 · 未复查的记录按复查日期排序</p>${book.length?tag('download','导出全部为 Markdown ↓'):''}${listBook(true)}`)}
function download(){
  const s='# 我的研究笔记\n\n'+book.map(e=>`## ${byID.get(e.id).name} · ${e.market} · ${new Date(e.time).toLocaleDateString('zh-CN')}\n\n${summary(e.params,e.market,e.scenario)}\n\n第 ${e.params.years} 年${e.scenario==='check'?'所需市盈率 '+fmt(e.multiple,2)+' 倍，情景利润 '+amount(e.params.future):'利润门槛 '+amount(e.req)+'，情景年化 '+signed(e.ret)}。\n\n${e.reason}\n\n复查日 ${e.date||'未设'}\n\n${e.change}\n\n复查结果　${e.review||'待核对'}\n\n参数备份\n\n    ${JSON.stringify(e.params)}\n`).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'text/markdown;charset=utf-8'}));a.download='我的公司研究笔记.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function handle(e){
  if(!e.target.closest('.lookup'))closeSearch();
  const btn=e.target.closest('button');if(!btn)return;
  const d=btn.dataset;
  if(d.side){side=d.side;displayed=50;filter='';sidebar();return}
  if(d.id){choose(byID.get(d.id),d.h||'A');return}
  if(d.market){if(d.market===market)return;restoreTab=active;choose(current,d.market);return}
  if(d.tab){if(modal.open)modal.close();active=d.tab;render();window.scrollTo(0,0);return}
  if(d.rate!=null){
    const el=$('[data-k=payout]');el.value=d.rate;edit({target:el});return;
  }
  if(d.pick!=null){
    params.future=Number(d.pick);
    const target=$('[data-k=future]');if(target)target.value=params.future;
    compare();return;
  }
  if(d.start){
    params.base=d.start==='ttm'?current.trailing:current.ni.at(-1);
    $('[data-k="base"]').value=params.base;redraw();return;
  }
  if(d.preset){params.future=estimate(d.preset);$('[data-k="future"]').value=params.future;simulate();return}
  if(d.load||d.remove||d.review){
    const item=book.find(x=>x.time===Number(d.load||d.remove||d.review));if(!item)return;
    if(d.load){modal.close();restoreTab=item.scenario==='check'?'check':'calc';drafts.set(item.id,{...item.params});choose(byID.get(item.id),item.market);return}
    if(d.remove){show('删除这条笔记？',`<p>${esc(byID.get(item.id).name)} · ${new Date(item.time).toLocaleDateString('zh-CN')} 的记录会从本浏览器中移除。</p><button data-delete="${item.time}">确定删除</button>`);return}
    show('复查 · '+esc(byID.get(item.id).name),`<p class="written">${esc(item.change)}</p><textarea id="review" maxlength="1600" placeholder="对照新财报，哪些假设还成立？">${esc(item.review)}</textarea><button class="primary" data-accept="${item.time}">保存复查</button>`);return
  }
  if(d.accept||d.delete){
    const next=d.accept?book.map(x=>x.time===+d.accept?{...x,review:$('#review').value.trim()}:x):book.filter(x=>x.time!==+d.delete);
    if(writeBook(next)){if(active==='record')records();notebook()}return;
  }
  switch(d.act){
    case 'book':notebook();break;
    case 'close':modal.close();break;
    case 'guide':guide();break;
    case 'entry':jumpToInput(false);break;
    case 'outcome':jumpToInput(true);break;
    case 'help':help();break;
    case 'save':saveForm();break;
    case 'download':download();break;
    case 'more':{const y=$('.stocklist').scrollTop;displayed+=50;sidebar();$('.stocklist').scrollTop=y;break}
    case 'switch':
      if(shareGuess()){params.cap=params.a>0&&params.shares>0?rnd(params.a*params.shares):current.cap;params.units='total'}
      else {params.units='share';if(params.shares>0&&params.cap>0)params.a=rnd(params.cap/params.shares,3)}
      viewModel();break;
    case 'reset':params=make(current);drafts.set(current.id,params);viewModel();break;
  }
}
init().catch(e=>{console.error(e);work.innerHTML='<div class="card">读取数据失败。请用新版 Safari、Chrome 或 Edge 打开，并确认 data 目录完整。</div>'});
