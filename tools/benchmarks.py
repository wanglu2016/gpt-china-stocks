"""Assemble static annual cash payout and valuation references from verified tables."""
from pathlib import Path
import base64, gzip, json, struct, sys, zlib, math, statistics
root=Path(__file__).resolve().parents[1]
folder=Path(sys.argv[1])
def read(name):
    if (folder/(name+'.json.gz')).is_file():
        with gzip.open(folder/(name+'.json.gz'),'rt',encoding='utf-8') as f: return json.load(f)
    return json.loads((folder/(name+'.json')).read_text())
def read_caps(asset):
    text=asset.read_text()
    d=json.JSONDecoder().raw_decode(text[text.index('{'):])[0]
    raw=base64.b64decode(d['caps'])
    vals=struct.unpack('<%dH'%(len(raw)//2),raw)
    refs={}
    offset=0
    for code,_,_,_,i,j,*_ in d['co']:
        refs[code]={int(d['months'][k][:4])-1:10**(vals[offset+k-i]/9000-2)
                    for k in range(i,j+1) if d['months'][k].endswith('-06')}
        offset+=j-i+1
    assert offset==len(vals)
    return refs
caps=read_caps(Path(sys.argv[2]))
snap=json.loads(zlib.decompress(base64.b64decode((root/'data/snapshot.js').read_text().split('"')[1])))
annual=read('annual')
def money(v):
    return None if v is None else float('%.8g'%(v/1e8))
def china(code):
    rows=[]
    for date,(profit,div,rate,plan) in sorted(annual.get(code,{}).items()):
        y=int(date)
        if profit is None: continue
        if div==0 and plan and plan>0: div=None
        if profit<=0 or div is None: rate=None
        else:
            assert div>=0 and abs(div/profit*100-rate)<.0001
            rate=round(rate,4)
        cap=caps.get(code,{}).get(y)
        pe=round(cap*1e8/profit,3) if cap and profit>0 else None
        rows.append([y,money(profit),money(div),rate,pe])
    return rows

import re
from collections import defaultdict
def grouped(source):
    res=defaultdict(list)
    for r in read(source):res[r['SECURITY_CODE']].append(r)
    return res
H=grouped('hk')
plans=grouped('hkplans')
mid=grouped('plans2026')
mprofit={r['SECURITY_CODE']:r['PARENT_NETPROFIT'] for r in read('interimNi')}
quotes={r['SECURITY_CODE']:r for r in read('quotes') if r['TRADE_DATE'][:10]=='2026-10-30'}
# Derive the provider's reporting-date CNY translation from matching native and CNY statements.
pairs=defaultdict(list)
for r in read('hkccy'):
    code=r['SECURITY_CODE']
    d=r['REPORT_DATE'][:10]
    original=r['HOLDER_PROFITACTUAL']
    cur=r['CURRENCY']
    if cur not in ('美元','港元') or not original:continue
    value=next((t['HOLDER_PROFIT'] for t in H[code] if t['REPORT_DATE'][:10]==d),None)
    if not value: continue
    rate=value/original
    if (.7<rate<1.1 if cur=='港元' else 5.6<rate<8):
        pairs[(d,'港币' if cur=='港元' else cur)].append(rate)
rates={k:round(statistics.median(v),6)for k,v in pairs.items()}
def fx(date,cur):
    if cur=='人民币':return 1
    if (date,cur) in rates:return rates[date,cur]
    prev=str(int(date[:4])-1)+'-12-31'
    if date.endswith('-03-31'):return rates.get((prev,cur))
    return None

def hk(code):
    byyear=defaultdict(list)
    for plan in plans[code]:
        if plan['YEAR'] and plan['YEAR'].isdigit():
            byyear[int(plan['YEAR'])].append(plan)
    out=[]
    for r in sorted(H[code],key=lambda x:x['REPORT_DATE']):
        date=r['REPORT_DATE'][:10]
        year=int(date[:4])
        group=byyear.get(year,[])
        # A completed final announcement or Q4 is necessary, even for an explicit zero.
        complete=any(p['REPORT_TYPE'] in ('年度分配','四季度分配') for p in group)
        dps=0
        for p in group:
            t=p['PLAN_EXPLAIN']
            if p['IS_BFP']=='1' or '分派' in t and not t.startswith('每股派') or '派送' in t or '转' in t and '派' not in t: continue
            m=re.match(r'每股派(港币|美元|人民币)([0-9.]+)元',t)
            er=fx(date,m[1]) if m else None
            if er is None or not p['EX_DIVIDEND_DATE'] or p['EX_DIVIDEND_DATE'].replace('/','-')>'2026-12-12':
                complete=False
                continue
            dps+=float(m[2])*er
        eps=r['BASIC_EPS']
        profit=money(r['HOLDER_PROFIT'])
        if not complete:dps=None
        rate=round(dps/eps*100,4) if dps is not None and eps and eps>0 and profit and profit>0 else None
        out.append([year,profit,None,rate,None,round(dps,6) if dps is not None else None,eps,
                    money(r['OPERATE_INCOME']),money(r['NETCASH_OPERATE'])])
    return out

dataset={}
for c in snap['rows']:
    code=c[0]
    record={'rows':china(code) if len(code)==6 else hk(code)}
    if code in quotes and not c[6] and not c[5]:
        q=quotes[code]
        price,cap=q['CLOSE_PRICE'],q['TOTAL_MARKET_CAP']
        if price and cap and price>0 and cap>0:
            record['quote']=[price,round(cap/price/1e8,7)]
    # TOTAL_DIVIDEND can repeat the year-to-date total on each plan.
    if len(mid[code])==1 and mprofit.get(code) is not None:
        m=mid[code][0]
        if (m['REPORT_TIME'].startswith('2026-06-30') and m['EX_DIVIDEND_DATE']
            and m['EX_DIVIDEND_DATE'][:10]<='2026-12-12' and (m['TOTAL_DIVIDEND'] or 0)>0 and '派' in m['IMPL_PLAN_PROFILE']):
            record['partial']=[money(mprofit[code]),money(m['TOTAL_DIVIDEND']),m['EX_DIVIDEND_DATE'][:10]]
    if record['rows'] or len(record)>1:dataset[code]=record
assert len(dataset)>5100
assert dataset['600585']['rows'][-1][3]==55.2708
text=json.dumps(dataset,separators=(',',':'),allow_nan=False)
data=base64.b64encode(zlib.compress(text.encode(),9)).decode()
(root/'data/benchmarks.js').write_text('// Generated by tools/benchmarks.py\nwindow.BENCHMARKS="'+data+'";\n')
print('records',len(dataset),'interim',sum('partial' in t for t in dataset.values()),'new quotes',sum('quote' in t for t in dataset.values()),'size',len(data))
for n in [6,5]:
    rows=[t['rows'] for k,t in dataset.items() if len(k)==n]
    print(n,'rows',sum(map(len,rows)),'cash data',sum(any(x[2 if n==6 else 5]!=None for x in rr) for rr in rows),'rates',sum(any(x[3]!=None for x in rr)for rr in rows),'pairs',sum(x[3]!=None for rr in rows for x in rr))
    print('median',sum(sum(x[3]!=None for x in rr[-5:])>=3 for rr in rows))
