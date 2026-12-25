/** A sketch, as the text that the editor opens. */
export default String.raw`// After "fracture" by Anders Hoff,
// https://github.com/inconvergent/fracture (MIT licence).
// Loose grains lie over the paper. A crack heads for the grains in front of it,
// leaves a grain wherever it has been, and stops when it meets another crack.
// New cracks break out of the sides of old ones.
paper(120, 84);
seed(7);

const most = slider("Cracks", 420, 20, 700, 1);
const reach = 4.2;
const step = 1;
const grains = nearby(reach);
const cracks = [];
const broken = [];

for (let i = 0; i < 9000; i++) {
  const grain = { x: random(4, width - 4), y: random(4, height - 4) };
  if (grains.isFree(grain.x, grain.y, 1.5)) grains.add(grain);
}

function start(from, angle, age) {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  cracks.push({ points: [from], dx, dy, age, grows: true });
}

function grow(crack) {
  const last = crack.points.at(-1);
  let pullX = 0;
  let pullY = 0;

  for (const grain of grains.near(last.x, last.y)) {
    const dx = grain.x - last.x;
    const dy = grain.y - last.y;
    const distance = Math.hypot(dx, dy);

    if (distance > 1e-6 && (dx * crack.dx + dy * crack.dy) / distance > 0.82) {
      pullX += dx / distance ** 2;
      pullY += dy / distance ** 2;
    }
  }

  const pull = Math.hypot(pullX, pullY);
  crack.grows = false;
  if (pull < 1e-9) return;

  crack.dx = pullX / pull;
  crack.dy = pullY / pull;

  const next = {
    x: last.x + crack.dx * step,
    y: last.y + crack.dy * step,
    crack,
    at: crack.points.length,
  };
  if (next.x < 4 || next.x > width - 4) return;
  if (next.y < 4 || next.y > height - 4) return;

  const root = crack.points[0];
  const met = grains.near(next.x, next.y).find(grain => {
    const isOwn = grain.crack === crack && next.at - grain.at < 6;
    const isYoung = crack.points.length < 4;
    const isRoot = grain === root || (isYoung && grain.crack === root.crack);
    const away = Math.hypot(grain.x - next.x, grain.y - next.y);
    return grain.crack && !isOwn && !isRoot && away < step * 0.95;
  });

  crack.points.push(met ?? next);
  if (met) return;

  broken.push(grains.add(next));
  crack.grows = true;
}

const centre = { x: random(38, 82), y: random(28, 56) };
const turn = random(0, 2 * Math.PI);
for (let i = 0; i < 7; i++) {
  start(centre, turn + (i + random(-0.3, 0.3)) / 7 * 2 * Math.PI, 0);
}

for (let round = 0; round < 900; round++) {
  cracks.filter(crack => crack.grows).forEach(grow);

  if (round > 6 && cracks.length < most) {
    // Of a few places, the one with the most room, so that the cracks spread
    // over the whole paper.
    const crowd = place =>
      grains.near(place.x, place.y).filter(grain => grain.crack).length;
    const places = Array.from({ length: 7 }, () => random(broken))
      .map(place => ({ place, crowd: crowd(place) }));
    const from = places.sort((a, b) => a.crowd - b.crowd)[0].place;
    const heading = Math.atan2(from.crack.dy, from.crack.dx)
      + random([-1, 1]) * random(0.9, 1.6);

    start(from, heading, from.crack.age + 1);
  }
}

// The first cracks are the widest, as they have been open the longest.
[0.75, 0.45, 0.28].forEach((size, age) => {
  pen("fountain", { color: "#27323f", width: size });
  cracks
    .filter(crack => Math.min(crack.age, 2) === age && crack.points.length > 3)
    .forEach(crack => curve(crack.points));
});
`;
