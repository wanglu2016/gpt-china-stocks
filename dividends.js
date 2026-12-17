
'use strict';
const $=s=>document.querySelector(s), ok=Number.isFinite;
const fmt=(n,d=2)=>ok(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const pct=n=>ok(n)?fmt(n)+'%':'—';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const rate=r=>ok(r.income)&&r.income<=0?'不适用':pct(r.rate);
const yuan=(n,unit=' 元')=>ok(n)?fmt(n*100,0)+unit:'—';
const card=$('#detail');
let rows=[],sectors,fx,market='all',filter='all',page=1,active;
const size=25;
const rules={
  all:c=>true,continuous:c=>c.paid===5,steady:c=>c.paid===5&&c.cuts===0,
  high:c=>c.high,reverse:c=>c.divergence,stop:c=>c.prev.amount>0&&c.last.amount===0
};
const fields={low:'五年最低派现折算',yieldNow:'最近财年股息率',rate:'最近财年支付率',cuts:'五年减派次数由少到多',gap:'H 股比 A 股多出的股息率'};
const unpack=async data=>new Response(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate'))).json();
async function init(){
  const [p,b]=await Promise.all([unpack(window.SNAPSHOT),unpack(window.BENCHMARKS)]);
  window.SNAPSHOT=window.BENCHMARKS=null;
  sectors=p.sectors;fx=p.fx;
  for(const raw of p.rows){
    const c=Dividends.issuer(raw,b[raw[0]],reports[raw[0]]);
    c.search=[c.name,c.py,sectors[c.ind]].join(' ').toLowerCase();
    rows.push(...Dividends.securities(c,fx));
  }
  $('#industry').innerHTML+=Object.entries(sectors).map(([key,v])=>`<option value="${key}">${esc(v)}</option>`).join('');
  const params=new URLSearchParams(location.search);
  setMarket(['A','HK','AH'].includes(params.get('market'))?params.get('market'):'all');
  showHash();
}
function setMarket(m){
  const prev=$('#order').value;
  market=m;
  const pair=m==='AH';
  $('#order').innerHTML=Object.entries(fields).filter(([k])=>pair||k!=='gap').map(([k,v])=>`<option value="${k}">${pair&&['low','yieldNow'].includes(k)?'A 股 · ':''}${v}</option>`).join('');
  $('#order').value=pair?'gap':prev&&prev!=='gap'?prev:'low';
  refresh();
}
function refresh(){page=1;render()}
function render(){
  document.querySelectorAll('[data-m]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.m===market));
  document.querySelectorAll('[data-f]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.f===filter));
  const query=$('#search').value.trim().toLowerCase(),ind=$('#industry').value,key=$('#order').value;
  const pair=market==='AH';
  const data=rows.filter(r=>{
    const c=r.c;
    if(pair?(!r.pair||r.market!=='A'):market==='A'?r.market!=='A':market==='HK'?r.market==='A':false)return false;
    return (!ind||ind===c.ind)&&rules[filter](c)&&(!query||c.search.includes(query)||r.code.includes(query)||(pair&&c.hk.includes(query)));
  });
  function score(r){
    if(key==='cuts')return r.c.paid===5?-r.c.cuts:null;
    return key==='rate'?r.c.last.rate:r[key];
  }
  const val=n=>ok(n)?n:-Infinity;
  data.sort((a,b)=>val(score(b))-val(score(a))||val(b.low)-val(a.low)||val(b.yieldNow)-val(a.yieldNow)||a.code.localeCompare(b.code));
  $('#count').innerHTML=`<b>${data.length.toLocaleString()} ${pair?'家公司':'只股票'}</b>　${data.filter(r=>r.c.paid===5).length.toLocaleString()} ${pair?'家':'只'}连续五年派现`;
  $('#hint').textContent=(pair?'同一份分红，按两地快照价折算税前股息率。差值为 H 减 A，单位为百分点。':'各年按同一快照价折算税前金额。五年最低仅取记录完整的五年，非未来保底。')+
    ' 采用 2025 财年，阿里巴巴和新鸿基地产用 2026 财年。点公司看明细。'+(key==='cuts'?' 连续五年派现的排在前面。':'');
  const labels=pair?['公司','A 股息率','H 股息率','差值','支付率','近五年派现']:['公司','股息率','每万元','五年最低','支付率','近五年派现'];
  const pages=Math.max(1,Math.ceil(data.length/size));
  $('#list').innerHTML=data.length?`<div class="grid labels">${labels.map(t=>`<span>${t}</span>`).join('')}</div>`+data.slice((page-1)*size,page*size).map(r=>line(r,pair)).join(''):
    '<div class="empty">没有符合条件的记录。可更换市场、清空搜索，或点「重置」。</div>';
  $('#pager').innerHTML=data.length?`<button data-page="1" ${page===1?'disabled':''}>首页</button><button data-page="${page-1}" ${page===1?'disabled':''}>上一页</button>${page} / ${pages}<button data-page="${page+1}" ${page===pages?'disabled':''}>下一页</button><button data-page="${pages}" ${page===pages?'disabled':''}>末页</button>`:'';
}
function line(r,pair){
  const c=r.c,top=Math.max(...c.five.map(t=>t.amount||0),0.000001);
  const bars=c.five.map(t=>`<i class="${ok(t.amount)?t.amount===0?'zero':'':'missing'}" style="height:${Math.max(7,(t.amount||0)/top*100)}%"></i>`).join('');
  const values=pair?[pct(r.yieldNow),pct(Dividends.ratio(c.last.perShare,c.h*fx)),ok(r.gap)?(r.gap>0?'+':'')+fmt(r.gap):'—']:
    [pct(r.yieldNow),yuan(r.yieldNow),yuan(r.low)];
  const note=c.complete<5?`有 ${5-c.complete} 年缺数`:c.paid===0?'五年未派':c.paid<5?`派 ${c.paid} 年`:c.cuts?`减派 ${c.cuts} 次`:'未减派';
  return `<button class="grid company" data-code="${r.code}"><span class="name"><b>${esc(c.name)}</b><small>${pair?c.id+' / '+c.hk:r.market+' '+r.code+' · '+esc(sectors[c.ind])}${c.end!==2025?' · '+c.end:''}</small></span>
  <span>${values[0]}</span><span>${values[1]}</span><strong>${values[2]}</strong>
  <span class="${c.high?'warn':''}">${rate(c.last)}</span><span class="spark"><span class="bars">${bars}</span><small>${note}</small></span></button>`;
}
function method(){
  $('#title').textContent='数据与算法';
  $('#content').innerHTML=`<h3>每万元能分到多少？</h3><p>假设以快照价格投入一万元人民币，允许零股。从最近五个完整财年依次取分红，按相同价格和参考股本重算。五年最低取其中最小值。小柱从左到右由早到晚，灰线表示零，虚线表示缺数。各家公司独立缩放。</p>
  <p>沪深及 A/H 公司以全公司当年实际派现除以参考股本，得到每股等值。港股单列样本取财年每股现金合计，按报告期附近汇率折人民币，未复权。股本变化、拆合股和特别分红都可能影响可比性。所得金额不能当作当年持有的实际收入。</p>
  <h3>分红比例与股息率</h3><p>支付率用派现除以归母利润，港股单列用每股股息除以基本每股收益。五年合计口径包含亏损年，合计盈利非正时不计算。股息率用每股等值除以快照价。每港元折人民币 ${fx} 元。税费、汇率变化和回购均未计入。</p>
  <h3>筛选范围</h3><p>沪深单列取 2026-10-30 价格，其余取 2026-11-13。包含 211 对 A/H 和另外 46 家港股样本，未按港股通资格筛选。全部市场中 A/H 分两行。同一个财年的中期、末期按归属年度合计，单列的中期数据不外推。</p>
  <p>减派按相邻两年派现额下降计算，沪深及配对股看总额，港股单列看每股。比例升、金额降比较最近两个财年。派现超过利润也包括亏损仍派现。缺数据不当作零。分红可能来自往年留存收益，不能凭单年支付率判断可持续性。</p>`;
  openCard();
}
function openCard(){
  if(!card.open)card.showModal();
  card.scrollTop=0;
}
function showHash(){
  const code=location.hash.slice(1);
  if(code==='method')return method();
  active=rows.find(r=>r.code===code);
  if(!active){card.close();return}
  const r=active,c=r.c,t=c.last;
  const currency=r.market==='A'?'元':'港元';
  const units=c.single?'每股 · 人民币元':'总额 · 人民币亿元';
  const other=r.pair?rows.find(x=>x.c===c&&x!==r):null;
  const peak=Math.max(0.00001,...c.years.map(x=>x.amount||0));
  const warnings=[];
  if(c.divergence)warnings.push('支付率上升，派现金额却比上一年少。请对照利润降幅。');
  if(c.high)warnings.push('当年盈利不足以覆盖派现，请核对特别分红和往年留存收益。');
  if(c.prev.amount>0&&t.amount===0)warnings.push('上年有派现，最近财年未派现。');
  if(c.complete<5)warnings.push(`近五年有 ${5-c.complete} 年缺记录，无法确定五年最低值。`);
  $('#title').textContent=c.name+' · '+r.market+' '+r.code;
  $('#content').innerHTML=`<div class="meta">${esc(sectors[c.ind])}　${c.hk?'2026-11-13':'2026-10-30'} 快照 ${fmt(r.price)} ${currency}　<a href="./#${r.code}/payout">公司研究 ↗</a></div>
  <div class="metrics"><div>${c.end} 股息率<b>${pct(r.yieldNow)}</b></div><div>每万元税前<b>${yuan(r.yieldNow)}</b></div><div>五年最低<b>${yuan(r.low)}</b></div></div>
  ${other?`<div class="pair">同一公司　A 股 ${pct(r.market==='A'?r.yieldNow:other.yieldNow)}　H 股 ${pct(r.market==='A'?other.yieldNow:r.yieldNow)}　<a href="#${other.code}">切换到 ${other.market} 股 →</a></div>`:''}
  <p>${c.end-4}–${c.end} 年有 ${c.paid} 年确认派现${c.minimum?'，最低在 '+c.minimum.year+' 年，减派 '+c.cuts+' 次':''}。五年合计支付率 ${pct(c.payout)}。</p>
  ${warnings.map(w=>`<p class="warn">${w}</p>`).join('')}
  ${ok(t.perShare)?`<section class="calc"><h3>如果下一年少分一些呢？</h3>
  <div class="inputs"><label>投入（人民币元）<input id="capital" type="number" min="0" value="10000"></label><label>买价（${currency}）<input id="price" type="number" step="any" min="0" value="${r.price||''}"></label>
  <label>减派（%）<input id="cut" type="number" min="0" max="100" value="0"></label><label>股息扣减（%）<input id="tax" type="number" min="0" max="100" value="0"></label></div>
  <output id="answer"></output><small>以 ${c.end} 年每股等值 ${fmt(t.perShare,4)} 元为基准，允许零股。${r.market==='A'?'':'每港元折 '+fx+' 元人民币。'}仅作情景试算。</small></section>`:''}
  <h3>历年派现 <small>${units}</small></h3>
  ${c.partial?`<p>2026 中期已派 ${fmt(c.partial[1])} 亿元，${c.partial[2]} 除息，单列不计入全年。</p>`:''}
  <table><thead><tr><th>财年</th><th>${c.single?'收益':'归母利润'}</th><th>现金分红</th><th>支付率</th><th>每万元¹</th></tr></thead><tbody>${[...c.years].reverse().map(y=>`<tr><td>${y.year}</td><td>${fmt(y.income,c.single?3:2)}</td><td><span class="fill" style="--width:${(y.amount||0)/peak*100}%">${fmt(y.amount,c.single?4:2)}</span></td><td class="${y.rate>100?'warn':''}">${rate(y)}</td><td>${yuan(Dividends.ratio(y.perShare,r.price*r.exchange),'')}</td></tr>`).join('')}</tbody></table>
  <p class="note">¹ 按快照价固定折算，单位为人民币元，不随试算输入变化。${c.single?'每股股息已折人民币，含特别现金分红，未复权。':'各年派现总额统一除以参考股本 '+fmt(c.shares,4)+' 亿股，得到每股等值。'}股本变动可能影响比较。横线表示缺数据，亏损或零利润不计算支付率。</p>
  <a target="_blank" rel="noopener" href="${c.single?'https://emweb.securities.eastmoney.com/PC_HKF10/pages/home/index.html?code='+c.hk:'https://data.eastmoney.com/yjfp/detail/'+c.id+'.html'}">东方财富 · 核对分红 ↗</a>`;
  compute();
  openCard();
}
function compute(){
  if(!$('#answer'))return;
  const n=id=>$(id).valueAsNumber;
  const s=Dividends.scenario(active.c.last.perShare,n('#price'),active.exchange,n('#cut'),n('#tax'),n('#capital'));
  $('#answer').textContent=s?`情景下收到 ${fmt(s.amount)} 元　折合股息率 ${pct(s.rate)}`:'请填正数买价、非负金额和 0 至 100 的百分比';
}
$('#content').oninput=compute;
$('#filters').onsubmit=e=>e.preventDefault();
$('#filters').onreset=()=>{filter='all';$('#order').value='low';setTimeout(()=>setMarket('all'),0)};
$('#industry').onchange=$('#order').onchange=$('#search').oninput=refresh;
document.addEventListener('click',e=>{
  const swap=e.target.closest('#content .pair a');
  if(swap){e.preventDefault();history.replaceState(null,'',swap.hash);showHash();return}
  const btn=e.target.closest('button');
  if(!btn)return;
  const d=btn.dataset;
  if(d.m)setMarket(d.m);
  if(d.f){filter=d.f;refresh()}
  if(d.code)location.hash=d.code;
  if(d.page){page=+d.page;render();$('.results').scrollIntoView()}
  if(btn.id==='explain')location.hash='method';
  if(btn.id==='close')card.close();
});
card.onclose=()=>{if(location.hash)history.replaceState(null,'',location.pathname+location.search)};
window.onhashchange=showHash;
init().catch(err=>{$('#count').textContent='数据读取失败，请刷新或使用新版浏览器。';console.error(err)});
