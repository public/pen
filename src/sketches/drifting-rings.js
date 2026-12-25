/** A sketch, as the text that the editor opens. */
export default String.raw`// After "sand-spline" by Anders Hoff,
// https://github.com/inconvergent/sand-spline (MIT licence).
// A ring is drawn over and over. In between, each of its corners takes a small
// step, and the steps themselves drift, so it starts out calm and ends up
// somewhere else.
paper(120, 84);
seed(7);
speed(150);

const rounds = slider("Rounds", 36, 6, 60, 1);
const unrest = slider("Unrest", 0.17, 0, 0.5);
const inks = ["#1f3f8f", "#6a2f8f", "#c2356b"];
const turn = random(0, 2 * Math.PI);

const corners = Array.from({ length: 15 }, (_, i) => {
  const angle = turn + i / 15 * 2 * Math.PI;
  return { x: Math.cos(angle) * 15, y: Math.sin(angle) * 10.5, drift: 0 };
});
const rings = [];

for (let round = 0; round < rounds; round++) {
  for (const corner of corners) {
    corner.drift += random(-1, 1) * unrest;
    const way = random(0, 2 * Math.PI);
    corner.x = corner.x * 1.028 + Math.cos(way) * corner.drift;
    corner.y = corner.y * 1.028 + Math.sin(way) * corner.drift;
  }

  rings.push(corners.map(({ x, y }) => [x, y]));
}

// Make the last and largest ring fill the paper.
const farthest = axis =>
  Math.max(...rings.flat().map(point => Math.abs(point[axis])));
translate(width / 2, height / 2);
scale(Math.min(51 / farthest(0), 35 / farthest(1)));

rings.forEach((ring, round) => {
  const color = inks[Math.floor(round / rounds * inks.length)];
  pen("fountain", { color, width: 0.3, strength: 0.75 });
  curve(ring, true);
});
`;
