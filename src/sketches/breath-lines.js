/** A sketch, as the text that the editor opens. */
export default String.raw`// After "tracepath-spline" by Anders Hoff,
// https://github.com/inconvergent/tracepath-spline (MIT licence),
// which is after John Franzen's "Each Line One Breath". Each line follows the
// one before it. No hand is that steady, and every small slip is handed on to
// all the lines that come after.
paper(120, 84);
seed(7);
speed(150);

const slip = slider("Slip", 0.42, 0, 1);
const edge = 62;

// Points at an even distance along a smooth curve through others.
function resample(points, distance) {
  const dense = smooth(points);
  const even = [dense[0]];
  let travelled = 0;

  for (let i = 1; i < dense.length; i++) {
    const [before, now] = [dense[i - 1], dense[i]];
    travelled += Math.hypot(now[0] - before[0], now[1] - before[1]);
    if (travelled >= distance) {
      even.push(dense[i]);
      travelled = 0;
    }
  }

  even.push(dense.at(-1));
  return even;
}

pen("fountain", { color: "#1f6f5c", width: 0.4 });
translate(width / 2, 4);

let points = [[-edge, 0], [0, 0], [edge, 0]];

for (let i = 0; i < 60; i++) {
  const visible = smooth(points).filter(([x]) => Math.abs(x) <= 56);
  if (visible.some(([, y]) => y > height - 8)) break;

  polyline(i % 2 ? visible.reverse() : visible);

  const gap = 0.62 + Math.sqrt(1 + i) * 0.15;
  const guide = resample(points, gap * 1.6);
  const next = guide.map(([x, y], at) => {
    const before = guide[Math.max(0, at - 1)];
    const after = guide[Math.min(guide.length - 1, at + 1)];
    const along = Math.atan2(after[1] - before[1], after[0] - before[0]);
    const angle = along + Math.PI / 2;
    const way = random(0, 2 * Math.PI);
    return [
      x + (Math.cos(angle) + Math.cos(way) * slip) * gap,
      y + (Math.sin(angle) + Math.sin(way) * slip) * gap,
    ];
  });

  // Where the line bends hard the points crowd together, and would tie a knot
  // in the next one.
  const eased = next.map((point, at) => {
    const before = next[Math.max(0, at - 1)];
    const after = next[Math.min(next.length - 1, at + 1)];
    return [0, 1].map(axis =>
      (before[axis] + point[axis] * 2 + after[axis]) / 4);
  }).filter(([x]) => Math.abs(x) < edge - 1);

  const ends = [[-edge, eased[0][1]], [edge, eased.at(-1)[1]]];
  points = resample([ends[0], ...eased, ends[1]], 1.6);
}
`;
