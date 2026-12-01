import { describe, expect, it } from "vitest";
import {
  HANDLE_HIT_RADIUS,
  HANDLE_SIZE,
  handleRect,
  isResizable,
  MIN_FONT_SIZE,
  MIN_RESIZE_EXTENT,
  SELECTION_PADDING,
  cloneShapes,
  frameZone,
  resizeScale,
  scaleShape,
  selectionFrame,
  skeletonBounds,
  textScaleFactor,
} from "./transform";
import type {
  BoxShape,
  FreehandShape,
  PolylineShape,
  SegmentShape,
  Shape,
  TextShape,
} from "./types";

const base = { color: "#ff3b30", width: 4, createdAt: 0, fade: false };

const stroke: FreehandShape = {
  ...base,
  id: "stroke",
  kind: "freehand",
  brush: "pen",
  points: [
    { x: 10, y: 10, pressure: 0.3 },
    { x: 30, y: 20, pressure: 0.7 },
  ],
};
const polyline: PolylineShape = {
  ...base,
  id: "poly",
  kind: "polyline",
  filled: true,
  points: [
    { x: 10, y: 10 },
    { x: 20, y: 30 },
  ],
};
const line: SegmentShape = {
  ...base,
  id: "line",
  kind: "line",
  from: { x: 10, y: 10 },
  to: { x: 30, y: 20 },
};
const arrow: SegmentShape = { ...line, id: "arrow", kind: "arrow" };
const rect: BoxShape = {
  ...base,
  id: "rect",
  kind: "rect",
  from: { x: 30, y: 30 },
  to: { x: 10, y: 10 },
};
const ellipse: BoxShape = { ...rect, id: "ellipse", kind: "ellipse" };
const text: TextShape = {
  ...base,
  id: "text",
  kind: "text",
  at: { x: 10, y: 10 },
  text: "hi",
  fontSize: 20,
  size: { width: 40, height: 25 },
};

const anchor = { x: 10, y: 10 };

describe("scaling shapes", () => {
  it("scales stroke points around the anchor and keeps pressure and width", () => {
    const scaled = scaleShape(stroke, anchor, 2, 3) as FreehandShape;
    expect(scaled.points).toEqual([
      { x: 10, y: 10, pressure: 0.3 },
      { x: 50, y: 40, pressure: 0.7 },
    ]);
    expect(scaled.width).toBe(stroke.width);
    expect(scaled.id).toBe(stroke.id);
  });

  it("scales polyline points and keeps the fill", () => {
    const scaled = scaleShape(polyline, anchor, 0.5, 2) as PolylineShape;
    expect(scaled.points).toEqual([
      { x: 10, y: 10 },
      { x: 15, y: 50 },
    ]);
    expect(scaled.filled).toBe(true);
    expect(scaled.width).toBe(4);
  });

  it("scales both ends of lines, arrows, rectangles and ellipses", () => {
    for (const shape of [line, arrow]) {
      const scaled = scaleShape(shape, anchor, 2, 2) as SegmentShape;
      expect(scaled.from).toEqual({ x: 10, y: 10 });
      expect(scaled.to).toEqual({ x: 50, y: 30 });
      expect(scaled.width).toBe(4);
    }
    for (const shape of [rect, ellipse]) {
      const scaled = scaleShape(shape, anchor, 1.5, 0.5) as BoxShape;
      expect(scaled.from).toEqual({ x: 40, y: 20 });
      expect(scaled.to).toEqual({ x: 10, y: 10 });
    }
  });

  it("mirrors the geometry for negative factors", () => {
    const scaled = scaleShape(line, anchor, -1, 1) as SegmentShape;
    expect(scaled.to).toEqual({ x: -10, y: 20 });
  });

  it("scales a text's font by the geometric mean and keeps its box centred", () => {
    expect(textScaleFactor(2, 8)).toBe(4);
    expect(textScaleFactor(-2, 2)).toBe(2);
    const scaled = scaleShape(text, anchor, 2, 2) as TextShape;
    expect(scaled.fontSize).toBe(40);
    expect(scaled.size).toEqual({ width: 80, height: 50 });
    // The old box 10..50 × 10..35 maps to 10..90 × 10..60.
    expect(scaled.at).toEqual({ x: 10, y: 10 });
    expect(scaled.width).toBe(4);
  });

  it("never mirrors text, only moves it", () => {
    const scaled = scaleShape(text, anchor, -1, 1) as TextShape;
    expect(scaled.fontSize).toBe(20);
    // Centre 30 → -10, so the box spans -30..10.
    expect(scaled.at).toEqual({ x: -30, y: 10 });
  });

  it("keeps text readable when scaled far down", () => {
    const scaled = scaleShape(text, anchor, 0.01, 0.01) as TextShape;
    expect(scaled.fontSize).toBe(MIN_FONT_SIZE);
    expect(scaled.size.width).toBeCloseTo(40 * (MIN_FONT_SIZE / 20));
  });
});

describe("the selection frame", () => {
  it("encloses the painted ink plus padding; the skeleton leaves width out", () => {
    const frame = selectionFrame([line, rect], new Set(["line", "rect"]));
    expect(frame?.skeleton).toEqual({ x: 10, y: 10, width: 20, height: 20 });
    const pad = 2 + SELECTION_PADDING;
    expect(frame?.box).toEqual({
      x: 10 - pad,
      y: 10 - pad,
      width: 20 + pad * 2,
      height: 20 + pad * 2,
    });
  });

  it("is null when nothing selected exists", () => {
    expect(selectionFrame([line], new Set(["gone"]))).toBeNull();
  });

  it("measures text by its box", () => {
    expect(skeletonBounds(text)).toEqual({
      x: 10,
      y: 10,
      width: 40,
      height: 25,
    });
  });

  const box = { x: 0, y: 0, width: 100, height: 60 };
  const frame = { box, skeleton: { x: 6, y: 6, width: 88, height: 48 } };

  it("finds the corner handles, also a little outside the box", () => {
    expect(frameZone(frame, { x: 0, y: 0 })).toBe("nw");
    expect(frameZone(frame, { x: 100 + HANDLE_HIT_RADIUS, y: -4 })).toBe("ne");
    expect(frameZone(frame, { x: 5, y: 58 })).toBe("sw");
    expect(frameZone(frame, { x: 95, y: 65 })).toBe("se");
  });

  it("treats the rest of the inside as the move handle", () => {
    expect(frameZone(frame, { x: 50, y: 30 })).toBe("move");
    expect(frameZone(frame, { x: 50, y: 0 })).toBe("move");
  });

  it("misses outside the box and beyond the handle radius", () => {
    expect(frameZone(frame, { x: 50, y: -1 })).toBeNull();
    expect(
      frameZone(frame, {
        x: -HANDLE_HIT_RADIUS - 1,
        y: -HANDLE_HIT_RADIUS - 1,
      }),
    ).toBeNull();
  });

  it("keeps the middle of a small box free to move it", () => {
    // A 16 px line: a 16 × 4 skeleton in a 28 × 16 box.
    const small = {
      box: { x: 0, y: 0, width: 28, height: 16 },
      skeleton: { x: 6, y: 6, width: 16, height: 4 },
    };
    expect(frameZone(small, { x: 14, y: 8 })).toBe("move");
    expect(frameZone(small, { x: 5, y: 8 })).toBe("move");
    // Handles reach a quarter of the short side inwards, fully outwards.
    expect(frameZone(small, { x: 4, y: 4 })).toBe("nw");
    expect(frameZone(small, { x: 5, y: 5 })).toBe("move");
    expect(frameZone(small, { x: -8, y: -8 })).toBe("nw");
    expect(frameZone(small, { x: 36, y: 22 })).toBe("se");
    // The drawn handle stays inside its hit area.
    expect(handleRect(small.box, "nw")).toEqual({
      x: -4,
      y: -4,
      width: 8,
      height: 8,
    });
    expect(handleRect(box, "se")).toEqual({
      x: 100 - HANDLE_SIZE / 2,
      y: 60 - HANDLE_SIZE / 2,
      width: HANDLE_SIZE,
      height: HANDLE_SIZE,
    });
  });

  it("has no handles when nothing could be resized, like a dot", () => {
    const dot = {
      box: { x: 0, y: 0, width: 12, height: 12 },
      skeleton: { x: 6, y: 6, width: 0, height: 0 },
    };
    expect(isResizable(dot)).toBe(false);
    expect(frameZone(dot, { x: 1, y: 1 })).toBe("move");
    expect(frameZone(dot, { x: -3, y: -3 })).toBeNull();
    expect(isResizable(frame)).toBe(true);
    const shrunk = {
      box: { x: 0, y: 0, width: 13, height: 13 },
      skeleton: {
        x: 6,
        y: 6,
        width: 0.9999999999999999,
        height: 0.9999999999999999,
      },
    };
    expect(isResizable(shrunk)).toBe(true);
  });
});

describe("resizing by a corner", () => {
  const skeleton = { x: 0, y: 0, width: 100, height: 50 };

  it("keeps the opposite corner fixed", () => {
    expect(resizeScale(skeleton, "se", 100, 50, false)).toEqual({
      anchor: { x: 0, y: 0 },
      sx: 2,
      sy: 2,
    });
    expect(resizeScale(skeleton, "nw", 50, 25, false)).toEqual({
      anchor: { x: 100, y: 50 },
      sx: 0.5,
      sy: 0.5,
    });
    expect(resizeScale(skeleton, "ne", 0, -50, false)).toEqual({
      anchor: { x: 0, y: 50 },
      sx: 1,
      sy: 2,
    });
  });

  it("keeps the aspect ratio with Shift, taking the larger factor", () => {
    expect(resizeScale(skeleton, "se", 100, 0, true)).toMatchObject({
      sx: 2,
      sy: 2,
    });
    expect(resizeScale(skeleton, "sw", 0, 100, true)).toMatchObject({
      anchor: { x: 100, y: 0 },
      sx: 3,
      sy: 3,
    });
  });

  it("mirrors when dragged past the opposite corner", () => {
    expect(resizeScale(skeleton, "se", -200, 0, false)).toMatchObject({
      sx: -1,
      sy: 1,
    });
    // Shift keeps each axis's own direction.
    expect(resizeScale(skeleton, "se", -300, 0, true)).toMatchObject({
      sx: -2,
      sy: 2,
    });
  });

  it("never collapses an axis to nothing", () => {
    const flat = resizeScale(skeleton, "se", -100, -50, false);
    expect(flat.sx).toBe(MIN_RESIZE_EXTENT / 100);
    expect(flat.sy).toBe(MIN_RESIZE_EXTENT / 50);
  });

  it("can still resize a selection shrunk to the minimum", () => {
    const tiny = {
      x: 0,
      y: 0,
      width: 0.9999999999999999,
      height: 0.9999999999999999,
    };
    expect(resizeScale(tiny, "se", 49, 49, false).sx).toBeCloseTo(50);
  });

  it("treats an axis thinner than the minimum like one without extent", () => {
    const thin = { x: 0, y: 0, width: MIN_RESIZE_EXTENT / 2, height: 50 };
    expect(resizeScale(thin, "se", 40, 50, false)).toMatchObject({
      sx: 1,
      sy: 2,
    });
  });

  it("leaves an axis without extent alone, or follows the other with Shift", () => {
    const vertical = { x: 10, y: 0, width: 0, height: 50 };
    expect(resizeScale(vertical, "se", 40, 50, false)).toMatchObject({
      sx: 1,
      sy: 2,
    });
    expect(resizeScale(vertical, "se", 40, 50, true)).toMatchObject({
      sx: 2,
      sy: 2,
    });
  });
});

describe("duplicating", () => {
  it("copies the listed shapes with new ids and a fresh createdAt", () => {
    const shapes: Shape[] = [line, rect, text];
    let next = 0;
    const copies = cloneShapes(
      shapes,
      new Set(["rect", "line"]),
      5,
      -5,
      () => `copy-${(next += 1)}`,
      1234,
    );
    expect(copies.map((shape) => shape.id)).toEqual(["copy-1", "copy-2"]);
    expect(copies[0]).toMatchObject({
      kind: "line",
      from: { x: 15, y: 5 },
      to: { x: 35, y: 15 },
      createdAt: 1234,
    });
    // The originals are untouched.
    expect(line.from).toEqual({ x: 10, y: 10 });
    expect(shapes).toEqual([line, rect, text]);
  });
});
