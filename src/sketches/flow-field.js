/** A sketch, as the text that the editor opens. */
export default String.raw`// Lines follow a current and keep an even distance. A few warm ones cross the
// stream.
paper(120, 84);
seed(7);
speed(120);

const spacing = slider("Spacing", 2.1, 1.2, 5);
const swirl = slider("Swirl", 2.3, 0, 5);
const heading = random(-0.5, 0.5);
const current = (x, y) => heading + noise(x / 34 + 9, y / 34 + 9) * swirl;
const isInside = ({ x, y }) =>
  x > 4 && x < width - 4 && y > 4 && y < height - 4;

function follow(findAngle, gap, shortest) {
  const step = 0.6;
  const taken = nearby(gap);
  const lines = [];

  // Goes along the field one way, until it gets too near to a line, or to
  // itself.
  function trace(from, way) {
    const points = [];
    let { x, y } = from;

    for (let i = 0; i < 260; i++) {
      const half = findAngle(x, y);
      const angle = findAngle(
        x + Math.cos(half) * step * way / 2,
        y + Math.sin(half) * step * way / 2,
      );
      x += Math.cos(angle) * step * way;
      y += Math.sin(angle) * step * way;

      const meetsItself = points.some((p, at) =>
        at < points.length - 12 && Math.hypot(p.x - x, p.y - y) < gap * 0.6);
      const isFree = taken.isFree(x, y, gap * 0.62);
      if (!isInside({ x, y }) || !isFree || meetsItself) break;
      points.push({ x, y });
    }

    return points;
  }

  function tryFrom(start) {
    if (!isInside(start) || !taken.isFree(start.x, start.y, gap * 0.96)) return;

    const points = [...trace(start, -1).reverse(), start, ...trace(start, 1)];
    if (points.length * step < shortest) return;

    points.forEach(taken.add);
    lines.push(points);
  }

  tryFrom({ x: random(40, 80), y: random(27, 57) });

  // Every line gets neighbours on both sides, until there is no room left.
  for (let i = 0; i < lines.length; i++) {
    for (let at = 0; at < lines[i].length; at += 4) {
      const { x, y } = lines[i][at];
      const across = findAngle(x, y) + Math.PI / 2;

      for (const side of [-gap, gap]) {
        tryFrom({
          x: x + Math.cos(across) * side,
          y: y + Math.sin(across) * side,
        });
      }
    }
  }

  return lines;
}

const under = follow(current, spacing, 7);
const over = follow((x, y) => current(x, y) + 0.9, 7.5, 32);

// The two cool inks share the lines by where they are.
const tint = points => {
  const { x, y } = points[points.length >> 1];
  return noise(x / 30 + 50, y / 30 + 50) - y / 60;
};
under.sort((a, b) => tint(a) - tint(b));
const share = Math.floor(under.length * 0.45);

pen("felt-tip", { color: "#1f5fa8", width: 0.55 });
under.slice(0, share).forEach(points => polyline(points));

pen("felt-tip", { color: "#159a94", width: 0.55 });
under.slice(share).forEach(points => polyline(points));

pen("felt-tip", { color: "#f0683c", width: 0.8 });
over.forEach(points => polyline(points));
`;
