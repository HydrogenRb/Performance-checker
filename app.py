"""TraceDeck local application. No installation or build steps."""
import argparse
import io
import json
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from vcd import parse_vcd

ROOT = Path(__file__).resolve().parent
MAX_UPLOAD = 64 * 1024 * 1024
ASSETS = {
    "/": ("web/index.html", "text/html; charset=utf-8"),
    "/style.css": ("web/style.css", "text/css"),
    "/app.js": ("web/app.js", "text/javascript"),
    "/icons.js": ("web/icons.js", "text/javascript"),
    "/wave.js": ("web/wave.js", "text/javascript"),
    "/pipeline.svg": ("sample/pipeline.svg", "image/svg+xml"),
    "/sample.png": ("sample/sample_background.png", "image/png"),
    "/pipeline.vcd": ("sample/pipeline.vcd", "text/plain"),
}


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, mime, status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; "
                         "style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    def json(self, data, status=200):
        self.reply(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode(),
                   "application/json; charset=utf-8", status)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/demo":
            with (ROOT / "sample/pipeline.vcd").open(encoding="utf-8") as stream:
                return self.json(parse_vcd(stream))
        asset = ASSETS.get(path)
        if not asset:
            return self.send_error(404)
        self.reply((ROOT / asset[0]).read_bytes(), asset[1])

    def do_POST(self):
        if self.path != "/api/parse":
            return self.send_error(404)
        if self.headers.get_content_type() != "application/octet-stream":
            return self.json({"error": "需要原始 VCD 数据"}, 415)
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or not 0 < int(size) <= MAX_UPLOAD:
            return self.json({"error": "请选择非空且不超过 64 MiB 的 VCD"}, 413)
        try:
            raw = self.rfile.read(int(size))
            if len(raw) != int(size):
                raise ValueError("上传未完成")
            with io.TextIOWrapper(io.BytesIO(raw), encoding="utf-8-sig") as stream:
                data = parse_vcd(stream)
        except ValueError as exc:
            return self.json({"error": str(exc)}, 400)
        self.json(data)


def main():
    parser = argparse.ArgumentParser(description="TraceDeck local waveform workbench")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--open", action="store_true", help="Open the default browser")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"TraceDeck  {url}  (Ctrl+C to stop)", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

