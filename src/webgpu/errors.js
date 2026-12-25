/** Helpers for catching WebGPU shader and pipeline errors that WebGPU reports asynchronously. */

const PIPELINE_QUEUES = new WeakMap();

async function createOnePipeline(device, descriptor, kind) {
  const createAsync = kind === "compute"
    ? device.createComputePipelineAsync?.bind(device)
    : device.createRenderPipelineAsync?.bind(device);
  const createSync = kind === "compute"
    ? device.createComputePipeline?.bind(device)
    : device.createRenderPipeline?.bind(device);
  const track = typeof device.pushErrorScope === "function" && typeof device.popErrorScope === "function";
  if (track) device.pushErrorScope("validation");
  let pipeline;
  try {
    if (createAsync) pipeline = await createAsync(descriptor);
    else if (createSync) pipeline = createSync(descriptor);
    else throw new Error(`WebGPU device cannot create ${kind} pipelines`);
  } catch (error) {
    if (track) {
      try { await device.popErrorScope(); } catch {
        // Keep the pipeline error as the reason for failure.
      }
    }
    throw error;
  }
  if (track) {
    const validationError = await device.popErrorScope();
    if (validationError) throw validationError;
  }
  return pipeline;
}

/** Creates a pipeline asynchronously and rejects if validation reports an error. */
export function createPipelineChecked(device, descriptor, kind = "compute") {
  // Error scopes are a stack; serialize async pipeline creation so their scopes cannot interleave.
  const previous = PIPELINE_QUEUES.get(device) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(() => createOnePipeline(device, descriptor, kind));
  PIPELINE_QUEUES.set(device, run.catch(() => {}));
  return run;
}

/** Returns compilation error messages for a shader module, or [] when the browser cannot report them. */
export async function shaderCompilationErrors(module, label = "shader") {
  if (!module || typeof module.getCompilationInfo !== "function") return [];
  try {
    const info = await module.getCompilationInfo();
    return (info?.messages ?? [])
      .filter((message) => message.type === "error")
      .map((message) => `${label}:${message.lineNum}:${message.linePos} ${message.message}`);
  } catch {
    return [];
  }
}

/**
 * Listens for uncaptured WebGPU validation errors. Each distinct message is warned once, and the caller is
 * told at most once per page so the problem banner does not repeat.
 */
export function installUncapturedErrorHandler(device, { warn = console.warn, showProblem } = {}) {
  if (!device || typeof device.addEventListener !== "function") return () => {};
  const seen = new Set();
  let shown = false;
  const listener = (event) => {
    const error = event?.error ?? event;
    const message = String(error?.message ?? error ?? "WebGPU error");
    if (seen.has(message)) return;
    seen.add(message);
    warn(`WebGPU error: ${message}`, error);
    if (!shown) {
      shown = true;
      showProblem?.("WebGPU reported a graphics error. Reload the page, or choose WebGL2 if it keeps happening.");
    }
  };
  device.addEventListener("uncapturederror", listener);
  return () => device.removeEventListener?.("uncapturederror", listener);
}
