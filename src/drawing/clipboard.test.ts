import { describe, expect, it } from "vitest";
import { PASTE_OFFSET, copyShapes, pasteShapes } from "./clipboard";
import { createIdGenerator } from "./draft";
import type { SegmentShape, Shape } from "./types";

const base = { color: "#ff3b30", width: 4, createdAt: 10, fade: true };
const first: SegmentShape = {
  ...base,
  id: "first",
  kind: "line",
  from: { x: 0, y: 0 },
  to: { x: 10, y: 0 },
};
const second: SegmentShape = {
  ...first,
  id: "second",
  from: { x: 0, y: 50 },
  to: { x: 10, y: 50 },
};
const shapes: Shape[] = [first, second];

describe("the shape clipboard", () => {
  it("copies only what is selected and exists, in drawing order", () => {
    const clip = copyShapes(shapes, new Set(["second", "first", "gone"]));
    expect(clip?.shapes).toEqual([first, second]);
    expect(copyShapes(shapes, new Set(["gone"]))).toBeNull();
  });

  it("pastes copies offset from the source, with new ids and createdAt", () => {
    const clip = copyShapes(shapes, new Set(["first"]));
    if (!clip) throw new Error("nothing copied");
    const paste = pasteShapes(clip, createIdGenerator("copy"), 500);
    expect(paste.shapes).toHaveLength(1);
    expect(paste.shapes[0]).toMatchObject({
      id: "copy-1",
      from: { x: PASTE_OFFSET, y: PASTE_OFFSET },
      to: { x: 10 + PASTE_OFFSET, y: PASTE_OFFSET },
      createdAt: 500,
      fade: true,
    });
  });

  it("cascades repeated pastes", () => {
    const clip = copyShapes(shapes, new Set(["first", "second"]));
    if (!clip) throw new Error("nothing copied");
    const nextId = createIdGenerator("copy");
    const once = pasteShapes(clip, nextId, 1);
    const twice = pasteShapes(once.clipboard, nextId, 2);
    expect(twice.shapes.map((shape) => shape.id)).toEqual(["copy-3", "copy-4"]);
    expect(twice.shapes[1]).toMatchObject({
      from: { x: PASTE_OFFSET * 2, y: 50 + PASTE_OFFSET * 2 },
    });
    // The copied shapes themselves never change.
    expect(clip.shapes).toEqual([first, second]);
  });
});
