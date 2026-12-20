/** FNV-1a hash of a vertex + fragment GLSL pair, used to key translated WebGPU shaders. */
export function hashProgram(vertexSource, fragmentSource) {
  let hash = 2166136261;

  for (const text of [String(vertexSource), "\u0000", String(fragmentSource)]) {
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
  }

  return (hash >>> 0).toString(16);
}
