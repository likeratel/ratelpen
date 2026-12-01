// The eraser's pointer: a ring as wide as the area it rubs out, white inside
// black so it shows on light and dark ink. Built per size so it follows the
// width the moment it changes.

const OUTLINE = 1.5;
const MARGIN = 2;

/** CSS `cursor` value (image and hotspot) for an eraser `diameter` px wide. */
export function eraserCursor(diameter: number): string {
  // An even image size puts the centre, and so the hotspot, on a whole pixel.
  const size = 2 * Math.ceil((diameter + MARGIN * 2) / 2);
  const centre = size / 2;
  const outer = diameter / 2;
  const inner = Math.max(outer - OUTLINE, 1);
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>` +
    `<circle cx='${centre}' cy='${centre}' r='${outer}' fill='rgba(255,255,255,0.25)' stroke='black' stroke-width='${OUTLINE}'/>` +
    `<circle cx='${centre}' cy='${centre}' r='${inner}' fill='none' stroke='white' stroke-width='${OUTLINE}'/>` +
    `</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${centre} ${centre}`;
}
