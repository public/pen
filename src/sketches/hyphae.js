/** A sketch, as the text that the editor opens. */
export default String.raw`// After "hyphae" by Anders Hoff,
// https://github.com/inconvergent/hyphae (MIT licence).
// Every node keeps a little room to itself. It grows on in about its own
// direction, and later branches that are thinner, wherever there is room left,
// so the threads fill the shape and never cross.
paper(120, 84);
seed(7);

const size = slider("Size", 2.3, 1.6, 4);
const seeds = slider("Seeds", 8, 1, 20, 1);
const thinner = 0.86;
const roots = [];
const growing = [];
const around = nearby(size);

function add(node) {
  growing.push(node);
  return around.add({ ...node, branches: [], tries: 0 });
}

for (let i = 0; i < seeds; i++) {
  const angle = random(0, 2 * Math.PI);
  const out = Math.sqrt(random()) * 0.7;
  const root = {
    x: Math.cos(angle) * out * 52,
    y: Math.sin(angle) * out * 36,
    room: size,
    angle: random(0, 2 * Math.PI),
    age: 1,
  };
  roots.push(add(root));
  growing[growing.length - 1] = roots.at(-1);
}

for (let round = 0; round < 60000 && growing.length > 0; round++) {
  const at = Math.floor(random(growing.length));
  const node = growing[at];
  const room = node.next ? node.room * thinner : node.room;

  if (++node.tries > 14 || room < size * 0.456) {
    growing[at] = growing.at(-1);
    growing.pop();
    continue;
  }

  const age = node.age + (node.next ? 1 : 0);
  const angle = node.angle + (1 - 1 / (age + 1) ** 0.1) * gaussian() * Math.PI;
  const x = node.x + Math.cos(angle) * room;
  const y = node.y + Math.sin(angle) * room;

  if (Math.hypot(x / 54, y / 38) > 1) continue;
  const isTaken = around.near(x, y).some(other =>
    other !== node && other !== node.parent
      && Math.hypot(other.x - x, other.y - y) < (other.room + room) / 2);
  if (isTaken) continue;

  const child = add({ x, y, room, angle, age, parent: node });
  growing[growing.length - 1] = child;

  if (node.next) node.branches.push(child);
  else node.next = child;
}

// Each thread is drawn in one go, from the node it left to its tip.
const threads = [];

function follow(from, first) {
  const points = from ? [from] : [];

  for (let node = first; node; node = node.next) {
    points.push(node);
    node.branches.forEach(branch => follow(node, branch));
  }

  if (points.length > 1) threads.push({ points, room: first.room / size });
}

roots.forEach(root => follow(null, root));
translate(width / 2, height / 2);

const nibs = [[0.85, 9, 0.73], [0.5, 0.73, 0.54], [0.3, 0.54, 0]];

for (const [nib, most, least] of nibs) {
  pen("fountain", { color: "#7a3b22", width: nib });
  threads
    .filter(({ room }) => room <= most && room > least)
    .forEach(({ points }) => curve(points));
}
`;
