"""Serves this folder at http://localhost:8000 for trying the app (LOCAL_TESTING.md).

Like `python3 -m http.server`, but the browser keeps no copies: it would otherwise
mix files saved hours ago with new ones. Only this computer can reach it.
"""
import functools
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    handler = functools.partial(Handler, directory=str(Path(__file__).resolve().parent))
    print(f'http://localhost:{port}/ (stop with Ctrl+C)', flush=True)
    try:
        ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
    except KeyboardInterrupt:
        pass
