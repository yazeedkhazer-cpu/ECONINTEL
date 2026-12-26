"""Inspect public CME daily volume archive schema before importing historical GC values."""
from urllib.request import Request, urlopen
from io import BytesIO
from openpyxl import load_workbook

url = 'https://www.cmegroup.com/ftp/daily_volume/daily_volume_20261223.xlsx'
req = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
with urlopen(req, timeout=25) as response:
    content = response.read(2000001)
if not content.startswith(b'PK') or len(content) > 2000000:
    raise ValueError('Unexpected CME workbook response')
book = load_workbook(BytesIO(content), read_only=True, data_only=True)
for sheet in book:
    print('SHEET', sheet.title)
    for i, row in enumerate(sheet.iter_rows(values_only=True), 1):
        cells = [str(x) if x is not None else '' for x in row]
        if i <= 15 or any(x.strip().upper() in ('GC', 'GOLD', 'GOLD FUTURES', 'COMEX GOLD FUTURES') for x in cells):
            print(i, cells[:30])
