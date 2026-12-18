import io
import json
import unittest
from http.client import HTTPConnection
from threading import Thread
from xml.etree import ElementTree

from app import ASSETS, Handler, ROOT, ThreadingHTTPServer
from vcd import parse_vcd


HEADER = """$comment example
with multiple lines $end
$timescale 10ps $end
$scope module top $end
$var wire 1 ! clk $end
$var reg 8 # data [7:0] $end
$scope module child $end
$var wire 1 ! clock $end
$upscope $end
$upscope $end
$enddefinitions $end
"""


class ParserTests(unittest.TestCase):
    def parse(self, body):
        return parse_vcd(io.StringIO(HEADER + body))

    def test_scope_alias_and_scalars(self):
        d = self.parse("$dumpvars 0! bx # $end #10 1! b101 # #11 1! #20")
        self.assertEqual(d["scale"], "10 ps")
        self.assertEqual(d["end"], 20)
        self.assertEqual(d["signals"][2]["path"], "top.child.clock")
        self.assertEqual(d["signals"][2]["code"], d["signals"][0]["code"])
        self.assertEqual(d["traces"], {"!": [[0, "0"], [10, "1"]], "#": [[0, "x"], [10, "101"]]})

    def test_duplicate_time_and_dumpoff(self):
        d = self.parse("#0 0! 1! #3 $dumpoff Z! bX0Z1 # $end #5 $dumpon 1! $end")
        self.assertEqual(d["traces"]["!"], [[0, "1"], [3, "z"], [5, "1"]])
        self.assertEqual(d["traces"]["#"], [[3, "x0z1"]])

    def test_real_and_array_index(self):
        d = parse_vcd(io.StringIO("$var real 64 abc r [0] $end $enddefinitions $end r-1.2e5 abc"))
        self.assertEqual(d["signals"][0]["path"], "r[0]")
        self.assertEqual(d["traces"]["abc"], [[0, "r-1.2e5"]])

    def test_malformed_files(self):
        for body in ("", "#1", "b111", "#10 1! #9 0!", "#-1 0!", "b2 #", "0?", "b111111111 #"):
            with self.subTest(body=body), self.assertRaises(ValueError):
                self.parse(body)
        for text in ("garbage", "$date abc", "$enddefinitions $end"):
            with self.assertRaises(ValueError):
                parse_vcd(io.StringIO(text))

    def test_sample(self):
        with (ROOT / "sample/pipeline.vcd").open(encoding="utf-8") as f:
            d = parse_vcd(f)
        self.assertEqual((d["end"], d["scale"], len(d["signals"])), (200, "1 ns", 14))
        self.assertEqual(int(dict(d["traces"]["d"])[110], 2), 8)
        ElementTree.parse(ROOT / "sample/pipeline.svg")


class LocalServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, path, body=None, mime="application/octet-stream"):
        conn = HTTPConnection(*self.server.server_address, timeout=5)
        try:
            conn.request("GET" if body is None else "POST", path, body, {"Content-Type": mime})
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_static_allowlist(self):
        for url in ASSETS:
            status, payload = self.request(url)
            self.assertEqual(status, 200)
            self.assertTrue(payload)
        self.assertEqual(self.request("/../app.py")[0], 404)

    def test_upload_and_demo_match(self):
        raw = (ROOT / "sample/pipeline.vcd").read_bytes()
        status, body = self.request("/api/parse", b"\xef\xbb\xbf"+raw)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), json.loads(self.request("/api/demo")[1]))

    def test_upload_errors(self):
        self.assertEqual(self.request("/api/parse", b"bad")[0], 400)
        self.assertEqual(self.request("/api/parse", b"")[0], 413)
        self.assertEqual(self.request("/api/parse", b"bad", "text/plain")[0], 415)
