/*
   Which picture backend the page uses.

   WebGL simulates the ink and is the reference. The SVG backend costs less and needs no WebGL2, but it is a
   preview. "auto" takes WebGL when the card has it, and SVG when WebGL2 cannot be made or is only software,
   where the simulation would be a still picture that costs more than it shows.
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

/** The backend to use: "webgpu", "webgl" or "svg". Automatic keeps WebGL2/SVG; WebGPU is opt-in. */
export function chooseRenderer(choice, { webgl2, webgpu = false, software = false }) {
  if (choice === "svg") {
    return "svg";
  }

  if (choice === "webgpu") {
    if (webgpu) return "webgpu";
    return webgl2 && !software ? "webgl" : "svg";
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
