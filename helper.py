#!/usr/bin/env python3
import argparse
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

DEFAULT_ROOTS = [os.path.expanduser("~"), "/media", "/mnt"]
PORT = 8765
ROOTS = []


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        sys.stderr.write("[pdf-bookmark] " + (format % args) + "\n")

    def resolve_pdf(self):
        parsed = urlparse(self.path)
        if parsed.path != "/pdf":
            return None
        paths = parse_qs(parsed.query).get("path", [])
        if not paths:
            return None
        candidate = os.path.realpath(unquote(paths[0]))
        if not candidate.lower().endswith(".pdf") or not os.path.isfile(candidate):
            return None
        if not any(
            candidate == root or candidate.startswith(root + os.sep) for root in ROOTS
        ):
            return None
        return candidate

    def send_headers(self, status, size, start=0, end=None):
        self.send_response(status)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(size))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Range")
        if end is not None:
            self.send_header("Content-Range", f"bytes {start}-{end}/{os.path.getsize(self.target)}")
        self.end_headers()

    def do_HEAD(self):
        self.target = self.resolve_pdf()
        if not self.target:
            self.send_error(404)
            return
        self.send_headers(200, os.path.getsize(self.target))

    def do_GET(self):
        self.target = self.resolve_pdf()
        if not self.target:
            self.send_error(404)
            return
        total = os.path.getsize(self.target)
        range_header = self.headers.get("Range")
        if range_header:
            match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header.strip())
            if not match:
                self.send_error(416)
                return
            start_s, end_s = match.groups()
            if start_s:
                start = int(start_s)
                end = int(end_s) if end_s else total - 1
            else:
                suffix = int(end_s)
                start = max(0, total - suffix)
                end = total - 1
            if start > end or start >= total:
                self.send_error(416)
                return
            end = min(end, total - 1)
            length = end - start + 1
            self.send_headers(206, length, start, end)
            with open(self.target, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(65536, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
            self.log_message("206 %s bytes=%d-%d", self.target, start, end)
            return
        self.send_headers(200, total)
        with open(self.target, "rb") as f:
            while True:
                chunk = f.read(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)
        self.log_message("200 %s", self.target)


def create_server(port=PORT, roots=None):
    global ROOTS, PORT
    PORT = port
    ROOTS = [os.path.realpath(r) for r in (roots or DEFAULT_ROOTS)]
    return ThreadingHTTPServer(("127.0.0.1", PORT), Handler)


def main():
    parser = argparse.ArgumentParser(description="Local PDF server for pdf-bookmark")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--root", action="append", default=None)
    args = parser.parse_args()
    server = create_server(args.port, args.root)
    print(f"[pdf-bookmark] listening on http://127.0.0.1:{PORT} roots={ROOTS}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
