/**
 * Runs sketches where they can do no harm. Each runs in a worker inside a sandboxed frame: the frame has an origin of its own, so a
 * sketch cannot see your drawings or this page, and its policy allows no network. A sketch that takes too long is stopped.
 */
import { loadTurtletoy, readImports } from "./sketch-imports.js";
import { AFTER_SKETCH, BEFORE_SKETCH, createSketchLanguage, WALK } from "./sketch-language.js";

const LONGEST_RUN_MS = 6000;

const FRAME = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:">
<script>
let worker = null;
addEventListener("message", ({ data, source }) => {
  if (source !== parent) return;
  worker?.terminate();
  worker = null;
  if (!data.code) return;
  const url = URL.createObjectURL(new Blob([data.code], { type: "text/javascript" }));
  const tell = (message) => { worker?.terminate(); worker = null; parent.postMessage({ id: data.id, ...message }, "*"); };
  worker = new Worker(url);
  worker.onmessage = ({ data: result }) => tell({ result });
  worker.onerror = (event) => { event.preventDefault(); tell({ problem: String(event.message), line: event.lineno }); };
  worker.addEventListener("error", () => URL.revokeObjectURL(url));
});
parent.postMessage({ ready: true }, "*");
</script>`;

/** The whole program of the worker, and on which of its lines the sketch starts. `turtletoy` is the text of that package, for a sketch that imports it. */
export function buildSketchProgram(code, options, turtletoy = null) {
  const { body } = readImports(code);
  const library = turtletoy === null ? "" : `{ const module = { exports: {} }; const exports = module.exports;\n${turtletoy}\nuseTurtletoy(module.exports); }\n`;
  const before = `${createSketchLanguage.toString()}\nconst { language, finish, useTurtletoy } = createSketchLanguage(${JSON.stringify(options)});\n${library}${BEFORE_SKETCH}`;

  return { program: `${before}${body}${turtletoy === null ? "" : WALK}${AFTER_SKETCH}\npostMessage(finish());`, firstLine: before.split("\n").length };
}

/** The text of what a sketch imports, or null. */
async function loadImports(code) {
  const { usesTurtletoy, unknown } = readImports(code);

  if (unknown) {
    throw new SketchProblem(`there is no "${unknown.name}" to import. A sketch can import only "turtletoy"`, unknown.line);
  }

  return usesTurtletoy ? loadTurtletoy().catch((error) => {
    throw new SketchProblem(`Turtletoy could not be loaded: ${error.message}`);
  }) : null;
}

/** On which line and column of the sketch each pen was taken up. Browsers write a stack each in their own way, but all end a place with :line:column. */
export function readPenCalls(calls, firstLine, lineCount) {
  return (Array.isArray(calls) ? calls : []).flatMap(({ pen, stack } = {}) => {
    for (const [, line, column] of String(stack).slice(0, 4000).matchAll(/:(\d+):(\d+)/g)) {
      const at = Number(line) - firstLine + 1;

      if (at >= 1 && at <= lineCount) {
        return [{ pen, line: at, column: Number(column) }];
      }
    }

    return [];
  });
}

export class SketchProblem extends Error {
  constructor(message, line = null) {
    super(message);
    this.line = line;
  }
}

export class SketchRunner {
  constructor(page = document) {
    this.page = page;
    this.frame = null;
    this.ready = null;
    this.running = null;
    this.runs = 0;
  }

  open() {
    if (this.ready) {
      return this.ready;
    }

    this.frame = this.page.createElement("iframe");
    this.frame.setAttribute("sandbox", "allow-scripts");
    this.frame.hidden = true;
    this.frame.title = "Runs sketches";
    this.frame.srcdoc = FRAME;

    this.ready = new Promise((resolve) => {
      this.page.defaultView.addEventListener("message", ({ data, source }) => {
        if (source !== this.frame.contentWindow) {
          return;
        }

        if (data?.ready) {
          resolve();
        } else if (this.running && data?.id === this.running.id) {
          this.running.finish(data);
        }
      });
    });
    this.page.body.append(this.frame);

    return this.ready;
  }

  /** Gives what the sketch drew, unchecked: put it through checkPlot. A newer run takes the place of one that is still going, which then gives null. */
  async run(code, options) {
    this.runs += 1;

    const id = this.runs;

    const [turtletoy] = await Promise.all([loadImports(code), this.open()]);

    if (id !== this.runs) {
      return null;
    }

    this.running?.stop();

    return new Promise((resolve, reject) => {
      const { program, firstLine } = buildSketchProgram(code, options, turtletoy);
      const lineCount = code.split("\n").length;
      const send = (message) => this.frame.contentWindow.postMessage(message, "*");
      const end = () => {
        clearTimeout(timer);
        this.running = null;
      };
      const timer = setTimeout(() => {
        end();
        send({ id });
        reject(new SketchProblem(`the sketch was stopped, as it ran for more than ${LONGEST_RUN_MS / 1000} seconds. Look for a loop that never ends`));
      }, LONGEST_RUN_MS);

      this.running = {
        id,
        stop() {
          end();
          resolve(null);
        },
        finish({ result, problem, line }) {
          end();

          if (problem === undefined) {
            resolve({ ...result, penCalls: readPenCalls(result?.penCalls, firstLine, lineCount) });
            return;
          }

          const at = line - firstLine + 1;

          reject(new SketchProblem(String(problem).replace(/^Uncaught (?:Error: )?/, "").slice(0, 400), at >= 1 && at <= lineCount ? at : null));
        },
      };
      send({ id, code: program });
    });
  }
}
