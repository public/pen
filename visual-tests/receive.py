"""Saves captured pictures and blind-test votes sent by pages on the playground's own server."""

import http.server
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
PLAYGROUND = "http://localhost:4747"
LARGEST_BYTES = 20_000_000


class Receiver(http.server.BaseHTTPRequestHandler):
    def respond(self, status):
        self.send_response(status)
        self.send_header("Access-Control-Allow-Origin", PLAYGROUND)
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_OPTIONS(self):
        self.respond(200)

    def do_POST(self):
        picture = re.fullmatch(r"/rounds/([a-z0-9-]+)/([a-z0-9-]+)", self.path)
        votes = re.fullmatch(r"/votes/([a-z0-9-]+)", self.path)
        length = int(self.headers.get("Content-Length", 0))

        if self.headers.get("Origin") != PLAYGROUND or length > LARGEST_BYTES:
            self.respond(403)
            return

        if picture:
            target = HERE / "rounds" / picture[1] / f"{picture[2]}.jpg"
            target.parent.mkdir(parents=True, exist_ok=True)
        elif votes and (HERE / "blind" / votes[1]).is_dir():
            target = HERE / "blind" / votes[1] / "votes.json"
        else:
            self.respond(404)
            return

        target.write_bytes(self.rfile.read(length))
        self.respond(200)

    def log_message(self, *_):
        pass


http.server.HTTPServer(("127.0.0.1", 4748), Receiver).serve_forever()
