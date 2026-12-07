import { createProgram, createTarget, createTexture, deleteTarget, setUniforms } from "./gl.js";
import { FINE_FIBRES, LAID_LINES, NOISE } from "./paper-fibres.js";
import { LIQUID_SURFACE_LEVEL, SURFACE_TILE_MM, WET_PATCH_LEVEL } from "./paper-surface.js";
import { ReflectedRoom, SHARPEST_ROUGHNESS } from "./reflected-room.js";

/** Rows of tiles, in mm from the middle of the sheet. */
const TILES_VERTEX = `#version 300 es
layout(location = 0) in vec4 a_tiles;
uniform vec2 u_viewCentre;
uniform vec2 u_viewSize;

void main() {
  vec2 point = vec2((gl_VertexID & 1) == 0 ? a_tiles.x : a_tiles.y, (gl_VertexID & 2) == 0 ? a_tiles.z : a_tiles.w);
  gl_Position = vec4((point - u_viewCentre) / u_viewSize * 2.0, 0.0, 1.0);
}`;

/** Paper without ink nearby gives the same picture with most of the work left out. */
function writeSceneFragment(inked) {
  return `#version 300 es
precision highp float;
const bool INKED = ${inked};
out vec4 o_color;

uniform vec2 u_viewCentre;
uniform vec2 u_viewSize;
uniform float u_pixelSize;
uniform vec2 u_canvasSize;

uniform sampler2D u_transmission;
uniform sampler2D u_surface;
uniform sampler2D u_extent;
uniform sampler2D u_paper;
uniform vec2 u_page;
uniform float u_fade;
uniform sampler2D u_paperSurface;
uniform float u_laidRelief;
uniform float u_bumpiness;
uniform float u_heightSpread;
uniform float u_fineHeight;
uniform float u_evenedWidth;
uniform float u_mottle;
uniform float u_deepestDent;
uniform float u_lightThrough;
uniform float u_edgeRoughness;
uniform float u_wicking;
uniform float u_rim;
uniform float u_feathering;

uniform vec3 u_paperColor;
uniform float u_scatterLength;
uniform float u_gloss;
uniform int u_scatterTaps;
uniform int u_ruling;
uniform vec3 u_sheenColor;
uniform float u_sheen;
uniform float u_opacity;
uniform vec3 u_pigmentColor;
uniform float u_shimmer;

uniform vec3 u_lightDirection;
uniform vec3 u_lightColor;
uniform float u_lightSize;
uniform float u_fill;
uniform int u_room;
uniform samplerCube u_reflectedRoom;
uniform float u_backlight;

// 0: ink and paper together. Over a web page: 1 is what the ink lets through, 2 is the light it reflects.
uniform int u_layer;


// Under a water surface, 47% of the light coming back up from the paper is turned down again and crosses
// the dye on a long slanting path. Dried ink has no such surface, only the fibres' own.
const float WET_INTERNAL_REFLECTION = 0.47;
const float DRY_INTERNAL_REFLECTION = 0.25;
const float TRAPPED_PATH = 3.5;

// Ink colours are chosen for how they look dry. This much more dye gives that colour.
const float DRY_COLOR_DYE = 1.33;
const float WATER_REFRACTION = 1.33;
const float WATER_REFLECTANCE = 0.02;
const float LIGHT_DISTANCE_MM = 800.0;
const float BULGE_MM = 0.2;
const float FILM_THICKNESS_MM = 0.055;
const float CONTACT_SLOPE = 1.0;
const float RIPPLE_SLOPE = 0.17;

// About half the light comes back from the first fibres it meets; the rest spreads through the sheet.
const float SPREADING_SHARE = 0.5;
const float FLUORESCENT_YIELD = 0.95;
const float NEAREST_SHADOW_MM = 0.0465;
const vec3 VIEW = vec3(0.0, 0.0, 1.0);

${NOISE}
${FINE_FIBRES}
${LAID_LINES}

// What a surface reflects of the room apart from the light itself.
vec3 roomLight(vec3 direction) {
  return mix(vec3(0.10, 0.075, 0.06), vec3(0.46, 0.47, 0.50), smoothstep(-0.5, 1.0, direction.z)) * u_fill;
}

vec3 fresnel(vec3 reflectance, float cosine) {
  return reflectance + (1.0 - reflectance) * pow(clamp(1.0 - cosine, 0.0, 1.0), 5.0);
}

// GGX microfacet reflection of the light, in the same units as diffuse (albedo times light). A larger
// light widens the highlight and dims it, so the energy reflected stays the same.
vec3 reflectLight(vec3 normal, vec3 lightDirection, float roughness, vec3 reflectance) {
  vec3 halfway = normalize(VIEW + lightDirection);
  float facingLight = max(dot(normal, lightDirection), 0.0);
  float facingView = max(dot(normal, VIEW), 1e-3);
  float facingHalf = max(dot(normal, halfway), 0.0);
  float spread = roughness * roughness + pow(u_lightSize * 0.3, 2.0);
  float lobe = facingHalf * facingHalf * (spread - 1.0) + 1.0;
  float distribution = spread / (lobe * lobe);
  float visibility = 0.5 / max(mix(2.0 * facingLight * facingView, facingLight + facingView, sqrt(spread)), 1e-3);

  return fresnel(reflectance, dot(VIEW, halfway)) * distribution * visibility * facingLight;
}

struct Shine {
  // The share of light that bounces off and never reaches the dye.
  vec3 mirrored;
  vec3 light;
};

// Smooth surfaces mirror the room, window included. On rough ones its shape is lost, and the single light is more
// accurate when it is low.
Shine surfaceShine(vec2 slope, vec2 point, vec3 lightDirection, float roughness, vec3 base, float softShare, vec3 sun, float shadow) {
  vec3 normal = normalize(vec3(-slope, 1.0));
  vec3 bounce = reflect(-VIEW, normal);
  vec3 mirrored = fresnel(base, max(dot(normal, VIEW), 0.0));
  vec3 shine = roomLight(bounce) * mirrored * softShare + sun * reflectLight(normal, lightDirection, roughness, base);
  float mirrors = u_room > 0 ? smoothstep(0.45, 0.25, roughness) : 0.0;

  if (mirrors > 0.0) {
    vec3 seen = normalize(bounce * LIGHT_DISTANCE_MM + vec3(point, 0.0));
    float level = log2(max(roughness / ${SHARPEST_ROUGHNESS}, 1.0));
    shine = mix(shine, textureLod(u_reflectedRoom, seen, level).rgb * mirrored * shadow, mirrors);
  }

  return Shine(mirrored, shine);
}

// Light that goes through the dye into the paper and comes back out, from 0 with air above the dye to 1 with liquid.
vec3 throughDye(vec3 paper, vec3 ink, vec3 entering, float slantedPath, float submerged) {
  float turnedBack = mix(DRY_INTERNAL_REFLECTION, WET_INTERNAL_REFLECTION, submerged);
  vec3 trapped = pow(max(ink * entering, 1e-5), vec3(0.5 * DRY_COLOR_DYE * mix(2.0, TRAPPED_PATH, submerged)));
  vec3 bothWays = pow(max(ink, 1e-5), vec3(DRY_COLOR_DYE)) * pow(max(entering, 1e-5), vec3(DRY_COLOR_DYE * mix(1.0, slantedPath, submerged)));

  return paper * bothWays * (1.0 - turnedBack * paper) / (1.0 - turnedBack * paper * trapped);
}

float rulingLines(vec2 p, float pixelSize) {
  float halfWidth = 0.07;
  float blur = max(pixelSize, 0.04);
  float strength = min(1.0, halfWidth * 2.0 / blur);

  if (u_ruling == 1) {
    float line = abs(mod(p.y + 3.5, 7.0) - 3.5);
    return smoothstep(halfWidth + blur, halfWidth - blur * 0.2, line) * strength * 0.5;
  }

  if (u_ruling == 2) {
    vec2 cell = mod(p + 2.5, 5.0) - 2.5;
    return smoothstep(0.17 + blur, 0.17 - blur * 0.3, length(cell)) * 0.6;
  }

  if (u_ruling == 3) {
    vec2 line = abs(mod(p + 2.5, 5.0) - 2.5);
    float nearest = min(line.x, line.y);
    return smoothstep(halfWidth + blur, halfWidth - blur * 0.2, nearest) * strength * 0.4;
  }

  return 0.0;
}

// Cubic B-spline filtering in four reads. Hides the square ink cells when the camera is close.
vec4 smoothSample(sampler2D image, vec2 uv, int level) {
  vec2 size = vec2(textureSize(image, level));
  float lod = float(level);
  vec2 position = uv * size - 0.5;
  vec2 f = fract(position);
  vec2 cell = floor(position) + 0.5;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 low = w0 + w1;
  vec2 high = w2 + w3;
  vec2 from = (cell - 1.0 + w1 / low) / size;
  vec2 to = (cell + 1.0 + w3 / high) / size;

  return low.y * (low.x * textureLod(image, from, lod) + high.x * textureLod(image, vec2(to.x, from.y), lod)) +
    high.y * (low.x * textureLod(image, vec2(from.x, to.y), lod) + high.x * textureLod(image, to, lod));
}

// Liquid clings to the fibres that stand up through it, which leaves its surface gently dimpled.
float ripples(vec2 p) {
  vec2 bend = vec2(valueNoise(p * 1.9 + 7.0), valueNoise(p * 1.9 + 61.0)) * 2.0;
  float first = valueNoise(vec2(dot(p, vec2(0.88, 0.47)) * 3.5, dot(p, vec2(-0.47, 0.88)) * 7.0) + bend);
  float second = valueNoise(vec2(dot(p, vec2(-0.31, 0.95)) * 4.0, dot(p, vec2(0.95, 0.31)) * 8.0) + bend.yx + 31.0);
  return (first + second) * 0.14;
}

float dampShare(vec2 uv, int level) {
  return smoothSample(u_surface, uv, level).a;
}

// Height in mm, slope both ways and slope squared, averaged over a width in mm.
vec4 paperSurface(vec2 point, float width) {
  vec2 corner = point + 0.5 * u_page;
  float level = log2(max(width * float(textureSize(u_paperSurface, 0).x) / ${SURFACE_TILE_MM}, 1.0));
  vec4 bumps = textureLod(u_paperSurface, corner / ${SURFACE_TILE_MM}, level);

  if (u_laidRelief > 0.0) {
    float step = max(width, 0.04) * 0.5;
    bumps.x += (laidLines(corner) - 0.37) * u_laidRelief;
    bumps.yz += vec2(
      laidLines(corner + vec2(step, 0.0)) - laidLines(corner - vec2(step, 0.0)),
      laidLines(corner + vec2(0.0, step)) - laidLines(corner - vec2(0.0, step))
    ) / (2.0 * step) * u_laidRelief * exp(-width * width * 4.0);
  }

  return bumps;
}

/**
 * Where the surface of the liquid stands against the average height of the paper, in mm. A thin film fills the hollows first.
 * Solves for the level at which the hollows of a normally spread surface hold this much, to about 1% of the spread.
 */
float liquidLevel(float depth) {
  float sharpness = 1.737 / u_heightSpread;

  return log(max(exp(min(depth * sharpness, 40.0)) - 1.0, 1e-9)) / sharpness;
}

// Height and slope of the paper without its small bumps. Surface tension carries liquid across those.
vec3 bridgedSurface(vec2 point, int level) {
  vec2 corner = point + 0.5 * u_page;
  vec3 bumps = smoothSample(u_paperSurface, corner / ${SURFACE_TILE_MM}, level).xyz;

  if (u_laidRelief > 0.0) {
    bumps.x += (laidLines(corner) - 0.37) * u_laidRelief;
  }

  return bumps;
}

float paperHeight(vec2 point) {
  if (!INKED) {
    return paperSurface(point, max(u_pixelSize, 0.02)).x;
  }

  float dent = textureLod(u_extent, point / u_page + 0.5, 0.0).a * (1.0 - u_fade);
  return paperSurface(point, max(u_pixelSize, 0.02)).x * (1.0 - 0.6 * dent) - dent * u_deepestDent;
}

vec2 dentSlope(vec2 uv, float reach, float level) {
  if (!INKED) {
    return vec2(0.0);
  }

  vec2 offset = vec2(reach) / u_page;
  return vec2(
    textureLod(u_extent, uv - vec2(offset.x, 0.0), level).a - textureLod(u_extent, uv + vec2(offset.x, 0.0), level).a,
    textureLod(u_extent, uv - vec2(0.0, offset.y), level).a - textureLod(u_extent, uv + vec2(0.0, offset.y), level).a
  ) / (2.0 * reach);
}

// Bumps and grooves in the paper block low light. Walks a short way towards the light looking for a higher one.
// Returns how much light arrives: x where it lands, y once it has spread inside the sheet.
vec2 reliefShadow(vec2 point, vec3 lightDirection) {
  float across = length(lightDirection.xy);
  float rise = lightDirection.z / max(across, 1e-3);

  if (rise > 1.0) {
    return vec2(1.0);
  }

  vec2 along = lightDirection.xy / across;
  float here = paperHeight(point);
  float blocked = -1.0;

  for (int step = 1; step <= 7; step++) {
    float distance = NEAREST_SHADOW_MM * pow(1.55, float(step - 1));
    float there = paperHeight(point + along * distance);
    blocked = max(blocked, there - here - distance * rise);
  }

  float soften = u_scatterLength * max(rise, 0.1);
  // Flat paper is never in its own shadow, however far light spreads inside it.
  float clear = -NEAREST_SHADOW_MM * rise;
  float lowEnough = smoothstep(1.0, 0.8, rise);

  return 1.0 - 0.65 * lowEnough * vec2(
    smoothstep(max(-0.005, clear), 0.012 + 0.05 * u_lightSize, blocked),
    smoothstep(max(-0.005 - soften, clear), 0.012 + 0.05 * u_lightSize + soften, blocked)
  );
}

// Fluorescent dye soaks up blue and ultraviolet and gives it back as its own colour, so it can be
// brighter than the paper. Other ink mixed in or underneath still absorbs some of that light.
vec3 fluoresce(vec3 ink) {
  return ink * dot(1.0 - ink, vec3(0.1, 0.35, 0.55));
}

vec3 encode(vec3 color) {
  return mix(color * 12.92, 1.055 * pow(max(color, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
}

vec3 toDisplay(vec3 color);

// Returns the colour to show, already encoded for the display.
vec3 shadePaper(vec2 point) {
  float detail = smoothstep(0.05, 0.015, u_pixelSize);
  float fineHeight = 0.5;

  if (detail > 0.0 && (INKED || u_backlight > 0.0)) {
    fineHeight = fineFibres(point);
  }

  vec2 uv = point / u_page + 0.5;
  float cellSize = u_page.x / float(textureSize(u_transmission, 0).x);
  float baseLevel = max(0.0, log2(u_pixelSize / cellSize));
  float closeUp = smoothstep(1.0, 0.6, u_pixelSize / cellSize);

  vec4 transmission = vec4(1.0, 1.0, 1.0, 0.0);
  vec4 surface = vec4(0.0);
  vec4 extent = vec4(0.0);

  if (INKED) {
    transmission = textureLod(u_transmission, uv, baseLevel);
    surface = textureLod(u_surface, uv, baseLevel);
    extent = textureLod(u_extent, uv, baseLevel);
  }

  float sharp = extent.r;

  if (INKED && closeUp > 0.0) {
    transmission = mix(transmission, smoothSample(u_transmission, uv, 0), closeUp);
    surface = mix(surface, smoothSample(u_surface, uv, 0), closeUp);
    extent = mix(extent, smoothSample(u_extent, uv, 0), closeUp);

    // Close up, the blurred share of ink in each cell is cut at one half to give a sharp edge between
    // cells. Fibres push the cut in or out a little, as they do to real ink.
    float inked = extent.r;
    float halfWidth = clamp(u_pixelSize / cellSize * 0.4 + u_feathering * 0.4, 0.03, 0.5);
    float nearEdge = 4.0 * inked * (1.0 - inked);
    float cut = inked + (fineHeight - 0.5) * (u_edgeRoughness + u_wicking * nearEdge) * detail;
    sharp = mix(inked, smoothstep(0.5 - halfWidth, 0.5 + halfWidth, cut), closeUp);
    vec3 fullInk = clamp(1.0 - (1.0 - transmission.rgb) / max(inked, 0.03), 0.0, 1.0);

    // The coffee ring is a hairline, thinner than a cell. Fibres also take up dye unevenly.
    float rim = exp(-pow((cut - 0.68) / 0.16, 2.0)) * u_rim;
    float uptake = (fineHeight - 0.5) * 0.35 * detail;
    fullInk = pow(max(fullInk, 1e-3), vec3(1.0 + (rim + uptake) * closeUp));

    transmission.rgb = mix(vec3(1.0), fullInk, sharp);
    transmission.a *= sharp / max(inked, 0.2);
  }

  transmission = mix(transmission, vec4(1.0, 1.0, 1.0, 0.0), u_fade);
  surface.z *= 1.0 - u_fade;

  // Ink runs off the high points of the paper and collects in the hollows.
  vec4 bumps = paperSurface(point, u_pixelSize * 0.7);
  float hollow = -bumps.x * 22.0;

  if (INKED) {
    transmission.rgb = pow(max(transmission.rgb, 1e-3), vec3(clamp(1.0 + hollow, 0.35, 1.8)));
  }

  float film = transmission.a;
  float damp = extent.g * (1.0 - u_fade);
  float dent = extent.a * (1.0 - u_fade);
  float wet = 0.0;

  if (INKED) {
    // Surface tension holds a drying line at its outline and evens out the liquid inside, so it dries along the line and not from the edges in.
    int level = int(round(max(baseLevel, log2(u_evenedWidth / cellSize))));
    float held = smoothSample(u_transmission, uv, level).a / max(dampShare(uv, level), 0.2) * sharp * (1.0 - u_fade);
    float covered = liquidLevel(held * FILM_THICKNESS_MM) - u_fineHeight - bridgedSurface(point, ${WET_PATCH_LEVEL}).x * (1.0 - 0.6 * dent);
    float border = max(u_heightSpread, fwidth(covered));
    wet = smoothstep(-border, border, covered);
  }

  vec3 ink = transmission.rgb;

  // Light enters the paper in one place and leaves in another. Measured paper spreads it as
  // exp(-r/d)/r, which is sampled exactly by r = -d ln(1 - u). Farther samples read blurrier
  // copies, so a few of them cover the whole ring without leaving ghost outlines.
  vec3 entering = ink;
  float formation = texture(u_paper, uv).a;

  if ((INKED || u_backlight > 0.0) && u_scatterTaps > 0 && u_scatterLength > u_pixelSize * 0.35) {
    vec3 total = vec3(0.0);
    float density = 0.0;
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;

    for (int tap = 0; tap < u_scatterTaps; tap++) {
      float u = (float(tap) + 0.5) / float(u_scatterTaps);
      float radius = -u_scatterLength * log(1.0 - u);
      float angle = float(tap) * 2.399963 + turn;
      float level = max(baseLevel, log2(max(radius * 0.9 / cellSize, 1.0)));
      vec2 offset = vec2(cos(angle), sin(angle)) * radius / u_page;
      total += textureLod(u_transmission, uv + offset, level).rgb;
      density += u_backlight > 0.0 ? texture(u_paper, uv + offset).a : 0.0;
    }

    formation = mix(formation, density / float(u_scatterTaps), 0.5);

    entering = mix(ink, mix(total / float(u_scatterTaps), vec3(1.0), u_fade), SPREADING_SHARE);
  }

  vec3 paper = u_paperColor * mix(vec3(1.0), vec3(0.62, 0.72, 0.86), rulingLines(point, u_pixelSize));
  // Pulp lies unevenly in a sheet, and less light comes back where it is thin.
  // Only patches up to about 2 mm were measured, so wider ones are left out.
  // In the scans the small patches are as strong as the wide ones, so they count for more here than they do in the pulp.
  float smallPatches = smoothSample(u_paper, uv, int(round(max(baseLevel, log2(0.13 / cellSize))))).a;
  float middlePatches = smoothSample(u_paper, uv, int(round(max(baseLevel, log2(0.4 / cellSize))))).a;
  float widePatches = smoothSample(u_paper, uv, int(round(log2(1.2 / cellSize)))).a;
  paper *= 1.0 + ((smallPatches - middlePatches) * 2.2 + (middlePatches - widePatches)) * u_mottle;
  paper = pow(paper, vec3(1.0 + damp * 0.5 + dent * 0.3));

  // A web page brings its own colour, so treat it as plain white and let the browser multiply.
  if (u_layer > 0) {
    paper = vec3(1.0);
  }

  // The window is close enough that the near side of the sheet is a little brighter.
  vec3 toLight = u_lightDirection * LIGHT_DISTANCE_MM - vec3(point, 0.0);
  float falloff = LIGHT_DISTANCE_MM * LIGHT_DISTANCE_MM / dot(toLight, toLight);
  vec3 lightDirection = normalize(toLight);

  // Low light crosses the liquid at a slant, though never more than 49 degrees from straight down.
  float direct = u_lightColor.g * lightDirection.z;
  float directShare = direct / max(direct + 0.405 * u_fill, 1e-4);
  float bentCosine = sqrt(1.0 - (1.0 - lightDirection.z * lightDirection.z) / (WATER_REFRACTION * WATER_REFRACTION));
  float slantedPath = mix(1.2, 1.0 / bentCosine, directShare);

  // A half-dry spot is part wet and part dry. Shading one surface that is something in between draws a line around every wet patch.
  vec3 reflectance = vec3(0.0);

  if (wet < 1.0) {
    // Damp paper still has liquid between its fibres, so the surface goes gradually.
    reflectance += (1.0 - wet) * throughDye(paper, ink, entering, slantedPath, smoothstep(0.1, 0.8, damp));
  }

  if (wet > 0.0) {
    reflectance += wet * throughDye(paper, ink, entering, slantedPath, 1.0);
  }

  // Pigment sends light back itself, so it hides what is under it.
  float opaqueShare = clamp(surface.y / max(extent.r, 0.05), 0.0, 1.0);
  float hiding = u_opacity * sharp * opaqueShare * (1.0 - u_fade);
  reflectance *= 1.0 - hiding;
  vec3 pigment = u_pigmentColor * hiding;

  // The dye is lit as part of the paper under the liquid, so diffuse light follows the paper's slope.
  // Water fills in around the fibres and softens that relief.
  // Where a nib has pressed, the grain is flattened into a groove, and the sheet around it sags a little.
  vec2 groove = dentSlope(uv, max(cellSize, u_pixelSize), baseLevel) * 0.8 + dentSlope(uv, 0.3, max(baseLevel, 3.0)) * 0.35;
  vec2 paperSlope = bumps.yz * (1.0 - 0.6 * dent) + groove * u_deepestDent * (1.0 - u_fade);
  float showing = exp(-film * FILM_THICKNESS_MM / (u_bumpiness + 0.004));
  float filled = wet * (1.0 - showing);
  vec3 paperNormal = normalize(vec3(-paperSlope * (1.0 - 0.5 * filled), 1.0));
  vec2 shadows = mix(reliefShadow(point, lightDirection), vec2(1.0), 0.5 * filled);
  float shadow = shadows.x;
  vec3 light = vec3(max(dot(paperNormal, lightDirection), 0.0) * shadow);

  // Light spreading inside the sheet also evens out the shading of grain and grooves. Red travels
  // farthest because paper absorbs blue most.
  if (u_scatterLength > 0.0) {
    vec3 reach = u_scatterLength * vec3(1.35, 1.0, 0.75);
    vec3 spreadLight;

    for (int channel = 0; channel < 3; channel++) {
      float level = max(baseLevel, log2(max(reach[channel] * 2.5 / cellSize, 1.0)));
      vec2 grain = paperSurface(point, max(u_pixelSize, reach[channel] * 2.5)).yz * (1.0 - 0.6 * dent);
      vec2 sunk = dentSlope(uv, max(cellSize, reach[channel] * 1.5), level) * 1.1 * u_deepestDent * (1.0 - u_fade);
      vec3 evened = normalize(vec3(-(grain + sunk) * (1.0 - 0.5 * filled), 1.0));
      spreadLight[channel] = max(dot(evened, lightDirection), 0.0) * shadows.y;
    }

    light = mix(light, spreadLight, SPREADING_SHARE);
  }

  // Low light partly bounces off the liquid and never reaches the dye.
  light *= falloff * (1.0 - fresnel(vec3(WATER_REFLECTANCE), lightDirection.z) * wet);

  // Only reflections follow the surface of the liquid. A deep film is smooth, bending down at its
  // edge; a thin one still shows the paper's bumps.
  // A coating fills the grain, so glossy paper reflects from a flatter surface than it is lit on.
  vec2 drySlope = paperSlope * (1.0 - 0.6 * u_gloss) * showing;
  vec2 wetSlope = INKED && wet > 0.0 ? bridgedSurface(point, ${LIQUID_SURFACE_LEVEL}).yz * (1.0 - 0.6 * dent) * showing : vec2(0.0);

  if (INKED && film > 0.002) {
    // Surface tension rounds wet ink down to its outline on dry paper, more so the more of it there is. Where it meets
    // damp ink, the two join and level out, so the rounding follows the outline of all the damp ink together.
    int level = int(round(max(baseLevel, log2(0.13 / cellSize))));
    vec2 reach = vec2(0.1) / u_page;
    vec2 bulge = vec2(
      dampShare(uv + vec2(reach.x, 0.0), level) - dampShare(uv - vec2(reach.x, 0.0), level),
      dampShare(uv + vec2(0.0, reach.y), level) - dampShare(uv - vec2(0.0, reach.y), level)
    ) / 0.2 * BULGE_MM * (1.0 - u_fade);
    float held = smoothSample(u_transmission, uv, level).a / max(dampShare(uv, level), 0.2) * (1.0 - u_fade);
    bulge *= held * smoothstep(0.05, 0.4, held);
    float steepness = length(bulge);
    // Right at its edge the liquid meets the paper steeply enough to catch a low light.
    float edgeSlope = steepness + 6.0 * pow(max(steepness - 0.38, 0.0), 2.0);
    bulge *= min(edgeSlope, CONTACT_SLOPE) / max(steepness, 1e-4);

    float step = max(u_pixelSize, 0.01);
    float height = ripples(point);
    vec2 ripple = vec2(ripples(point + vec2(step, 0.0)) - height, ripples(point + vec2(0.0, step)) - height) / step;
    wetSlope += bulge + ripple * RIPPLE_SLOPE * smoothstep(0.05, 0.35, steepness) * smoothstep(0.09, 0.04, u_pixelSize);
  }

  // Less of the room reaches the bottom of a hollow.
  float openness = 1.0 + bumps.x * 7.0;
  vec3 ambient = vec3(0.40, 0.405, 0.42) * u_fill * openness;
  vec3 arriving = u_lightColor * light * 1.05 + ambient;
  vec3 color = (reflectance + pigment) * arriving;

  // Read from a blurrier copy, so the light that spreads into the paper tints it just outside the line.
  vec4 around = INKED ? textureLod(u_extent, uv, max(baseLevel, 1.0)) : vec4(0.0);
  float glow = around.b / max(around.r, 0.02) * (1.0 - u_fade);
  float exciting = dot(arriving, vec3(0.1, 0.3, 0.6)) + u_backlight * 0.35;
  vec3 emitted = paper * mix(fluoresce(ink), fluoresce(entering) * ink, 0.35) * glow * FLUORESCENT_YIELD * (1.0 - hiding);
  color += emitted * exciting;

  vec3 through = pow(u_paperColor, vec3(2.2)) * vec3(1.0, 0.86, 0.66) * mix(0.3, 1.15, clamp(formation - (fineHeight - 0.5) * 0.12 * detail, 0.0, 1.0));
  through *= mix(vec3(1.0), vec3(0.62, 0.72, 0.86), rulingLines(point, u_pixelSize));
  // Crushed fibres leave less air to scatter light, so a groove lets more through and shines slightly.
  through *= (1.0 + 0.35 * dent) * u_lightThrough;
  color += u_backlight * through * mix(entering, ink, 0.5);

  vec3 sun = u_lightColor * falloff * shadow;
  vec3 mirrored = vec3(0.0);
  vec3 shine = vec3(0.0);

  if (wet < 1.0) {
    float dried = smoothstep(0.02, 0.5, surface.z);
    // Dye crusted on the surface reflects its own colour, like a thin metal, once the film has gone.
    float crust = clamp(surface.x / max(extent.r, 0.05), 0.0, 1.0) * u_sheen * sharp;
    // Reflectance head-on: 4% for paper fibres and dried dye.
    vec3 base = mix(vec3(0.04), u_sheenColor * 0.36, crust);
    float sheet = mix(mix(0.6, 0.4, dent), 0.15, u_gloss);
    float matt = mix(mix(sheet, mix(0.35, 0.18, u_gloss), dried), 0.28, crust);
    // Bumps too small to see at this size still spread the reflection.
    float hidden = max(bumps.w - dot(bumps.yz, bumps.yz), 0.0) * pow((1.0 - 0.6 * u_gloss) * showing, 2.0);
    matt = sqrt(min(matt * matt + hidden, 1.0));
    // A crust thick enough to shine fills some of the grain. How much is a guess.
    Shine dry = surfaceShine(drySlope * (1.0 - 0.5 * crust), point, lightDirection, matt, base, mix(0.4, 1.0, u_gloss), sun, shadow);
    mirrored += (1.0 - wet) * dry.mirrored;
    shine += (1.0 - wet) * dry.light;
  }

  if (wet > 0.0) {
    // Liquid is nearly a mirror. With no room to reflect, a slightly rough one avoids harsh glints.
    float liquid = u_room > 0 ? mix(0.015, 0.06, showing) : mix(0.05, 0.09, showing);
    Shine film = surfaceShine(wetSlope, point, lightDirection, liquid, vec3(WATER_REFLECTANCE), 1.0, sun, shadow);
    mirrored += wet * film.mirrored;
    shine += wet * film.light;
  }

  color *= 1.0 - mirrored;

  if (INKED && u_shimmer > 0.0) {
    vec2 flake = floor(point / 0.06);
    float chance = hash12(flake);
    vec2 middle = (flake + 0.3 + 0.4 * vec2(hash12(flake + 5.3), hash12(flake + 27.9))) * 0.06;
    float size = mix(0.006, 0.018, hash12(flake + 51.1));
    float soft = max(u_pixelSize, 0.003);
    float disc = smoothstep(size + soft, size - soft * 0.5, length(point - middle));
    float inked = 1.0 - dot(ink, vec3(0.3333));
    vec3 flakeNormal = normalize(vec3(hash12(flake + 13.1) - 0.5, hash12(flake + 71.7) - 0.5, 1.3));
    float glint = pow(max(dot(normalize(VIEW + lightDirection), flakeNormal), 0.0), 90.0);
    float settle = smoothstep(0.055, 0.03, u_pixelSize) * 0.8 + 0.2;
    shine += step(1.0 - u_shimmer * 0.3 * inked * inked, chance) * disc * glint * inked * inked * u_lightColor * vec3(1.0, 0.84, 0.5) * 4.5 * settle;
  }

  if (u_layer == 0) {
    // A lens darkens the corners slightly and a sensor adds grain.
    vec2 offCentre = gl_FragCoord.xy / u_canvasSize - 0.5;
    vec3 exposed = (color + shine) * (1.0 - 0.14 * dot(offCentre, offCentre));
    exposed += (hash12(gl_FragCoord.xy + 17.0) - 0.5) * 0.025 * sqrt(max(exposed, 0.0));
    return toDisplay(max(exposed, 0.0));
  }

  // Everything is relative to the bare page, which must come out unchanged.
  vec3 bare = u_lightColor * lightDirection.z * falloff * 1.05 + ambient;
  vec3 shade = mix(vec3(1.0), arriving / bare, max(sharp * (1.0 - u_fade), smoothstep(0.01, 0.15, dent)));
  vec3 passed = clamp(reflectance * shade + emitted, 0.0, 1.0);

  if (u_layer == 1) {
    return encode(passed);
  }

  vec3 reflected = shine / max(bare.r, max(bare.g, bare.b)) * sharp * (1.0 - u_fade) + pigment * shade;
  return encode(min(passed + reflected, 1.0)) - encode(passed);
}

vec3 toDisplay(vec3 color) {
  // Roll off only the highlights, by brightness rather than per channel, so the paper keeps its hue.
  float brightest = max(max(color.r, color.g), max(color.b, 1e-4));
  float over = max(brightest - 0.8, 0.0);
  vec3 rolled = color * (min(brightest, 0.8) + 0.2 * (1.0 - exp(-over / 0.2))) / brightest;
  rolled = mix(rolled, vec3(1.0), 0.8 * smoothstep(1.0, 3.0, brightest));
  return encode(rolled);
}

void main() {
  vec3 color = shadePaper(u_viewCentre + (gl_FragCoord.xy / u_canvasSize - 0.5) * u_viewSize);
  float dither = u_layer == 0 ? (hash12(gl_FragCoord.xy) - 0.5) / 255.0 : 0.0;
  o_color = vec4(color + dither, 1.0);
}`;
}

const LAYERS = ["everything", "ink", "light"];
/** What a layer over a web page looks like where there is no ink. */
const BLANK_LAYERS = { ink: 1, light: 0 };
/** Light spreads a little past the ink that changed. */
const CHANGE_REACH_MM = 1;

/** Draws the sheet from directly above. Zoom 1 shows all of it. */
export class SceneRenderer {
  constructor(gl, onRoomLoaded) {
    this.gl = gl;
    this.inkedProgram = createProgram(gl, TILES_VERTEX, writeSceneFragment(true));
    this.blankProgram = createProgram(gl, TILES_VERTEX, writeSceneFragment(false));
    this.tilesArray = gl.createVertexArray();
    this.tilesBuffer = gl.createBuffer();
    this.reflectedRoom = new ReflectedRoom(gl, onRoomLoaded);
    // The last picture of each layer, so that only the part with wet ink has to be drawn again.
    this.pictures = new Map();

    gl.bindVertexArray(this.tilesArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tilesBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
  }

  findPicture(layer, width, height) {
    const { gl } = this;
    const kept = this.pictures.get(layer);

    if (kept?.width === width && kept.height === height) {
      return kept;
    }

    if (kept) {
      deleteTarget(gl, kept.target);
    }

    const picture = { width, height, target: createTarget(gl, [createTexture(gl, width, height, gl.RGBA8)]), drawnFor: "" };

    this.pictures.set(layer, picture);

    return picture;
  }

  drawTiles(program, runs, uniforms) {
    const { gl } = this;

    if (runs.length === 0) {
      return;
    }

    gl.useProgram(program.program);
    setUniforms(gl, program, uniforms);
    gl.bindVertexArray(this.tilesArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tilesBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(runs), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, runs.length / 4);
  }

  /** changed is the part of the sheet with new ink since the last picture, in mm from its middle, or null to draw everything. */
  draw(simulation, { view, uniforms }, layer, changed) {
    const { gl } = this;
    const { page, inkedTiles } = simulation;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const viewSize = [page.width / view.zoom, page.height / view.zoom];
    const picture = this.findPicture(layer, width, height);
    const drawnFor = JSON.stringify([view, page, uniforms]);
    const shown = {
      left: view.x - viewSize[0] / 2,
      right: view.x + viewSize[0] / 2,
      bottom: view.y - viewSize[1] / 2,
      top: view.y + viewSize[1] / 2,
    };

    this.reflectedRoom.update(uniforms);

    gl.bindFramebuffer(gl.FRAMEBUFFER, picture.target.framebuffer);
    gl.viewport(0, 0, width, height);

    if (changed && picture.drawnFor === drawnFor) {
      shown.left = Math.max(shown.left, changed.left - CHANGE_REACH_MM);
      shown.right = Math.min(shown.right, changed.right + CHANGE_REACH_MM);
      shown.bottom = Math.max(shown.bottom, changed.bottom - CHANGE_REACH_MM);
      shown.top = Math.min(shown.top, changed.top + CHANGE_REACH_MM);
    } else if (layer in BLANK_LAYERS) {
      const shade = BLANK_LAYERS[layer];

      gl.clearColor(shade, shade, shade, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    picture.drawnFor = drawnFor;

    if (shown.left < shown.right && shown.bottom < shown.top) {
      const left = Math.max(0, Math.floor(((shown.left - view.x) / viewSize[0] + 0.5) * width));
      const bottom = Math.max(0, Math.floor(((shown.bottom - view.y) / viewSize[1] + 0.5) * height));
      const right = Math.min(width, Math.ceil(((shown.right - view.x) / viewSize[0] + 0.5) * width));
      const top = Math.min(height, Math.ceil(((shown.top - view.y) / viewSize[1] + 0.5) * height));
      const values = {
        u_layer: LAYERS.indexOf(layer),
        u_viewCentre: [view.x, view.y],
        u_viewSize: viewSize,
        u_canvasSize: [width, height],
        u_pixelSize: page.width / view.zoom / width,
        u_transmission: simulation.opticsTarget.textures[0],
        u_surface: simulation.opticsTarget.textures[1],
        u_extent: simulation.opticsTarget.textures[2],
        u_paper: simulation.paperTarget.textures[0],
        u_paperSurface: simulation.paperSurface.texture,
        u_page: [page.width, page.height],
        u_reflectedRoom: this.reflectedRoom.texture,
        ...uniforms,
      };

      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(left, bottom, right - left, top - bottom);
      this.drawTiles(this.inkedProgram, inkedTiles.listRuns(shown, true), values);

      if (!(layer in BLANK_LAYERS)) {
        this.drawTiles(this.blankProgram, inkedTiles.listRuns(shown, false), values);
      }

      gl.disable(gl.SCISSOR_TEST);
    }

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, picture.target.framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
