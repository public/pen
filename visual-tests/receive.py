"""Saves captured pictures, films, fitted settings and blind-test votes sent by pages on the playground's own server."""

import http.server
import pathlib
import re
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
# Long jobs run at 127.0.0.1, which keeps them away from the settings saved for localhost.
PLAYGROUNDS = ["http://localhost:4747", "http://127.0.0.1:4747"]
LARGEST_BYTES = 600_000_000


class Receiver(http.server.BaseHTTPRequestHandler):
    def respond(self, status):
        self.send_response(status)

        if self.headers.get("Origin") in PLAYGROUNDS:
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])

        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_OPTIONS(self):
        self.respond(200)

    def do_POST(self):
        picture = re.fullmatch(r"/rounds/([a-z0-9-]+)/([a-z0-9-]+)", self.path)
        clip = re.fullmatch(r"/clips/([a-z0-9-]+)/([a-z0-9-]+)", self.path)
        votes = re.fullmatch(r"/votes/([a-z0-9-]+)", self.path)
        fit = re.fullmatch(r"/fits/([a-z0-9-]+)", self.path)
        length = int(self.headers.get("Content-Length", 0))

        if self.headers.get("Origin") not in PLAYGROUNDS or length > LARGEST_BYTES:
            self.respond(403)
            return

        if clip:
            target = HERE / "rounds" / clip[1] / f"{clip[2]}.mp4"
            target.parent.mkdir(parents=True, exist_ok=True)
            encoded = subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-f", "mjpeg", "-framerate", "60", "-i", "-", "-c:v", "libx264", "-threads", "4"]
                + ["-crf", "14", "-vf", "scale=out_range=tv,format=yuv420p", "-movflags", "+faststart", target],
                input=self.rfile.read(length),
            )
            self.respond(200 if encoded.returncode == 0 else 500)
            return

        if picture:
            target = HERE / "rounds" / picture[1] / f"{picture[2]}.jpg"
            target.parent.mkdir(parents=True, exist_ok=True)
        elif fit:
            target = HERE / "fits" / f"{fit[1]}.json"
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
