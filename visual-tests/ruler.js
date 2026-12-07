const LENGTHS_MM = [1, 2, 5, 10, 20, 50];

/** Millimetres along the bottom, part of the picture itself so that it stays true however large the picture is shown. */
export function drawRuler(picture, pixelsPerMillimetre) {
  const length = LENGTHS_MM.findLast((millimetres) => millimetres * pixelsPerMillimetre < picture.width * 0.3) ?? LENGTHS_MM[0];
  const unit = Math.max(2, Math.round(picture.height / 500));
  const left = unit * 14;
  const bottom = picture.height - unit * 14;
  const context = picture.getContext("2d");

  context.fillStyle = "#555";
  context.fillRect(left, bottom, length * pixelsPerMillimetre, unit);

  for (let mark = 0; mark <= length; mark += 1) {
    const height = unit * (mark % 5 === 0 ? 10 : 5);

    context.fillRect(Math.round(left + mark * pixelsPerMillimetre - unit / 2), bottom - height, unit, height);
  }

  context.font = `${unit * 12}px system-ui`;
  context.textBaseline = "bottom";
  context.fillText(`${length} mm`, left + length * pixelsPerMillimetre + unit * 6, bottom + unit * 3);

  return picture;
}
