/**
 * What a film of wax does to light [Kubelka and Munk 1931]. A film is described by how strongly it takes up each colour and how strongly it
 * scatters, both times its thickness, so that amounts of wax can simply be added.
 */
export const WAX_FILM = `
// How much of the light the bare paper under a layer sends back. Only a second bounce between the two depends on it.
const float USUAL_PAPER = 0.8;

// What a film sends back, and what gets through it.
void lightOf(vec3 absorbs, float scatters, out vec3 back, out vec3 through) {
  vec3 a = 1.0 + absorbs / max(scatters, 1e-6);
  vec3 b = sqrt(max(a * a - 1.0, 1e-6));
  vec3 depth = min(b * scatters, 20.0);
  vec3 up = exp(depth);
  vec3 down = 1.0 / up;
  vec3 divided = a * (up - down) + b * (up + down);

  back = (up - down) / divided;
  through = 2.0 * b / divided;
}

// Lays a film over what is there: the light the wax sends back, and the share of light that does not get through it and back up.
void layOver(inout vec3 sent, inout vec3 blocked, vec3 absorbs, float scatters) {
  vec3 back;
  vec3 through;

  lightOf(absorbs, scatters, back, through);

  vec3 passes = 1.0 - blocked;
  vec3 again = through * through / (1.0 - back * (sent + passes * USUAL_PAPER));

  sent = back + again * sent;
  blocked = 1.0 - again * passes;
}

// The other way round: what an even film with these looks is made of. All colours scatter alike in it, and show best where little is taken up.
void readFilm(vec3 sent, vec3 blocked, out vec3 absorbs, out float scatters) {
  vec3 back = clamp(sent, 1e-4, 0.99);
  vec3 through = sqrt(clamp((1.0 - blocked) * (1.0 - back * USUAL_PAPER), 1e-6, 1.0));
  vec3 a = clamp((1.0 + back * back - through * through) / (2.0 * back), 1.0001, 40.0);
  vec3 b = sqrt(a * a - 1.0);
  vec3 depth = asinh(b * back / through) / b;

  scatters = max(depth.r, max(depth.g, depth.b));
  absorbs = (a - 1.0) * scatters;
}

// Takes a share of the film away. Going by how an even film changes leaves it exactly as it was when that share is nothing.
void thin(inout vec4 wax, inout vec4 blocked, float share) {
  vec3 absorbs;
  float scatters;
  vec3 backBefore;
  vec3 throughBefore;
  vec3 backAfter;
  vec3 throughAfter;

  readFilm(wax.rgb, blocked.rgb, absorbs, scatters);
  lightOf(absorbs, scatters, backBefore, throughBefore);
  lightOf(absorbs * (1.0 - share), scatters * (1.0 - share), backAfter, throughAfter);

  vec3 blockedBefore = 1.0 - throughBefore * throughBefore / (1.0 - backBefore * USUAL_PAPER);
  vec3 blockedAfter = 1.0 - throughAfter * throughAfter / (1.0 - backAfter * USUAL_PAPER);

  wax.rgb *= clamp(backAfter / max(backBefore, 1e-5), 0.0, 1.0);
  blocked.rgb *= clamp(blockedAfter / max(blockedBefore, 1e-5), 0.0, 1.0);
  wax.a *= 1.0 - share;
}`;
