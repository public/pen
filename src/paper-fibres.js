/** Random patterns shared by the paper, the ink and the close-up view, so that all three see the same fibres. */
export const NOISE = `float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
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
}`;


/** Needs NOISE. */
export const FINE_FIBRES = `// Fibre detail finer than the ink grid: thin random ridges lying in three directions.
float fineFibres(vec2 p) {
  vec2 bend = vec2(valueNoise(p * 2.3), valueNoise(p * 2.3 + 40.0)) * 1.4;
  float first = valueNoise(vec2(dot(p, vec2(0.83, 0.56)) * 4.0, dot(p, vec2(-0.56, 0.83)) * 30.0) + bend * 1.5);
  float second = valueNoise(vec2(dot(p, vec2(-0.42, 0.91)) * 4.0, dot(p, vec2(0.91, 0.42)) * 26.0) + bend.yx * 1.5 + 9.0);
  float third = valueNoise(vec2(dot(p, vec2(0.17, -0.98)) * 5.0, dot(p, vec2(0.98, 0.17)) * 34.0) + bend * 1.5 + 23.0);
  return max(max(first, second), third) * 0.7 + valueNoise(p * 48.0) * 0.3 - 0.1;
}`;
