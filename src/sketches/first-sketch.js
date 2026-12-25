/** A sketch, as the text that the editor opens. */
export default String.raw`// A sketch is JavaScript. Sizes are in mm from the top left of the paper.
paper(120, 84);
light({ direction: 112, height: 46 });
// The same seed always gives the same drawing. Click it to try another.
seed(7);

const gap = slider("Gap", 3, 1.5, 8);
const swell = slider("Swell", 9, 0, 25);

pen("felt-tip", { color: "teal", width: 0.5 });

for (let y = 12; y < height - 10; y += gap) {
  line(x => [x, y + noise(x / 20, y / 40) * swell], 10, width - 10);
}

// A resting pen leaves a blot.
pen("fountain", { color: "crimson", width: 0.8 });
moveTo(random(20, width - 20), random(20, height - 20));
wait(1.5);
`;
