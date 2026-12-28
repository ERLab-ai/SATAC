"""Silent multi-threaded static preview server for apps/web/dist (safe under pythonw.exe)."""
from __future__ import annotations

import functools
import http.server
import sys
from pathlib import Path

DIST_DIR = Path(__file__).resolve().parent / "dist"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 4173


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return


def main() -> None:
    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    server.serve_forever()


if __name__ == "__main__":
    main()
