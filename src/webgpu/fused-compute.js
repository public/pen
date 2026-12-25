/**
 * Builds one compute shader that runs the shape relaxation and the ink step together.
 *
 * The render-pass shaders were translated separately into WGSL. Here their module-scope names are prefixed and
 * the two modules are joined: group 0 holds the shape pass's inputs, group 1 the step pass's inputs, and group 2
 * holds the outputs and a small bounds/tiling uniform. Each workgroup fills an 18x18 shared shape tile (the
 * 16x16 cell tile plus a one-cell halo), synchronises, then runs the step using the new shape in shared memory.
 * This removes the global shape write/read and one dispatch per step.
 */
function stripFragmentEntry(code) {
  const index = code.lastIndexOf("\n@fragment");
  return index >= 0 ? code.slice(0, index) : code;
}

function collectTopLevelNames(code) {
  const names = new Set();
  let depth = 0;

  for (const rawLine of code.split("\n")) {
    const line = rawLine.trim();
    if (depth === 0 && line && !line.startsWith("//")) {
      let match;
      if ((match = line.match(/^struct\s+([A-Za-z_][A-Za-z0-9_]*)/))) names.add(match[1]);
      if ((match = line.match(/^fn\s+([A-Za-z_][A-Za-z0-9_]*)/))) names.add(match[1]);
      if ((match = line.match(/^var(?:<[^>]+>)?\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/))) names.add(match[1]);
      if ((match = line.match(/^const\s+([A-Za-z_][A-Za-z0-9_]*)/))) names.add(match[1]);
    }
    for (const character of rawLine) {
      if (character === "{") depth += 1;
      else if (character === "}") depth = Math.max(0, depth - 1);
    }
  }

  return names;
}

function renameGlobals(code, names, prefix) {
  const renames = new Map();
  for (const name of names) renames.set(name, `${prefix}${name}`);
  return code.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (token) => renames.get(token) ?? token);
}

const FORMATS = new Set(["rgba32float", "rgba16float"]);
const EXPECTED_SHAPE_READS = 2; // the step shader reads shape at here and there (4-neighbour loop)

export function buildFusedCompute(shapeSpec, stepSpec, format, { guardShapeBounds = false } = {}) {
  if (!FORMATS.has(format)) throw new Error(`Unsupported fused compute format ${format}`);

  let shapeCode = stripFragmentEntry(shapeSpec.fragment.code);
  let stepCode = stripFragmentEntry(stepSpec.fragment.code);

  // The step reads the new shape from shared memory instead of the shape texture.
  let replaced = 0;
  stepCode = stepCode.replace(/textureLoad\(\s*u_shape\s*,\s*([A-Za-z_][A-Za-z0-9_]*)\s*,\s*0i\s*\)/g, (_match, coordinate) => {
    replaced += 1;
    return `fusedShapeAt(${coordinate})`;
  });
  if (replaced !== EXPECTED_SHAPE_READS) {
    throw new Error(`Fused compute expected ${EXPECTED_SHAPE_READS} step shape reads, found ${replaced}; check STEP_FRAGMENT's u_shape reads`);
  }
  if (/textureLoad\(\s*u_shape\b/.test(stepCode)) throw new Error("Fused compute left an unhandled shape read");

  const sharedTextures = ["u_water", "u_mobile", "u_dents", "u_keptHold"];
  const stepTextureInfo = new Map(stepSpec.fragment.textures.map((texture) => [texture.name, texture]));

  function removeDeclaration(code, binding, name) {
    const pattern = new RegExp(`@group\\(0\\) @binding\\(${binding}\\)\\s*\\n\\s*var\\s+${name}\\s*:[^;]+;\\s*`, "g");
    const next = code.replace(pattern, "");
    if (next === code) throw new Error(`Fused compute could not remove ${name}`);
    return next;
  }

  // The step's own shape texture and sampler are now unused. Shared inputs live in group 0 only, so the
  // combined shader stays under the common 16-sampler limit.
  const excluded = new Set(["u_shape", "u_shape_sampler"]);
  const unusedShape = stepTextureInfo.get("u_shape");
  if (unusedShape) {
    stepCode = removeDeclaration(stepCode, unusedShape.binding, "u_shape");
    stepCode = removeDeclaration(stepCode, unusedShape.samplerBinding, "u_shape_sampler");
  }
  for (const name of sharedTextures) {
    const info = stepTextureInfo.get(name);
    if (!info) continue;
    stepCode = removeDeclaration(stepCode, info.binding, name);
    stepCode = removeDeclaration(stepCode, info.samplerBinding, `${name}_sampler`);
    excluded.add(name);
    excluded.add(`${name}_sampler`);
  }

  const shapeNames = collectTopLevelNames(shapeCode);
  const stepNames = collectTopLevelNames(stepCode);
  shapeCode = renameGlobals(shapeCode, shapeNames, "sh_");
  stepCode = renameGlobals(stepCode, stepNames, "st_").replaceAll("@group(0)", "@group(1)");
  for (const name of sharedTextures) {
    stepCode = stepCode.replace(new RegExp(`\\b${name}_sampler\\b`, "g"), `sh_${name}_sampler`);
    stepCode = stepCode.replace(new RegExp(`\\b${name}\\b`, "g"), `sh_${name}`);
  }

  for (const required of ["sh_main_1", "sh_o_shape", "sh_u_shape", "sh_gl_FragCoord_1"]) {
    if (!new RegExp(`\\b${required}\\b`).test(shapeCode)) throw new Error(`Fused compute is missing ${required}`);
  }
  for (const required of ["st_main_1", "st_o_water", "st_o_suspended", "st_o_mobile", "st_o_fixed", "st_gl_FragCoord_1"]) {
    if (!new RegExp(`\\b${required}\\b`).test(stepCode)) throw new Error(`Fused compute is missing ${required}`);
  }

  const header = `
struct FusedComputeParams {
  bounds: vec4<i32>,
  tiling: vec4<i32>,
}

var<workgroup> fusedNewShape: array<vec4<f32>, 324>;
var<private> fusedTileOrigin: vec2<i32>;

@group(2) @binding(0) var fusedOutShape: texture_storage_2d<${format}, write>;
@group(2) @binding(1) var fusedOutWater: texture_storage_2d<${format}, write>;
@group(2) @binding(2) var fusedOutSuspended: texture_storage_2d<${format}, write>;
@group(2) @binding(3) var fusedOutMobile: texture_storage_2d<${format}, write>;
@group(2) @binding(4) var fusedOutFixed: texture_storage_2d<${format}, write>;
@group(2) @binding(5) var fusedWetNow: texture_2d<f32>;
@group(2) @binding(6) var fusedWetBefore: texture_2d<f32>;
@group(2) @binding(7) var<uniform> fusedParams: FusedComputeParams;

fn fusedShapeAt(cell: vec2<i32>) -> vec4<f32> {
  let local = cell - fusedTileOrigin + vec2<i32>(1, 1);
${guardShapeBounds ? `  if (local.x < 0 || local.y < 0 || local.x >= 18 || local.y >= 18) {
    return vec4<f32>(-999.0, 999.0, -999.0, 999.0);
  }
` : ""}  return fusedNewShape[local.y * 18 + local.x];
}
`;

  const entry = `
@compute @workgroup_size(16, 16)
fn main(
  @builtin(workgroup_id) workgroup: vec3<u32>,
  @builtin(local_invocation_id) local: vec3<u32>,
  @builtin(local_invocation_index) index: u32,
) {
  let tile = vec2<i32>(fusedParams.tiling.xy) + vec2<i32>(workgroup.xy);
  if (textureLoad(fusedWetNow, tile, 0).r + textureLoad(fusedWetBefore, tile, 0).r <= 0.0) {
    return;
  }

  let origin = tile * vec2<i32>(16, 16);
  fusedTileOrigin = origin;

  // Fill the 18x18 shape tile, cooperatively, from the previous shape texture.
  var slot: u32 = index;
  loop {
    if (slot >= 324u) {
      break;
    }
    let offset = vec2<i32>(i32(slot % 18u) - 1, i32(slot / 18u) - 1);
    let cell = origin + offset;
    let inside = cell.x >= fusedParams.bounds.x && cell.y >= fusedParams.bounds.y &&
      cell.x < fusedParams.bounds.x + fusedParams.bounds.z && cell.y < fusedParams.bounds.y + fusedParams.bounds.w;
    var compute = inside;
    if (compute) {
      let tileOfCell = cell / vec2<i32>(16, 16);
      compute = textureLoad(fusedWetNow, tileOfCell, 0).r + textureLoad(fusedWetBefore, tileOfCell, 0).r > 0.0;
    }

    var value: vec4<f32>;
    if (compute) {
      sh_gl_FragCoord_1 = vec4<f32>(f32(cell.x) + 0.5, f32(cell.y) + 0.5, 0.0, 1.0);
      sh_main_1();
      value = sh_o_shape;
    } else {
      let size = vec2<i32>(textureDimensions(sh_u_shape, 0));
      value = textureLoad(sh_u_shape, clamp(cell, vec2<i32>(0, 0), size - vec2<i32>(1, 1)), 0);
    }

    fusedNewShape[i32(slot)] = value;
    slot += 256u;
  }

  workgroupBarrier();

  let position = origin + vec2<i32>(local.xy);
  if (position.x < fusedParams.bounds.x || position.y < fusedParams.bounds.y ||
      position.x >= fusedParams.bounds.x + fusedParams.bounds.z || position.y >= fusedParams.bounds.y + fusedParams.bounds.w) {
    return;
  }

  st_gl_FragCoord_1 = vec4<f32>(f32(position.x) + 0.5, f32(position.y) + 0.5, 0.0, 1.0);
  st_main_1();

  let shapeIndex = (i32(local.y) + 1) * 18 + i32(local.x) + 1;
  textureStore(fusedOutShape, position, fusedNewShape[shapeIndex]);
  textureStore(fusedOutWater, position, st_o_water);
  textureStore(fusedOutSuspended, position, st_o_suspended);
  textureStore(fusedOutMobile, position, st_o_mobile);
  textureStore(fusedOutFixed, position, st_o_fixed);
}
`;

  return {
    code: `${header}\n${shapeCode}\n${stepCode}\n${entry}`,
    stepExcluded: excluded,
    group2Bindings: {
      outputs: [0, 1, 2, 3, 4],
      wetNow: 5,
      wetBefore: 6,
      params: 7,
    },
  };
}


function requireNames(code, names) {
  for (const name of names) {
    if (!new RegExp(`\\b${name}\\b`).test(code)) throw new Error(`Compute shader is missing ${name}`);
  }
}

const PARAMS_STRUCT = `
struct ComputeParams {
  bounds: vec4<i32>,
  tiling: vec4<i32>,
}
`;

/** Shape-only compute, for devices that cannot write five storage textures at once. */
export function buildSplitShapeCompute(shapeSpec, format) {
  if (!FORMATS.has(format)) throw new Error(`Unsupported compute format ${format}`);
  let shapeCode = stripFragmentEntry(shapeSpec.fragment.code);
  shapeCode = renameGlobals(shapeCode, collectTopLevelNames(shapeCode), "sh_");
  requireNames(shapeCode, ["sh_main_1", "sh_o_shape", "sh_gl_FragCoord_1"]);

  const header = `${PARAMS_STRUCT}
@group(1) @binding(0) var outShape: texture_storage_2d<${format}, write>;
@group(1) @binding(1) var wetNow: texture_2d<f32>;
@group(1) @binding(2) var wetBefore: texture_2d<f32>;
@group(1) @binding(3) var<uniform> computeParams: ComputeParams;
`;
  const entry = `
@compute @workgroup_size(16, 16)
fn main(@builtin(workgroup_id) workgroup: vec3<u32>, @builtin(local_invocation_id) local: vec3<u32>) {
  let tile = vec2<i32>(computeParams.tiling.xy) + vec2<i32>(workgroup.xy);
  if (textureLoad(wetNow, tile, 0).r + textureLoad(wetBefore, tile, 0).r <= 0.0) {
    return;
  }
  let position = tile * vec2<i32>(16, 16) + vec2<i32>(local.xy);
  if (position.x < computeParams.bounds.x || position.y < computeParams.bounds.y ||
      position.x >= computeParams.bounds.x + computeParams.bounds.z || position.y >= computeParams.bounds.y + computeParams.bounds.w) {
    return;
  }
  sh_gl_FragCoord_1 = vec4<f32>(f32(position.x) + 0.5, f32(position.y) + 0.5, 0.0, 1.0);
  sh_main_1();
  textureStore(outShape, position, sh_o_shape);
}
`;
  return { code: `${header}
${shapeCode}
${entry}` };
}

/** Step-only compute, writing the four state textures (at most four storage textures, for mobile limits). */
export function buildSplitStepCompute(stepSpec, format) {
  if (!FORMATS.has(format)) throw new Error(`Unsupported compute format ${format}`);
  let stepCode = stripFragmentEntry(stepSpec.fragment.code);
  stepCode = renameGlobals(stepCode, collectTopLevelNames(stepCode), "st_");
  requireNames(stepCode, ["st_main_1", "st_gl_FragCoord_1", "st_o_water", "st_o_suspended", "st_o_mobile", "st_o_fixed"]);

  const header = `${PARAMS_STRUCT}
@group(1) @binding(0) var outWater: texture_storage_2d<${format}, write>;
@group(1) @binding(1) var outSuspended: texture_storage_2d<${format}, write>;
@group(1) @binding(2) var outMobile: texture_storage_2d<${format}, write>;
@group(1) @binding(3) var outFixed: texture_storage_2d<${format}, write>;
@group(1) @binding(4) var wetNow: texture_2d<f32>;
@group(1) @binding(5) var wetBefore: texture_2d<f32>;
@group(1) @binding(6) var<uniform> computeParams: ComputeParams;
`;
  const entry = `
@compute @workgroup_size(16, 16)
fn main(@builtin(workgroup_id) workgroup: vec3<u32>, @builtin(local_invocation_id) local: vec3<u32>) {
  let tile = vec2<i32>(computeParams.tiling.xy) + vec2<i32>(workgroup.xy);
  if (textureLoad(wetNow, tile, 0).r + textureLoad(wetBefore, tile, 0).r <= 0.0) {
    return;
  }
  let position = tile * vec2<i32>(16, 16) + vec2<i32>(local.xy);
  if (position.x < computeParams.bounds.x || position.y < computeParams.bounds.y ||
      position.x >= computeParams.bounds.x + computeParams.bounds.z || position.y >= computeParams.bounds.y + computeParams.bounds.w) {
    return;
  }
  st_gl_FragCoord_1 = vec4<f32>(f32(position.x) + 0.5, f32(position.y) + 0.5, 0.0, 1.0);
  st_main_1();
  textureStore(outWater, position, st_o_water);
  textureStore(outSuspended, position, st_o_suspended);
  textureStore(outMobile, position, st_o_mobile);
  textureStore(outFixed, position, st_o_fixed);
}
`;
  return { code: `${header}
${stepCode}
${entry}` };
}
