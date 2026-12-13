"""Collect annual payout records from Eastmoney's public F10 tables."""
import json, urllib.parse, urllib.request, time, gzip
from pathlib import Path

def query(report, where, page=1, fields='ALL', sort='REPORT_DATE', size=500, market='a'):
    host='https://datacenter.eastmoney.com/securities/api/data/v1/get' if market=='a' else 'https://datacenter.eastmoney.com/securities/api/data/get'
    params=dict(reportName=report,columns=fields,filter=where,pageNumber=page,pageSize=size,source='WEB',client='WEB')
    if sort: params.update(sortColumns=sort,sortTypes=','.join(['-1']*len(sort.split(','))))
    url=host+'?'+urllib.parse.urlencode(params)
    for i in range(3):
        try:
            with urllib.request.urlopen(url,timeout=28) as response:
                return json.load(response)
        except OSError:
            if i==2: raise
            time.sleep(1+2*i)

for name in ('RPT_F10_DIVIDEND_HISTOGRAM','RPT_F10_DIVIDEND_COMPRE','RPT_F10_DIVIDEND_MAIN','RPT_HKF10_FN_GMAININDICATOR'):
    hk='HKF' in name
    r=query(name,'(SECUCODE="00700.HK")' if hk else '(SECUCODE="600585.SH")',size=3,market='hk' if hk else 'a')
    print(name,json.dumps((r.get('result')or{}).get('data',[r])[:1 if hk else 3],ensure_ascii=False))
    if name=='RPT_F10_DIVIDEND_HISTOGRAM':
        r=query(name,"(REPORT_DATE>='2010-01-01')",sort='REPORT_DATE,SECURITY_CODE')
        print('bulk',r.get('message'),[(k,v) for k,v in (r.get('result') or {}).items() if k!='data'], len((r.get('result')or{}).get('data',[])))
