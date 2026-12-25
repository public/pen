/** A sketch, as the text that the editor opens. */
export default String.raw`// Two pendulums each way that slowly run down, with a pen between them. One
// line from start to end.
paper(120, 84);
seed(7);
speed(150);

const swings = slider("Swings", 46, 10, 90, 1);
const friction = slider("Friction", 1.55, 0.3, 4);
const [across, up] = random([[2, 3], [3, 2], [3, 4], [1, 2], [2, 1]]);
const drift = random(0.006, 0.014);
const phases = [random(0, 6.28), random(0, 6.28), random(0.6, 2.4)];

function swing(t) {
  const angle = t * swings * 2 * Math.PI / Math.max(across, up);
  const first = Math.exp(-friction * t);
  const second = Math.exp(-friction * 1.7 * t);

  return [
    34 * Math.sin(across * angle + phases[0]) * first
      + 15 * Math.sin((up + drift) * angle + phases[1]) * second,
    27 * Math.sin((up + drift) * angle + phases[2]) * first
      + 9 * Math.sin((across - drift) * angle) * second,
  ];
}

// How far it swings depends on how it was let go, so measure it, and fill the
// paper.
const places = Array.from({ length: 1500 }, (_, i) => swing(i / 1499));
const [xs, ys] = [0, 1].map(axis => places.map(place => place[axis]));
const [left, right] = [Math.min(...xs), Math.max(...xs)];
const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
const roomX = 100 / (right - left);
const roomY = 74 / (bottom - top);
const least = Math.min(roomX, roomY) * 1.25;

translate(width / 2, height / 2);
scale(Math.min(roomX, least), Math.min(roomY, least));
translate(-(left + right) / 2, -(top + bottom) / 2);

pen("fountain", { color: "#5a2d8c", width: 0.35, shimmer: 0.7 });
line(swing, 0, 1, swings * 200);
`;
