/*
   Which picture backend the page uses.

   WebGPU and WebGL both simulate the ink, and WebGL is the reference. The SVG backend costs less and needs neither,
   but it is a preview. "auto" takes the first the browser has: WebGPU, then WebGL on a real graphics card, then SVG,
   as in software the simulation would be a still picture that costs more than it shows.
   WebGPU compiles its shaders without stopping the page. WebGL took less time for each frame on the one card where
   both were measured (0.6 ms against 1.3 ms at high quality on a Radeon, December 2026).
*/

/** Browser renderers that draw WebGL2 on the processor: SwiftShader (Chrome's fallback), llvmpipe and softpipe (Mesa), and Apple's software renderer. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** Whether the WebGL renderer's name is one of the software ones. */
export function isSoftwareRenderer(name) {
  return SOFTWARE.test(String(name ?? ""));
}

/** Whether a WebGPU adapter is real hardware rather than the browser's software fallback. */
export function usableWebGpuAdapter(adapter) {
  if (!adapter) return false;
  const info = adapter.info ?? {};
  return !(info.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false);
}

/** The backend to use: "webgpu", "webgl" or "svg". `webgpu` and `webgl2` say what could be started. */
export function chooseRenderer(choice, { webgl2, webgpu = false, software = false }) {
  if (choice === "svg") {
    return "svg";
  }

  if (choice === "webgpu") {
    if (webgpu) return "webgpu";
    return webgl2 && !software ? "webgl" : "svg";
  }

  if (choice === "auto" && webgpu) {
    return "webgpu";
  }

  if (!webgl2) {
    return "svg";
  }

  return choice === "webgl" || !software ? "webgl" : "svg";
}

/** The renderer's name, from the extension browsers provide for it, or the generic answer. */
export function findRendererName(gl) {
  const info = gl.getExtension("WEBGL_debug_renderer_info");

  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
}
