"""Refresh ADP NER Pulse from the publisher's latest press release."""
from datetime import datetime, date, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
import json
import re
import sys

INDEX = "https://mediacenter.adp.com/workforce-data-releases"
SYNDICATED = "https://www.prnewswire.com/news/adp%2C-inc./"
HOSTS = {"mediacenter.adp.com", "www.prnewswire.com"}
OUT = Path("assets/adp-pulse.js")
class Page(HTMLParser):
    def __init__(self, html, base=INDEX):
        super().__init__(convert_charrefs=True)
        self.base = base
        self.links, self.rows, self.text = [], [], []
        self.row = self.cell = None
        self.feed(html)
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            href = dict(attrs).get("href", "")
            url = urljoin(self.base, href)
            if urlparse(url).hostname in HOSTS and "national-employment-report-preliminary-estimate" in url.lower():
                self.links.append(url.split("?")[0].split("#")[0])
        if tag == "tr": self.row = []
        if tag in ("td", "th") and self.row is not None: self.cell = []
    def handle_data(self, data):
        self.text.append(data)
        if self.cell is not None: self.cell.append(data)
    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.row.append(" ".join(" ".join(self.cell).split()))
            self.cell = None
        if tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = self.cell = None

def extract(html):
    page = Page(html)
    rows = {}
    for row in page.rows:
        if len(row) != 2: continue
        if not re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}", row[0]): continue
        raw = row[1].replace(",", "").replace("−", "-").replace(" ", "")
        if not re.fullmatch(r"[+-]?\d+", raw): continue
        day = datetime.strptime(row[0], "%m/%d/%Y").date()
        value = int(raw)
        if day.weekday() != 5 or abs(value) > 2000000: raise ValueError("Unexpected weekly data")
        if day in rows and rows[day] != value: raise ValueError("Conflicting observation")
        rows[day] = value
    pairs = sorted(rows.items(), reverse=True)
    if len(pairs) < 4 or len(pairs) > 15: raise ValueError("Unexpected table coverage")
    if any((a[0]-b[0]).days != 7 for a,b in zip(pairs,pairs[1:])): raise ValueError("Nonconsecutive weeks")
    if pairs[0][0] > date.today(): raise ValueError("Future observation")
    return [[d.isoformat(), v] for d,v in pairs]

def publication_date(html, period):
    # The release dateline contains the publication date, not the week-ending date.
    text = " ".join(" ".join(Page(html).text).split())
    pattern = r"\bROSELAND\b[^\d]{0,70}\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2}),\s*(\d{4})\b"
    dates = set()
    for match in re.finditer(pattern, text, re.IGNORECASE):
        month = datetime.strptime(match[1][:3].title(), "%b").month
        published = date(int(match[3]), month, int(match[2]))
        elapsed = (published-date.fromisoformat(period)).days
        if 0 < elapsed <= 45 and published <= date.today():
            dates.add(published.isoformat())
    if len(dates) != 1:
        raise ValueError("Publication date missing or ambiguous in official release dateline")
    return dates.pop()

def get(url):
    request = Request(url, headers={"User-Agent":"ECONINTEL research data updater/1.0"})
    with urlopen(request, timeout=30) as response:
        if urlparse(response.geturl()).hostname not in HOSTS: raise ValueError("Unexpected host")
        return response.read(3000000).decode("utf-8", errors="replace")

def main():
    errors = []
    for index in (INDEX, SYNDICATED):
        try:
            links = list(dict.fromkeys(Page(get(index), index).links))
            if not links: raise ValueError("No ADP Pulse release found")
            url = links[0]
            html = get(url)
            rows = extract(html)
            released_at = publication_date(html, rows[0][0])
            break
        except Exception as exc:
            print("Source unavailable:", index, exc)
            errors.append(str(exc))
    else: raise RuntimeError("Could not fetch ADP's release: " + "; ".join(errors))
    current = json.loads(OUT.read_text().split("=",1)[1].strip().rstrip(";"))
    if rows[0][0] < current["rows"][0][0]: raise ValueError("Refusing to overwrite with older data")
    payload = {"source":url,"publishedAt":released_at,"rows":rows}
    if payload != current:
        OUT.write_text("window.ECON_ADP_PULSE = "+json.dumps(payload,separators=(",",":"))+";\n")
    print("ADP Pulse:",rows[0], "previous:",rows[1])

if __name__ == "__main__":
    if "--test" in sys.argv:
        html = "<table>"+"".join(f"<tr><td>11/{d}/2026</td><td>{v}</td></tr>" for d,v in [(28,"1,250"),(21,"12,000"),(14,"16,500"),(7,"−500")])+"</table>"
        assert extract(html)[0] == ["2026-11-28",1250]
        assert extract(html)[-1][1] == -500
        assert publication_date("<p>ROSELAND, N.J., Dec. 15, 2026 /PRNewswire/ -- For the four weeks ending November 28, 2026</p>", "2026-11-28") == "2026-12-15"
        assert publication_date("<p>ROSELAND, N.J. – December 15, 2026 – For the four weeks ending November 28, 2026</p>", "2026-11-28") == "2026-12-15"
        print("ADP parser tests passed")
    else: main()
