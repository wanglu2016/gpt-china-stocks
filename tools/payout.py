"""Collect annual payout records from Eastmoney's public F10 tables."""
import json, urllib.parse, urllib.request, time, gzip
from pathlib import Path

def query(report, where, page=1, fields='ALL', sort='REPORT_DATE', size=500):
    host='https://datacenter.eastmoney.com/securities/api/data/v1/get'
    if report in ('RPT_LICO_FN_CPD','RPT_VALUEANALYSIS_DET'):
        host='https://datacenter-web.eastmoney.com/api/data/v1/get'
    params=dict(reportName=report,columns=fields,filter=where,pageNumber=page,pageSize=size,source='F10',client='WEB')
    if sort: params.update(sortColumns=sort,sortTypes=','.join(['-1']*len(sort.split(','))))
    url=host+'?'+urllib.parse.urlencode(params)
    for i in range(3):
        try:
            with urllib.request.urlopen(url,timeout=28) as response:
                return json.load(response)
        except OSError:
            if i==2: raise
            time.sleep(1+2*i)

def fetch(name, where, sort, fields='ALL'):
    rows=[]
    for page in range(1,250):
        data=query(name,where,page=page,fields=fields,sort=sort)
        res=data['result']
        assert res, data.get('message')
        rows.extend(res['data'])
        if page%20==0: print(name,page,len(rows))
        if page>=res['pages']:
            assert len(rows)==res['count']
            return rows
        time.sleep(.2)
    raise RuntimeError('Pagination exceeded')


import zlib,base64
snap=json.loads(zlib.decompress(base64.b64decode((Path(__file__).resolve().parents[1]/'data/snapshot.js').read_text().split('"')[1])))
hk=[r[6] for r in snap['rows'] if r[6]]
single=[r[6] for r in snap['rows'] if len(r[0])==5]
def save(name,data):
    with gzip.open('staging/'+name+'.json.gz','wt') as out: json.dump(data,out,separators=(',',':'),ensure_ascii=False)
def collect(name,report,filt,fields,sort,ids=None):
    try:
        data=[]
        if ids:
            for i in range(0,len(ids),24):
                group=','.join('"'+x+'"' for x in ids[i:i+24])
                data+=fetch(report,'(SECURITY_CODE in ('+group+'))'+filt,sort,fields)
        else:
            data=fetch(report,filt,sort,fields)
        print(name,len(data))
        save(name,data)
    except Exception as e:raise RuntimeError(name) from e
def annual():
    records={}
    rows=fetch('RPT_F10_DIVIDEND_HISTOGRAM',"(REPORT_DATE>='2010-01-01')(REPORT_DATE<='2025-12-31')",'REPORT_DATE,SECUCODE')
    for r in rows:
        code,ex=r['SECUCODE'].split('.')
        if ex not in ['SH','SZ'] or not code.startswith(('0','3','6')):continue
        d=r['REPORT_DATE'][:10]
        assert d.endswith('-12-31')
        group=records.setdefault(code,{})
        assert d[:4] not in group, (code,d)
        group[d[:4]]=[r[k] for k in ['PARENTNETPROFIT','DIVIDEND_IMPLE','DIVIDEND_PAY_IMPLE','DIVIDEND_PLAN']]
    assert len(records)>5000 and abs(records['600585']['2025'][2]-55.27)<.01
    print(len(records), 'A 股，海螺',records['600585']['2025'])
    return records

if __name__=='__main__':
    Path('staging').mkdir(exist_ok=True)
    save('annual',annual())
    collect('hk','RPT_HKF10_FN_MAININDICATOR',"""(REPORT_DATE>='2010-01-01')(DATE_TYPE_CODE="001")""",'SECURITY_CODE,REPORT_DATE,OPERATE_INCOME,HOLDER_PROFIT,NETCASH_OPERATE,BASIC_EPS,DIVI_RATIO,DPS_HKD,PE_TTM,TOTAL_MARKET_CAP,ISSUED_COMMON_SHARES,FISCAL_YEAR','REPORT_DATE,SECURITY_CODE',single)
    collect('hkplans','RPT_HKF10_MAIN_DIVBASIC',"""(NOTICE_DATE>='2010-01-01')""",'SECURITY_CODE,NOTICE_DATE,YEAR,REPORT_TYPE,PLAN_EXPLAIN,IS_BFP,EX_DIVIDEND_DATE','NOTICE_DATE,SECURITY_CODE,REPORT_TYPE',single)
    collect('hkccy','RPT_HKF10_FN_GMAININDICATOR',"""(REPORT_DATE>='2010-01-01')(DATE_TYPE_CODE="001")""",'SECURITY_CODE,REPORT_DATE,CURRENCY,HOLDER_PROFITACTUAL,DPS_HKD,DIVI_RATIO','REPORT_DATE,SECURITY_CODE',single)
    collect('interimNi','RPT_LICO_FN_CPD',"""(REPORTDATE='2026-06-30')""",'SECURITY_CODE,REPORTDATE,PARENT_NETPROFIT','SECURITY_CODE')
    collect('quotes','RPT_VALUEANALYSIS_DET',"""(TRADE_DATE='2026-10-30')""",'SECURITY_CODE,CLOSE_PRICE,TOTAL_MARKET_CAP,TRADE_DATE','SECURITY_CODE')
    collect('plans2026','RPT_F10_DIVIDEND_MAIN',"""(REPORT_TIME>='2026-01-01')(ASSIGN_PROGRESS="实施方案")""",'SECURITY_CODE,REPORT_TIME,EX_DIVIDEND_DATE,TOTAL_DIVIDEND,IMPL_PLAN_PROFILE,INFO_CODE','REPORT_TIME,SECURITY_CODE')
