import { FULLSCREEN_VERTEX, createProgram, setUniforms } from "./gl.js";

const SCENE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o_color;

uniform vec2 u_viewCentre;
uniform vec2 u_viewSize;
uniform float u_pixelSize;

uniform sampler2D u_transmission;
uniform sampler2D u_surface;
uniform sampler2D u_extent;
uniform sampler2D u_paper;
uniform vec2 u_page;
uniform float u_fade;
uniform float u_fineRelief;
uniform float u_paperRelief;
uniform float u_edgeRoughness;
uniform float u_rim;

uniform vec3 u_paperColor;
uniform float u_scatterLength;
uniform int u_scatterTaps;
uniform int u_ruling;
uniform vec3 u_sheenColor;
uniform float u_sheen;
uniform float u_shimmer;

uniform vec3 u_lightDirection;
uniform vec3 u_lightColor;
uniform float u_lightSize;
uniform float u_fill;
uniform float u_backlight;

const float INTERNAL_REFLECTION = 0.55;
const float LIGHT_DISTANCE_MM = 800.0;
const float FILM_RELIEF_MM = 0.2;
const float FILM_THICKNESS_MM = 0.055;
const float CONTACT_SLOPE = 0.55;
const vec3 VIEW = vec3(0.0, 0.0, 1.0);

float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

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

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(cell), hash12(cell + vec2(1.0, 0.0)), f.x),
    mix(hash12(cell + vec2(0.0, 1.0)), hash12(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// Fibre detail finer than the ink grid: thin random ridges lying in three directions.
float fineFibres(vec2 p) {
  vec2 bend = vec2(valueNoise(p * 2.3), valueNoise(p * 2.3 + 40.0)) * 1.4;
  float first = valueNoise(vec2(dot(p, vec2(0.83, 0.56)) * 4.0, dot(p, vec2(-0.56, 0.83)) * 30.0) + bend * 1.5);
  float second = valueNoise(vec2(dot(p, vec2(-0.42, 0.91)) * 4.0, dot(p, vec2(0.91, 0.42)) * 26.0) + bend.yx * 1.5 + 9.0);
  float third = valueNoise(vec2(dot(p, vec2(0.17, -0.98)) * 5.0, dot(p, vec2(0.98, 0.17)) * 34.0) + bend * 1.5 + 23.0);
  return max(max(first, second), third) * 0.7 + valueNoise(p * 48.0) * 0.3;
}

float filmDepth(vec2 uv, int level) {
  return smoothSample(u_transmission, uv, level).a;
}

// Bumps in the paper block low light. Walks a short way towards the light looking for a higher one.
float reliefShadow(vec2 point, vec3 lightDirection) {
  float across = length(lightDirection.xy);
  float rise = lightDirection.z / max(across, 1e-3);

  if (rise > 1.0 || u_paperRelief <= 0.0) {
    return 1.0;
  }

  vec2 along = lightDirection.xy / across;
  float here = texture(u_paper, point / u_page + 0.5).r * u_paperRelief;
  float blocked = -1.0;

  for (int step = 1; step <= 7; step++) {
    float distance = float(step) * 0.07;
    float there = texture(u_paper, (point + along * distance) / u_page + 0.5).r * u_paperRelief;
    blocked = max(blocked, there - here - distance * rise);
  }

  return 1.0 - 0.85 * smoothstep(-0.004, 0.008, blocked);
}

vec3 shadePaper(vec2 point) {
  float detail = smoothstep(0.05, 0.015, u_pixelSize);
  vec2 fineSlope = vec2(0.0);
  float fineHeight = 0.5;

  if (detail > 0.0) {
    float step = max(u_pixelSize, 0.006);
    fineHeight = fineFibres(point);
    fineSlope = vec2(fineFibres(point + vec2(step, 0.0)) - fineHeight, fineFibres(point + vec2(0.0, step)) - fineHeight) / step * detail;
  }

  vec2 uv = point / u_page + 0.5;
  float cellSize = u_page.x / float(textureSize(u_transmission, 0).x);
  float baseLevel = max(0.0, log2(u_pixelSize / cellSize));
  float closeUp = smoothstep(1.0, 0.6, u_pixelSize / cellSize);

  vec4 transmission = textureLod(u_transmission, uv, baseLevel);
  vec4 surface = textureLod(u_surface, uv, baseLevel);
  vec4 extent = textureLod(u_extent, uv, baseLevel);
  float sharp = extent.r;

  if (closeUp > 0.0) {
    transmission = mix(transmission, smoothSample(u_transmission, uv, 0), closeUp);
    surface = mix(surface, smoothSample(u_surface, uv, 0), closeUp);
    extent = mix(extent, smoothSample(u_extent, uv, 0), closeUp);

    // Close up, the blurred share of ink in each cell is cut at one half to give a sharp edge between
    // cells. Fibres push the cut in or out a little, as they do to real ink.
    float inked = extent.r;
    float halfWidth = clamp(u_pixelSize / cellSize * 0.4, 0.03, 0.5);
    float bump = texture(u_paper, uv).r - 0.5;
    float cut = inked + (fineHeight - 0.5) * u_edgeRoughness * detail - bump * u_paperRelief * 8.0;
    sharp = mix(inked, smoothstep(0.5 - halfWidth, 0.5 + halfWidth, cut), closeUp);
    vec3 fullInk = clamp(1.0 - (1.0 - transmission.rgb) / max(inked, 0.03), 0.0, 1.0);

    // The coffee ring is a hairline, thinner than a cell. Fibres also take up dye unevenly.
    float rim = exp(-pow((cut - 0.68) / 0.16, 2.0)) * u_rim;
    float uptake = (fineHeight - 0.6) * 0.5 * detail;
    fullInk = pow(max(fullInk, 1e-3), vec3(1.0 + (rim + uptake) * closeUp));

    transmission.rgb = mix(vec3(1.0), fullInk, sharp);
    transmission.a *= sharp / max(inked, 0.2);
  }

  transmission = mix(transmission, vec4(1.0, 1.0, 1.0, 0.0), u_fade);
  surface.z *= 1.0 - u_fade;

  // Ink runs off the high points of the paper and collects in the hollows.
  float hollow = (0.5 - texture(u_paper, uv).r) * u_paperRelief * 22.0;
  transmission.rgb = pow(max(transmission.rgb, 1e-3), vec3(clamp(1.0 + hollow, 0.35, 1.8)));

  float film = transmission.a;
  float wet = smoothstep(0.01, 0.3, film);
  float damp = extent.g * (1.0 - u_fade);
  vec3 ink = transmission.rgb;

  // Light enters the paper in one place and leaves in another. Measured paper spreads it as
  // exp(-r/d)/r, which is sampled exactly by r = -d ln(1 - u). Farther samples read blurrier
  // copies, so a few of them cover the whole ring without leaving ghost outlines.
  vec3 entering = ink;
  float formation = texture(u_paper, uv).a;

  if (u_scatterTaps > 0 && u_scatterLength > u_pixelSize * 0.35) {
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

    formation = mix(formation, density / float(u_scatterTaps), 0.6);

    entering = mix(total / float(u_scatterTaps), vec3(1.0), u_fade);
  }

  vec3 paper = u_paperColor * mix(vec3(1.0), vec3(0.62, 0.72, 0.86), rulingLines(point, u_pixelSize));
  paper *= 1.0 + (fineHeight - 0.6) * 0.14 * detail;
  paper = pow(paper, vec3(1.0 + damp * 0.5));

  vec3 bothWays = ink * entering;
  vec3 reflectance = paper * bothWays * (1.0 - INTERNAL_REFLECTION * paper) / (1.0 - INTERNAL_REFLECTION * paper * bothWays);

  // The window is close enough that the near side of the sheet is a little brighter.
  vec3 toLight = u_lightDirection * LIGHT_DISTANCE_MM - vec3(point, 0.0);
  float falloff = LIGHT_DISTANCE_MM * LIGHT_DISTANCE_MM / dot(toLight, toLight);
  vec3 lightDirection = normalize(toLight);

  // The dye is lit as part of the paper under the liquid, so diffuse light follows the paper's slope.
  // Water fills in around the fibres and softens that relief.
  vec2 paperSlope = surface.xy + fineSlope * u_fineRelief;
  vec3 paperNormal = normalize(vec3(-paperSlope * mix(1.0, 0.5, wet), 1.0));
  float shadow = mix(reliefShadow(point, lightDirection), 1.0, wet * 0.5);
  float light = max(dot(paperNormal, lightDirection), 0.0) * falloff * shadow;

  // Only reflections follow the surface of the liquid. A deep film is smooth, bending down at its
  // edge; a thin one still shows the paper's bumps.
  float showing = exp(-film * FILM_THICKNESS_MM / (u_paperRelief * 0.4 + 0.004));
  vec2 slope = paperSlope * showing;

  if (film > 0.002) {
    int level = int(round(max(baseLevel, log2(0.11 / cellSize))));
    vec2 reach = vec2(0.13) / u_page;
    vec2 dome = vec2(
      filmDepth(uv + vec2(reach.x, 0.0), level) - filmDepth(uv - vec2(reach.x, 0.0), level),
      filmDepth(uv + vec2(0.0, reach.y), level) - filmDepth(uv - vec2(0.0, reach.y), level)
    ) / 0.26 * FILM_RELIEF_MM * (1.0 - u_fade);
    slope += dome * min(1.0, CONTACT_SLOPE / max(length(dome), 1e-4));
  }

  vec3 ambient = vec3(0.40, 0.405, 0.42) * u_fill;
  vec3 color = reflectance * (u_lightColor * light * 1.05 + ambient);

  vec3 through = pow(u_paperColor, vec3(2.2)) * vec3(1.0, 0.86, 0.66) * mix(0.3, 1.15, clamp(formation - (fineHeight - 0.6) * 0.3 * detail, 0.0, 1.0));
  through *= mix(vec3(1.0), vec3(0.62, 0.72, 0.86), rulingLines(point, u_pixelSize));
  color += u_backlight * through * mix(entering, ink, 0.5);

  float dried = smoothstep(0.02, 0.5, surface.z) * (1.0 - wet);

  // Reflectance head-on: 2% for a water film, 4% for paper fibres and dried dye.
  // Dye crusted on the surface reflects its own colour, like a thin metal, once the film has gone.
  float patchy = surface.z * (0.8 + 0.28 * valueNoise(point * 3.1) + 0.12 * valueNoise(point * 11.0));
  float crust = smoothstep(0.5, 1.7, patchy) * u_sheen * (1.0 - wet) * sharp;

  // Crystals in the crust lie at slightly different angles.
  vec2 facet = vec2(valueNoise(point * 31.0), valueNoise(point * 31.0 + 50.0)) - 0.5;
  slope += facet * 0.16 * crust;

  vec3 normal = normalize(vec3(-slope, 1.0));
  float facing = max(dot(normal, VIEW), 0.0);
  vec3 bounce = reflect(-VIEW, normal);
  vec3 base = mix(vec3(mix(0.04, 0.02, wet)), u_sheenColor * 0.55, crust);
  float roughness = mix(mix(mix(0.6, 0.35, dried), 0.28, crust), 0.05, wet);
  vec3 mirrored = fresnel(base, facing);

  color *= 1.0 - mirrored;
  color += roomLight(bounce) * mirrored * mix(0.4, 1.0, wet);
  color += u_lightColor * falloff * shadow * reflectLight(normal, lightDirection, roughness, base);

  if (u_shimmer > 0.0) {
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
    color += step(1.0 - u_shimmer * 0.3 * inked * inked, chance) * disc * glint * inked * inked * u_lightColor * vec3(1.0, 0.84, 0.5) * 4.5 * settle;
  }

  return color;
}

vec3 toDisplay(vec3 color) {
  // Roll off only the highlights, by brightness rather than per channel, so the paper keeps its hue.
  float brightest = max(max(color.r, color.g), max(color.b, 1e-4));
  float over = max(brightest - 0.8, 0.0);
  vec3 rolled = color * (min(brightest, 0.8) + 0.2 * (1.0 - exp(-over / 0.2))) / brightest;
  rolled = mix(rolled, vec3(1.0), 0.8 * smoothstep(1.0, 3.0, brightest));
  return mix(rolled * 12.92, 1.055 * pow(max(rolled, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, rolled));
}

void main() {
  vec3 color = shadePaper(u_viewCentre + (v_uv - 0.5) * u_viewSize);
  float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  o_color = vec4(toDisplay(color) + dither, 1.0);
}`;

/** Draws the sheet from directly above. Zoom 1 shows all of it. */
export class SceneRenderer {
  constructor(gl) {
    this.gl = gl;
    this.program = createProgram(gl, FULLSCREEN_VERTEX, SCENE_FRAGMENT);
    this.emptyArray = gl.createVertexArray();
  }

  draw(simulation, { view, uniforms }) {
    const { gl } = this;
    const { page } = simulation;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program.program);
    setUniforms(gl, this.program, {
      u_viewCentre: [view.x, view.y],
      u_viewSize: [page.width / view.zoom, page.height / view.zoom],
      u_pixelSize: page.width / view.zoom / width,
      u_transmission: simulation.opticsTarget.textures[0],
      u_surface: simulation.opticsTarget.textures[1],
      u_extent: simulation.opticsTarget.textures[2],
      u_paper: simulation.paperTarget.textures[0],
      u_page: [page.width, page.height],
      ...uniforms,
    });
    gl.bindVertexArray(this.emptyArray);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
