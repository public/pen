/**
 * Lets ink sit on live web content. The browser does the mixing: the ink layer is multiplied with
 * whatever is underneath, so page text stays readable through it, and the light layer is added on top.
 */
export class WebPage {
  constructor({ stage, content, lightCanvas }) {
    this.stage = stage;
    this.content = content;
    this.lightCanvas = lightCanvas;
    this.lightContext = lightCanvas.getContext("2d", { alpha: false });
  }

  show(visible) {
    this.stage.classList.toggle("over-web-page", visible);
    this.content.inert = !visible;
  }

  /** Copies what was just drawn. The graphics canvas is then free for the ink layer. */
  keepLight(canvas) {
    const { lightCanvas } = this;

    if (lightCanvas.width !== canvas.width || lightCanvas.height !== canvas.height) {
      lightCanvas.width = canvas.width;
      lightCanvas.height = canvas.height;
    }

    this.lightContext.drawImage(canvas, 0, 0);
  }

  /** Moves the content with the view, so ink stays on the words it was drawn on. */
  follow(view, page) {
    const pixelsPerMillimetre = this.stage.clientWidth / page.width;
    const x = -view.x * view.zoom * pixelsPerMillimetre;
    const y = view.y * view.zoom * pixelsPerMillimetre;

    this.content.style.transform = `translate(${x}px, ${y}px) scale(${view.zoom})`;
  }

  measure(rectangle, page) {
    const bounds = this.content.getBoundingClientRect();
    const scale = page.width / bounds.width;

    return {
      left: (rectangle.left - bounds.left) * scale - page.width / 2,
      right: (rectangle.right - bounds.left) * scale - page.width / 2,
      top: page.height / 2 - (rectangle.top - bounds.top) * scale,
      bottom: page.height / 2 - (rectangle.bottom - bounds.top) * scale,
    };
  }

  /** Every word in the paragraphs, in the form the highlighter uses. */
  findWords(page) {
    const words = [];
    const range = document.createRange();

    for (const paragraph of this.content.querySelectorAll("p")) {
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);

      while (walker.nextNode()) {
        for (const match of walker.currentNode.data.matchAll(/\S+/g)) {
          range.setStart(walker.currentNode, match.index);
          range.setEnd(walker.currentNode, match.index + match[0].length);

          const { left, right, top, bottom } = this.measure(range.getBoundingClientRect(), page);
          const height = top - bottom;

          words.push({ line: Math.round(bottom * 2), left, right, baseline: bottom + height * 0.24, xHeight: height * 0.4 });
        }
      }
    }

    return words;
  }

  /** The empty part of the page that handwriting goes in. */
  findNoteArea(page) {
    return this.measure(this.content.querySelector("[data-note]").getBoundingClientRect(), page);
  }
}
