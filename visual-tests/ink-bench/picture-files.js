import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import path from "node:path";

function startEncoder(size, args, target) {
  const input = ["-f", "rawvideo", "-pix_fmt", "rgba", "-video_size", size, "-framerate", "60", "-i", "pipe:0"];
  const encoder = spawn("ffmpeg", ["-v", "error", "-y", ...input, ...args, target], { stdio: ["pipe", "ignore", "inherit"] });
  const finished = new Promise((resolve, reject) => {
    encoder.once("error", reject);
    encoder.once("close", (code) => (code === 0 ? resolve(target) : reject(new Error(`ffmpeg could not save ${target}`))));
  });

  // Seen when the file is finished. A broken pipe says less than ffmpeg itself.
  finished.catch(() => {});
  encoder.stdin.on("error", () => {});

  return { stdin: encoder.stdin, finished };
}

const FILM = [
  ...["-c:v", "libx264", "-threads", "4", "-crf", "14", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"],
  ...["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-movflags", "+faststart"],
];

/** Saves uncompressed pictures as they arrive: films as MP4 at 60 frames a second, and stills as PNG. */
export class PictureFiles {
  constructor(folder, label) {
    this.folder = folder;
    this.label = label;
    this.films = new Map();
    this.saved = [];
  }

  async addFrame(name, size, pixels) {
    let film = this.films.get(name);

    if (!film) {
      await mkdir(this.folder, { recursive: true });
      film = startEncoder(size, FILM, path.join(this.folder, `${name}-${this.label}.mp4`));
      this.films.set(name, film);
    }

    if (!film.stdin.write(pixels)) {
      await Promise.race([once(film.stdin, "drain"), film.finished]);
    }
  }

  async saveStill(name, size, time, pixels) {
    await mkdir(this.folder, { recursive: true });

    const still = startEncoder(size, ["-frames:v", "1"], path.join(this.folder, `${name}-${this.label}-${time}s.png`));

    still.stdin.end(pixels);
    this.saved.push(await still.finished);
  }

  async finish() {
    for (const { stdin, finished } of this.films.values()) {
      stdin.end();
      this.saved.push(await finished);
    }

    return this.saved;
  }
}
