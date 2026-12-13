"""Collect annual payout records from Eastmoney's public F10 tables."""
import json, urllib.parse, urllib.request, time, gzip
from pathlib import Path

def query(report, where, page=1, fields='ALL', sort='REPORT_DATE', size=500):
    host='https://datacenter.eastmoney.com/securities/api/data/v1/get'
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

def inspect_hk():
    for name in ['RPT_HKF10_FN_MAININDICATOR','RPT_HKF10_FN_GMAININDICATOR','RPT_HKF10_MAIN_DIVBASIC']:
        q=query(name,'(SECURITY_CODE="00700")',sort='NOTICE_DATE' if 'DIVBASIC' in name else 'REPORT_DATE',size=1)
        print(name,json.dumps((q.get('result') or {}).get('data',q),ensure_ascii=False)[:6000])

if __name__=='__main__':
    Path('staging').mkdir(exist_ok=True)
    inspect_hk()
    records=annual()
    with gzip.open('staging/annual.json.gz','wt') as out: json.dump(records,out,separators=(',',':'))
