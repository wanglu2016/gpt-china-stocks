"""Check datasource coverage and field units against 600585's disclosed distributions."""
import json, urllib.parse, urllib.request
def query(report, where):
    url='https://datacenter-web.eastmoney.com/api/data/v1/get?'+urllib.parse.urlencode(dict(reportName=report,columns='ALL',filter=where,pageNumber=1,pageSize=8,sortColumns='REPORT_DATE',sortTypes='-1',source='WEB',client='WEB'))
    with urllib.request.urlopen(url,timeout=30) as response:
        return json.load(response)
if __name__=='__main__':
    rows=query('RPT_SHAREBONUS_DET','(SECURITY_CODE="600585")')
    if not rows.get('result'): print(str(rows)[:250])
    else:
        for row in rows['result']['data'][:4]:print(json.dumps(row,ensure_ascii=False))
