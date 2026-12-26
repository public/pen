/** A sketch, as the text that the editor opens. */
export default String.raw`// The code says straight lines, and hand(…) draws them as a person would.
paper(120, 84);
seed(4);

const looseness = slider("Looseness", 0.6, 0, 1.5);
const tremor = slider("Tremor", 0.02, 0, 0.2);
const ground = 64;

hand({ looseness, tremor, pressureChanges: 0.8, lift: 0.4 });
pen("fountain", { color: "#26334d", width: 0.35, flex: 0.6 });

function windowAt(x, y, size) {
  rect(x, y, size, size * 1.3);
  line(x + size / 2, y, x + size / 2, y + size * 1.3);
  line(x, y + size * 0.6, x + size, y + size * 0.6);
}

function house(x, wide, tall) {
  const top = ground - tall;
  const peak = top - random(7, 13);
  const middle = x + wide / 2;
  rect(x, top, wide, tall);
  polyline([[x - 1.5, top + 1], [middle, peak], [x + wide + 1.5, top + 1]]);

  // Each floor has two windows, and the door is below them.
  for (let y = top + 4; y < ground - 15; y += 9) {
    windowAt(x + wide * 0.16, y, 4);
    windowAt(x + wide * 0.84 - 4, y, 4);
  }
  rect(middle - 2.2, ground - 8, 4.4, 8);
  dot(middle + 1.2, ground - 4);

  // Hatching darkens one side of the roof.
  for (let t = 0.12; t < 0.95; t += 0.11) {
    const down = peak + (top + 1 - peak) * t;
    line(middle + (wide / 2) * t, down, middle + (wide / 2) * t, top);
  }
}

let x = 9;
while (x < 96) {
  const wide = random(15, 20);
  house(x, wide, random(20, 34));
  x += wide + 2;
}

// The plotter draws the street itself, for comparison.
hand(false);
line(5, ground + 2, 115, ground + 2);
line(5, ground + 3, 115, ground + 3);
`;
