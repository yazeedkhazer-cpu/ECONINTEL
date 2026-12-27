import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from update_growth import parse_ism
class Survey(unittest.TestCase):
    def test_tables_and_period(self):
        html='<table><tr><th>Month</th><th>Manufacturing PMI®</th></tr><tr><td>Nov 2026</td><td>55.4</td></tr><tr><td>Oct 2026</td><td>55.5</td></tr></table><table><tr><th>New Orders</th><th>% Higher</th><th>Index</th></tr><tr><td>Nov 2026</td><td>26.1</td><td>56.9</td></tr><tr><td>Oct 2026</td><td>24.2</td><td>55.5</td></tr></table>'
        self.assertEqual(parse_ism(html,'manufacturing','2026-11'),{'pmi':(55.4,55.5),'orders':(56.9,55.5)})
        with self.assertRaises(ValueError): parse_ism(html,'manufacturing','2025-11')
if __name__=='__main__':unittest.main()
