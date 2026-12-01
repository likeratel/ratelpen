import {
  arrowHead,
  arrowShaftEnd,
  ellipseOutline,
  normalizeRect,
  rectOutline,
} from "./geometry";
import { rectsIntersect, shapeBounds } from "./selection";
import { paintedWidth } from "./style";
import type {
  FreehandShape,
  Point,
  PolylineShape,
  PressurePoint,
  Rect,
  Shape,
} from "./types";

// The partial eraser: cuts strokes where a round eraser passed and keeps the
// pieces outside it as separate shapes. Pure; ids come from the caller.

/** Eraser diameter in CSS px for an ink width: 3·width + 12, kept within 16…96. */
export const ERASER_DIAMETER_PER_WIDTH = 3;
export const ERASER_DIAMETER_BASE = 12;
export const ERASER_DIAMETER_MIN = 16;
export const ERASER_DIAMETER_MAX = 96;
/** Pieces shorter than this (in CSS px of path) are dropped. */
export const MIN_PIECE_LENGTH = 1;
/** Eraser positions along a drag are this fraction of its radius apart. */
const SAMPLE_FRACTION = 0.25;
const EPSILON = 1e-9;
/**
 * Overlaps shorter than this (CSS px along the path) are ignored, so an
 * eraser that only grazes a stroke neither splits it nor adds an undo step.
 */
const MIN_CUT_LENGTH = 1e-3;
/** Endpoints closer than this make a path closed. */
const CLOSE_DISTANCE = 1e-6;

export function eraserDiameter(width: number): number {
  const wanted = ERASER_DIAMETER_PER_WIDTH * width + ERASER_DIAMETER_BASE;
  return Math.min(ERASER_DIAMETER_MAX, Math.max(ERASER_DIAMETER_MIN, wanted));
}

/**
 * Eraser centres from `from` to `to` (both included), close enough together
 * that the circles leave no gap, so fast drags erase a continuous band.
 */
export function eraserPath(from: Point, to: Point, radius: number): Point[] {
  const step = Math.max(radius * SAMPLE_FRACTION, 0.5);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const count = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: count + 1 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / count,
    y: from.y + ((to.y - from.y) * i) / count,
  }));
}

type Interval = readonly [number, number];

/** Parameters t in [0, 1] of segment p→q that lie inside a circle. */
function insideCircle(
  p: Point,
  q: Point,
  centre: Point,
  radius: number,
): Interval | null {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const fx = p.x - centre.x;
  const fy = p.y - centre.y;
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - radius * radius;
  if (a < EPSILON) return c <= 0 ? [0, 1] : null;
  const b = 2 * (fx * dx + fy * dy);
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  const start = Math.max(0, (-b - root) / (2 * a));
  const end = Math.min(1, (-b + root) / (2 * a));
  return start <= end ? [start, end] : null;
}

/** The parts of segment p→q outside every circle, in order. */
function keptIntervals(
  p: Point,
  q: Point,
  centres: readonly Point[],
  radius: number,
): Interval[] {
  const length = Math.hypot(q.x - p.x, q.y - p.y);
  const removed = centres
    .map((centre) => insideCircle(p, q, centre, radius))
    .filter(
      (interval): interval is Interval =>
        interval !== null &&
        (length < EPSILON ||
          (interval[1] - interval[0]) * length >= MIN_CUT_LENGTH),
    )
    .sort((x, y) => x[0] - y[0]);
  const kept: Interval[] = [];
  let cursor = 0;
  for (const [start, end] of removed) {
    if (start > cursor) kept.push([cursor, start]);
    cursor = Math.max(cursor, end);
  }
  if (cursor < 1) kept.push([cursor, 1]);
  return kept;
}

function pathLength(points: readonly Point[]): number {
  return points
    .slice(1)
    .reduce(
      (sum, point, i) =>
        sum + Math.hypot(point.x - points[i].x, point.y - points[i].y),
      0,
    );
}

type Lerp<P> = (a: P, b: P, t: number) => P;

export interface CutResult<P> {
  /** False when the eraser did not reach the path at all. */
  readonly changed: boolean;
  readonly pieces: readonly (readonly P[])[];
}

/**
 * Cuts a polyline with circles of `radius` around `centres`. A closed path
 * (first point equal to the last) keeps its pieces joined across the start.
 */
export function cutPath<P extends Point>(
  points: readonly P[],
  centres: readonly Point[],
  radius: number,
  lerp: Lerp<P>,
): CutResult<P> {
  if (points.length === 0) return { changed: false, pieces: [] };
  if (points.length === 1) {
    const [only] = points;
    const covered = centres.some(
      (c) => Math.hypot(only.x - c.x, only.y - c.y) <= radius,
    );
    return covered
      ? { changed: true, pieces: [] }
      : { changed: false, pieces: [points] };
  }
  const pieces: P[][] = [];
  // The piece still growing at the end of the previous segment, if any.
  let open: P[] | null = null;
  let changed = false;
  let startsAtFirst = false;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p = points[i];
    const q = points[i + 1];
    const kept = keptIntervals(p, q, centres, radius);
    const whole = kept.length === 1 && kept[0][0] === 0 && kept[0][1] === 1;
    if (!whole) changed = true;
    if (kept.length === 0) open = null;
    for (const [start, end] of kept) {
      let piece: P[];
      if (start > 0 || open === null) {
        piece = [start === 0 ? p : lerp(p, q, start)];
        pieces.push(piece);
        if (i === 0 && start === 0) startsAtFirst = true;
      } else {
        piece = open;
      }
      piece.push(end === 1 ? q : lerp(p, q, end));
      open = end < 1 ? null : piece;
    }
  }
  if (!changed) return { changed: false, pieces: [points] };
  const first = points[0];
  const final = points[points.length - 1];
  const closed =
    Math.hypot(first.x - final.x, first.y - final.y) < CLOSE_DISTANCE;
  const wraps = closed && startsAtFirst && open !== null && pieces.length > 1;
  const joined = wraps
    ? [
        [...pieces[pieces.length - 1], ...pieces[0].slice(1)],
        ...pieces.slice(1, -1),
      ]
    : pieces;
  return {
    changed: true,
    pieces: joined.filter((piece) => pathLength(piece) >= MIN_PIECE_LENGTH),
  };
}

const lerpPoint: Lerp<Point> = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

const lerpPressure: Lerp<PressurePoint> = (a, b, t) => ({
  ...lerpPoint(a, b, t),
  pressure: a.pressure + (b.pressure - a.pressure) * t,
});

type PolylinePart = Omit<PolylineShape, "id">;

/** A line, arrow, rectangle or ellipse as the polylines it paints. */
function asPolylines(shape: Shape): PolylinePart[] {
  const base = {
    color: shape.color,
    width: shape.width,
    createdAt: shape.createdAt,
    fade: shape.fade,
    kind: "polyline" as const,
    filled: false,
  };
  switch (shape.kind) {
    case "line":
      return [{ ...base, points: [shape.from, shape.to] }];
    case "arrow": {
      const [left, right] = arrowHead(shape.from, shape.to, shape.width);
      const shaftEnd = arrowShaftEnd(shape.from, shape.to, shape.width);
      return [
        { ...base, points: [shape.from, shaftEnd] },
        { ...base, points: [shape.to, left, right, shape.to], filled: true },
      ];
    }
    case "rect":
      return [
        { ...base, points: rectOutline(normalizeRect(shape.from, shape.to)) },
      ];
    case "ellipse":
      return [
        {
          ...base,
          points: ellipseOutline(normalizeRect(shape.from, shape.to)),
        },
      ];
    case "polyline":
      return [shape];
    case "freehand":
    case "text":
      return [];
  }
}

function boundsAround(centres: readonly Point[], radius: number): Rect {
  const xs = centres.map((c) => c.x);
  const ys = centres.map((c) => c.y);
  const left = Math.min(...xs) - radius;
  const top = Math.min(...ys) - radius;
  return {
    x: left,
    y: top,
    width: Math.max(...xs) + radius - left,
    height: Math.max(...ys) + radius - top,
  };
}

function cutFreehand(
  shape: FreehandShape,
  centres: readonly Point[],
  reach: number,
  nextId: () => string,
): Shape[] | null {
  const result = cutPath(shape.points, centres, reach, lerpPressure);
  if (!result.changed) return null;
  return result.pieces.map((points) => ({ ...shape, id: nextId(), points }));
}

/**
 * What remains of `shape` after an eraser of `radius` passed over `centres`,
 * or null when the eraser did not touch it. Text is never cut. The ink's
 * half width counts, so the cut ends where the painted ink leaves the eraser.
 */
export function eraseFromShape(
  shape: Shape,
  centres: readonly Point[],
  radius: number,
  nextId: () => string,
): Shape[] | null {
  if (shape.kind === "text" || centres.length === 0) return null;
  const reach = radius + paintedWidth(shape) / 2;
  if (!rectsIntersect(shapeBounds(shape), boundsAround(centres, radius)))
    return null;
  if (shape.kind === "freehand")
    return cutFreehand(shape, centres, reach, nextId);
  const parts = asPolylines(shape);
  const cuts = parts.map((part) =>
    cutPath(part.points, centres, reach, lerpPoint),
  );
  if (!cuts.some((cut) => cut.changed)) return null;
  return parts.flatMap((part, i) => {
    const cut = cuts[i];
    if (!cut.changed) return [{ ...part, id: nextId() }];
    return cut.pieces.map((points) => ({
      ...part,
      id: nextId(),
      points,
      filled: false,
    }));
  });
}

/**
 * Applies one eraser move to every shape. `pieces` holds what earlier moves of
 * the same drag left of each original shape (by original id); the result adds
 * this move. Shapes the eraser has not reached are not listed.
 */
export function eraseAlong(
  shapes: readonly Shape[],
  pieces: ReadonlyMap<string, readonly Shape[]>,
  centres: readonly Point[],
  radius: number,
  nextId: () => string,
): ReadonlyMap<string, readonly Shape[]> {
  const next = new Map(pieces);
  shapes.forEach((shape) => {
    const current = pieces.get(shape.id) ?? [shape];
    let touched = false;
    const after = current.flatMap((piece) => {
      const cut = eraseFromShape(piece, centres, radius, nextId);
      if (cut === null) return [piece];
      touched = true;
      return cut;
    });
    if (touched) next.set(shape.id, after);
  });
  return next;
}
