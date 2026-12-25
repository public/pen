import { markParts } from "./lite-svg.js";

/*
   A long line's SVG has thousands of paths, and a browser only reads an SVG on the page's own thread, where that
   stops everything for as long as it takes. So the worker draws the paths itself, one flat image for each layer, and
   the SVG that the page gets has those in their place. It is as quick to read however long the line is, and its
   filters make the same ink of it.
*/

/** An SVG this long, in characters, still reads quickly enough as it is. */
const SHORT_SVG = 120_000;

const valueOf = (attributes, name) => attributes.match(new RegExp(`(?:^| )${name}="([^"]*)"`))?.[1];

/** Draws the paths that markParts writes. `usual` is what they inherit from the group they are in. */
export function drawPaths(context, markup, usual, makePath = (d) => new Path2D(d)) {
  context.lineCap = "round";
  context.lineJoin = "round";

  for (const [, attributes] of markup.matchAll(/<path ([^>]*)\/>/g)) {
    const path = makePath(valueOf(attributes, "d"));
    const fill = valueOf(attributes, "fill") ?? usual.fill, stroke = valueOf(attributes, "stroke") ?? usual.stroke;

    if (fill !== "none") {
      context.globalAlpha = Number(valueOf(attributes, "fill-opacity") ?? 1);
      context.fillStyle = fill;
      context.fill(path);
    }

    if (stroke !== "none") {
      context.globalAlpha = Number(valueOf(attributes, "stroke-opacity") ?? 1);
      context.strokeStyle = stroke;
      context.lineWidth = Number(valueOf(attributes, "stroke-width") ?? 1);
      context.stroke(path);
    }
  }
}

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();

  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** The mark's picture, as from markPicture, in a form that is quick to read. */
export async function markFlatPicture(mark) {
  const { svg, lines, strokeSvgs, parts, assemble } = markParts(mark);

  if (svg.length < SHORT_SVG || strokeSvgs.length > 1) {
    return { svg, lines, strokeSvgs };
  }

  const width = Math.ceil(mark.width * mark.dpr), height = Math.ceil(mark.height * mark.dpr);
  // where the SVG itself would put its view box
  const scale = Math.min(width / mark.width, height / mark.height);
  const box = [width / mark.dpr, height / mark.dpr];
  const plain = { fill: "none", stroke: "none" };
  const layers = [["cov", mark.kind === "band" ? { fill: "#fff", stroke: "none" } : { fill: "#fff", stroke: "#fff" }], ["paint", plain], ["streaks", plain], ["channels", plain]];
  const images = await Promise.all(layers.map(async ([name, usual]) => {
    if (!parts[name]) {
      return [name, ""];
    }

    const canvas = new OffscreenCanvas(width, height), context = canvas.getContext("2d");

    context.setTransform(scale, 0, 0, scale, (width - mark.width * scale) / 2, (height - mark.height * scale) / 2);
    drawPaths(context, parts[name], usual);

    return [name, `<image width="${box[0]}" height="${box[1]}" preserveAspectRatio="none" href="${await toDataUrl(await canvas.convertToBlob())}"/>`];
  }));

  return { svg: assemble(Object.fromEntries(images), box), lines, strokeSvgs };
}
