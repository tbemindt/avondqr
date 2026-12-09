"""Local test server: serves the app with one brand pack mounted as brand/.

    python tools/serve.py [port] [brand]      (defaults: 8321 avondqr)

The published site gets the same layout from the deploy workflow (.github/workflows/pages.yml).
"""
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8321
BRAND = sys.argv[2] if len(sys.argv) > 2 else 'avondqr'
BRAND_DIR = os.path.join(ROOT, 'brands', BRAND)
if not os.path.isfile(os.path.join(BRAND_DIR, 'brand.js')):
    sys.exit(f'No brand pack in {BRAND_DIR}')


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        clean = path.split('?', 1)[0].split('#', 1)[0]
        if clean == '/brand' or clean.startswith('/brand/'):
            # resolve inside the brand folder instead of the project root
            self.directory = BRAND_DIR
            return super().translate_path(path[len('/brand'):] or '/')
        self.directory = ROOT
        return super().translate_path(path)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')  # always serve the files as they are on disk
        super().end_headers()


if __name__ == '__main__':
    print(f'Serving brand "{BRAND}" on http://127.0.0.1:{PORT}/')
    ThreadingHTTPServer(('127.0.0.1', PORT), partial(Handler, directory=ROOT)).serve_forever()
