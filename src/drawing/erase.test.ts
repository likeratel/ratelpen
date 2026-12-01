import { describe, expect, it } from "vitest";
import { addShape, emptyDocument, replaceWithPieces, undo } from "./document";
import {
  ERASER_DIAMETER_MAX,
  ERASER_DIAMETER_MIN,
  cutPath,
  eraseAlong,
  eraseFromShape,
  eraserDiameter,
  eraserPath,
} from "./erase";
import { createIdGenerator } from "./draft";
import { ellipseOutline } from "./geometry";
import type {
  FreehandShape,
  Point,
  PolylineShape,
  Shape,
  TextShape,
} from "./types";

const base = {
  color: "#ff3b30",
  width: 4,
  createdAt: 1234,
  fade: true,
};

/** A horizontal pen stroke from x=0 to x=200 at y=0, a point every 10 px. */
function stroke(brush: "pen" | "highlighter" = "pen"): FreehandShape {
  return {
    ...base,
    id: "s",
    kind: "freehand",
    brush,
    points: Array.from({ length: 21 }, (_, i) => ({
      x: i * 10,
      y: 0,
      pressure: 0.5,
    })),
  };
}

function xsOf(shape: Shape): number[] {
  if (shape.kind !== "freehand" && shape.kind !== "polyline")
    throw new Error(`Not a path: ${shape.kind}`);
  return shape.points.map((point) => point.x);
}

const at = (x: number, y = 0): Point => ({ x, y });
const ids = () => createIdGenerator("piece");
const RADIUS = 10;

describe("eraser size", () => {
  it("grows with the ink width within limits", () => {
    expect(eraserDiameter(4)).toBe(24);
    expect(eraserDiameter(1)).toBe(ERASER_DIAMETER_MIN);
    expect(eraserDiameter(40)).toBe(ERASER_DIAMETER_MAX);
  });
});

describe("cutting a stroke", () => {
  it("splits a stroke erased in the middle into two pieces", () => {
    const pieces = eraseFromShape(stroke(), [at(100)], RADIUS, ids());
    expect(pieces).toHaveLength(2);
    const [left, right] = pieces ?? [];
    // Radius 10 plus half the 4 px ink: the cut ends 12 px from the centre.
    expect(Math.max(...xsOf(left))).toBeCloseTo(88);
    expect(Math.min(...xsOf(right))).toBeCloseTo(112);
    expect(Math.min(...xsOf(left))).toBe(0);
    expect(Math.max(...xsOf(right))).toBe(200);
  });

  it("keeps colour, width, brush and fade timing, with new ids", () => {
    const pieces = eraseFromShape(
      stroke("highlighter"),
      [at(100)],
      RADIUS,
      ids(),
    );
    expect(pieces?.map((piece) => piece.id)).toEqual(["piece-1", "piece-2"]);
    pieces?.forEach((piece) => {
      expect(piece).toMatchObject({
        ...base,
        kind: "freehand",
        brush: "highlighter",
      });
    });
  });

  it("reaches further into a highlighter, which paints three times as wide", () => {
    const [left] = eraseFromShape(
      stroke("highlighter"),
      [at(100)],
      RADIUS,
      ids(),
    ) ?? [stroke()];
    expect(Math.max(...xsOf(left))).toBeCloseTo(84);
  });

  it("shortens a stroke erased at one end", () => {
    const pieces = eraseFromShape(stroke(), [at(200)], RADIUS, ids());
    expect(pieces).toHaveLength(1);
    expect(Math.max(...xsOf(pieces?.[0] ?? stroke()))).toBeCloseTo(188);
  });

  it("removes a stroke erased completely", () => {
    const centres = eraserPath(at(-20), at(220), RADIUS);
    expect(eraseFromShape(stroke(), centres, RADIUS, ids())).toEqual([]);
  });

  it("leaves a stroke the eraser does not reach", () => {
    expect(eraseFromShape(stroke(), [at(100, 50)], RADIUS, ids())).toBeNull();
  });

  it("drops leftovers shorter than a pixel", () => {
    const short: FreehandShape = {
      ...stroke(),
      points: [
        { x: 0, y: 0, pressure: 0.5 },
        { x: 12.5, y: 0, pressure: 0.5 },
      ],
    };
    expect(eraseFromShape(short, [at(0)], RADIUS, ids())).toEqual([]);
  });

  it("interpolates a fast drag so nothing between two samples survives", () => {
    const pieces = eraseAlong(
      [stroke()],
      new Map(),
      eraserPath(at(50, -100), at(50, 100), RADIUS),
      RADIUS,
      ids(),
    );
    const left = pieces.get("s") ?? [];
    expect(left).toHaveLength(2);
    expect(Math.max(...xsOf(left[0]))).toBeCloseTo(38, 0);
    expect(Math.min(...xsOf(left[1]))).toBeCloseTo(62, 0);
  });

  it("keeps cutting the pieces of the same drag", () => {
    const first = eraseAlong([stroke()], new Map(), [at(50)], RADIUS, ids());
    const second = eraseAlong([stroke()], first, [at(150)], RADIUS, ids());
    expect(second.get("s")).toHaveLength(3);
  });
});

describe("cutting other shapes", () => {
  const twoPoint = (
    kind: "line" | "arrow" | "rect" | "ellipse",
    from: Point,
    to: Point,
  ): Shape => ({ ...base, id: "x", kind, from, to });

  it("turns a line into two polylines", () => {
    const line = twoPoint("line", at(0), at(200));
    const pieces = eraseFromShape(line, [at(100)], RADIUS, ids()) ?? [];
    expect(pieces.map((piece) => piece.kind)).toEqual(["polyline", "polyline"]);
    expect(xsOf(pieces[0])).toEqual([0, 88]);
  });

  it("opens a rectangle into one path that still turns the corners", () => {
    const rect = twoPoint("rect", at(0, 0), at(100, 100));
    const pieces = eraseFromShape(rect, [at(50, 100)], RADIUS, ids()) ?? [];
    // Cut in the bottom side only: one path around the other three sides.
    expect(pieces).toHaveLength(1);
    const path = pieces[0] as PolylineShape;
    expect(path.points.length).toBe(6);
    expect(path.points).toContainEqual(at(0, 0));
    expect(path.points).toContainEqual(at(100, 0));
    expect(path.filled).toBe(false);
  });

  it("opens an ellipse where it was erased", () => {
    const ellipse = twoPoint("ellipse", at(0, 0), at(200, 100));
    const pieces = eraseFromShape(ellipse, [at(200, 50)], RADIUS, ids()) ?? [];
    expect(pieces).toHaveLength(1);
    expect(pieces[0].kind).toBe("polyline");
    const xs = xsOf(pieces[0]);
    expect(Math.max(...xs)).toBeLessThan(200);
  });

  it("splits an arrow into its shaft and its head, keeping a whole head filled", () => {
    const arrow = twoPoint("arrow", at(0), at(200));
    const pieces = (eraseFromShape(arrow, [at(60)], RADIUS, ids()) ??
      []) as PolylineShape[];
    expect(pieces).toHaveLength(3);
    const head = pieces[2];
    expect(head.filled).toBe(true);
    expect(head.points[0]).toEqual(at(200));
    expect(pieces[0].filled).toBe(false);
  });

  it("does not touch text", () => {
    const text: TextShape = {
      ...base,
      id: "t",
      kind: "text",
      at: at(0),
      text: "hi",
      fontSize: 24,
      size: { width: 40, height: 30 },
    };
    expect(eraseFromShape(text, [at(10, 10)], RADIUS, ids())).toBeNull();
  });
});

describe("cutPath", () => {
  const lerp = (a: Point, b: Point, t: number): Point => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });

  it("reports an untouched path as unchanged", () => {
    const points = [at(0), at(100)];
    expect(cutPath(points, [at(50, 50)], 5, lerp)).toEqual({
      changed: false,
      pieces: [points],
    });
  });

  it("removes a dot under the eraser", () => {
    expect(cutPath([at(0)], [at(1)], 5, lerp)).toEqual({
      changed: true,
      pieces: [],
    });
  });
});

describe("erasing in the document", () => {
  it("is one undo step that brings back the original exactly", () => {
    const original = stroke();
    const doc = addShape(emptyDocument, original);
    const pieces = eraseAlong(doc.shapes, new Map(), [at(100)], RADIUS, ids());
    const erased = replaceWithPieces(doc, pieces);
    expect(erased.shapes).toHaveLength(2);
    expect(erased.past).toHaveLength(doc.past.length + 1);
    const restored = undo(erased);
    expect(restored.shapes).toEqual([original]);
    expect(restored.shapes[0]).toBe(original);
  });

  it("keeps the stacking order", () => {
    const below = { ...stroke(), id: "below" };
    const above = {
      ...stroke(),
      id: "above",
      points: [
        { x: 0, y: 50, pressure: 0.5 },
        { x: 10, y: 50, pressure: 0.5 },
      ],
    };
    const doc = addShape(addShape(emptyDocument, below), above);
    const pieces = eraseAlong(doc.shapes, new Map(), [at(100)], RADIUS, ids());
    const order = replaceWithPieces(doc, pieces).shapes.map((s) => s.id);
    expect(order[order.length - 1]).toBe("above");
  });
});

describe("review cases", () => {
  const twoPoint = (
    kind: "line" | "arrow" | "rect" | "ellipse",
    from: Point,
    to: Point,
  ): Shape => ({ ...base, id: "x", kind, from, to });

  it("closes an ellipse outline exactly, even off the pixel grid", () => {
    const outline = ellipseOutline({ x: 0, y: -40, width: 1000, height: 100 });
    expect(outline[outline.length - 1]).toEqual(outline[0]);
    const ellipse = twoPoint("ellipse", at(0, -40), at(1000, 60));
    // Centre y = 10, radius y = 50: one cut at the bottom leaves one arc.
    const pieces = eraseFromShape(ellipse, [at(500, 60)], RADIUS, ids());
    expect(pieces).toHaveLength(1);
  });

  it("interpolates pressure where a stroke is cut", () => {
    const ramp: FreehandShape = {
      ...stroke(),
      points: [
        { x: 0, y: 0, pressure: 0 },
        { x: 200, y: 0, pressure: 1 },
      ],
    };
    const [left, right] = (eraseFromShape(ramp, [at(100)], RADIUS, ids()) ??
      []) as FreehandShape[];
    expect(left.points[1].x).toBeCloseTo(88);
    expect(left.points[1].pressure).toBeCloseTo(0.44);
    expect(right.points[0].pressure).toBeCloseTo(0.56);
  });

  it("joins the pieces of a rectangle cut just before its start corner", () => {
    const rect = twoPoint("rect", at(0, 0), at(100, 100));
    // The outline starts at the top-left corner and ends there via the left side.
    const pieces = (eraseFromShape(rect, [at(0, 50)], RADIUS, ids()) ??
      []) as PolylineShape[];
    expect(pieces).toHaveLength(1);
    const [path] = pieces;
    expect(path.points[0].x).toBeCloseTo(0);
    expect(path.points[0].y).toBeCloseTo(38);
    expect(path.points[path.points.length - 1].y).toBeCloseTo(62);
    expect(path.points).toContainEqual(at(0, 0));
    expect(path.points).toContainEqual(at(100, 100));
  });

  it("unfills an arrow head that is only partly cut and leaves the shaft whole", () => {
    const arrow = twoPoint("arrow", at(0), at(200));
    // Width 4: head length 12, barbs 30° off the shaft; erase one barb tip.
    const barb = {
      x: 200 - 12 * Math.cos(Math.PI / 6),
      y: -12 * Math.sin(Math.PI / 6),
    };
    const pieces = (eraseFromShape(arrow, [barb], 1, ids()) ??
      []) as PolylineShape[];
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces[0].points).toEqual([at(0), at(194)]);
    expect(pieces.slice(1).every((piece) => !piece.filled)).toBe(true);
  });

  it("ignores an eraser that only grazes the ink", () => {
    // Radius 10 + half of 4 px = 12: a centre 12 px away just touches.
    expect(eraseFromShape(stroke(), [at(100, 12)], RADIUS, ids())).toBeNull();
  });
});
