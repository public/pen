/** A sketch, as the text that the editor opens. */
export default String.raw`// A closed line that keeps getting longer in little room. Each point stays near
// its neighbours and pushes the rest away, so the line has to fold, as coral
// and brains do.
paper(120, 84);
seed(7);

const room = slider("Room between folds", 2.5, 1.6, 4);
const rounds = slider("Growth", 300, 50, 400, 1);
const longestGap = room * 0.48;
// Well under half the room, or one fold could step over another.
const longestMove = room * 0.12;

let points = Array.from({ length: 90 }, (_, i) => {
  const angle = i / 90 * 2 * Math.PI;
  const radius = 13 + gaussian() * 0.3;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
});

for (let round = 0; round < rounds; round++) {
  const count = points.length;
  const moves = points.map(() => ({ x: 0, y: 0 }));
  const around = nearby(room);

  // Each point only looks at those that came before it, so every pair is met
  // once.
  points.forEach((point, i) => {
    for (const other of around.near(point.x, point.y)) {
      const apart = i - other.i;
      const distance = Math.hypot(point.x - other.x, point.y - other.y);
      if (apart <= 2 || apart >= count - 2 || distance < 1e-5) continue;

      const push = 0.16 * (room - distance) / distance;
      moves[i].x += (point.x - other.x) * push;
      moves[i].y += (point.y - other.y) * push;
      moves[other.i].x -= (point.x - other.x) * push;
      moves[other.i].y -= (point.y - other.y) * push;
    }

    around.add({ x: point.x, y: point.y, i });
  });

  const moved = points.map((point, i) => {
    const before = points[(i + count - 1) % count];
    const after = points[(i + 1) % count];
    const dx = moves[i].x + ((before.x + after.x) / 2 - point.x) * 0.3;
    const dy = moves[i].y + ((before.y + after.y) / 2 - point.y) * 0.3;
    const calm = Math.min(1, longestMove / Math.max(Math.hypot(dx, dy), 1e-6));
    const x = point.x + dx * calm;
    const y = point.y + dy * calm;
    // An oval holds it in.
    const held = Math.min(1, 1 / Math.max(Math.hypot(x / 52, y / 37), 1e-6));
    return { x: x * held, y: y * held };
  });

  points = [];
  moved.forEach((point, i) => {
    const after = moved[(i + 1) % count];
    const gap = Math.hypot(after.x - point.x, after.y - point.y);
    points.push(point);

    if (count < 2300 && (gap > longestGap || (gap > 0.45 && random() < 0.08))) {
      points.push({ x: (point.x + after.x) / 2, y: (point.y + after.y) / 2 });
    }
  });
}

pen("fountain", { color: "#0f6f7c", width: 0.5, sheen: 0.5 });
translate(width / 2, height / 2);
curve(points, true);
`;
