import { normalizeRect, textBox } from "./geometry";
import { shapeBounds, translateShape } from "./selection";
import type { Point, Rect, Shape } from "./types";

// The selection frame (the box around everything selected) and what its
// handles do: hit testing, scaling and duplicating shapes. Pure.

/** Space between the selected ink and the frame drawn around it, in CSS px. */
export const SELECTION_PADDING = 4;
/** How far from a frame corner a press still grabs its handle, in CSS px. */
export const HANDLE_HIT_RADIUS = 10;
/** Side of the square drawn on each frame corner, in CSS px. */
export const HANDLE_SIZE = 9;
/**
 * Inside a small box, handles reach at most this share of its shorter side,
 * so the middle always moves the selection.
 */
export const HANDLE_MAX_SHARE = 0.25;
/**
 * A resize never makes the selection thinner than this on an axis that had
 * extent, so it can always be scaled back. Dragging past the opposite corner
 * mirrors the selection instead.
 */
export const MIN_RESIZE_EXTENT = 1;
/** Float slack when comparing an extent with `MIN_RESIZE_EXTENT`. */
const EXTENT_TOLERANCE = 1e-6;
/** Scaled text never gets smaller than this, in CSS px. */
export const MIN_FONT_SIZE = 4;

export type Corner = "nw" | "ne" | "sw" | "se";
export const CORNERS: readonly Corner[] = ["nw", "ne", "sw", "se"];

/** Where a press lands on the frame: a corner handle or the inside. */
export type FrameZone = Corner | "move";

export interface SelectionFrame {
  /** What is drawn and hit tested: the ink's bounds plus padding. */
  readonly box: Rect;
  /**
   * The bounds of the geometry alone (points, ends, text boxes), without the
   * stroke width. Resizing maps this box, since widths do not scale.
   */
  readonly skeleton: Rect;
}

function boundsOf(points: readonly Point[]): Rect {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    x: left,
    y: top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}

/** The geometry's bounds, without the painted width. */
export function skeletonBounds(shape: Shape): Rect {
  switch (shape.kind) {
    case "freehand":
    case "polyline":
      return boundsOf(shape.points);
    case "text":
      return textBox(shape.at, shape.size);
    default:
      return normalizeRect(shape.from, shape.to);
  }
}

export function unionRects(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  return boundsOf(
    rects.flatMap((rect) => [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
    ]),
  );
}

function padded(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + by * 2,
    height: rect.height + by * 2,
  };
}

/** The frame around the listed shapes, or null when none of them exists. */
export function selectionFrame(
  shapes: readonly Shape[],
  ids: ReadonlySet<string>,
): SelectionFrame | null {
  const selected = shapes.filter((shape) => ids.has(shape.id));
  const bounds = unionRects(selected.map(shapeBounds));
  const skeleton = unionRects(selected.map(skeletonBounds));
  if (!bounds || !skeleton) return null;
  return { box: padded(bounds, SELECTION_PADDING), skeleton };
}

export function cornerPoint(rect: Rect, corner: Corner): Point {
  return {
    x: corner === "nw" || corner === "sw" ? rect.x : rect.x + rect.width,
    y: corner === "nw" || corner === "ne" ? rect.y : rect.y + rect.height,
  };
}

const OPPOSITE: Readonly<Record<Corner, Corner>> = {
  nw: "se",
  ne: "sw",
  sw: "ne",
  se: "nw",
};

export function oppositeCorner(corner: Corner): Corner {
  return OPPOSITE[corner];
}

/** True when a resize can change anything: the geometry has some extent. */
export function isResizable(frame: SelectionFrame): boolean {
  return (
    frame.skeleton.width >= MIN_RESIZE_EXTENT - EXTENT_TOLERANCE ||
    frame.skeleton.height >= MIN_RESIZE_EXTENT - EXTENT_TOLERANCE
  );
}

/** How far a handle may reach into the box, so its middle stays a move area. */
function inwardLimit(box: Rect): number {
  return Math.min(box.width, box.height) * HANDLE_MAX_SHARE;
}

/** The square drawn on a corner; it never covers more than its hit area. */
export function handleRect(box: Rect, corner: Corner): Rect {
  const half = Math.min(HANDLE_SIZE / 2, inwardLimit(box));
  const at = cornerPoint(box, corner);
  return { x: at.x - half, y: at.y - half, width: half * 2, height: half * 2 };
}

/**
 * Distance from a corner when `p` is within its handle's hit area, else null.
 * The area reaches `HANDLE_HIT_RADIUS` outwards but only `inwardLimit` into
 * the box.
 */
function handleDistance(box: Rect, corner: Corner, p: Point): number | null {
  const at = cornerPoint(box, corner);
  const inward = Math.min(HANDLE_HIT_RADIUS, inwardLimit(box));
  const reach = (offset: number, inwardSign: number) =>
    offset * inwardSign > 0
      ? Math.abs(offset) <= inward
      : Math.abs(offset) <= HANDLE_HIT_RADIUS;
  const west = corner === "nw" || corner === "sw";
  const north = corner === "nw" || corner === "ne";
  const dx = p.x - at.x;
  const dy = p.y - at.y;
  if (!reach(dx, west ? 1 : -1) || !reach(dy, north ? 1 : -1)) return null;
  return Math.max(Math.abs(dx), Math.abs(dy));
}

/**
 * What a press at `p` grabs: the nearest corner handle (see `handleDistance`;
 * none when the selection cannot be resized, e.g. a dot), else the inside of
 * the box, else nothing.
 */
export function frameZone(frame: SelectionFrame, p: Point): FrameZone | null {
  const { box } = frame;
  if (isResizable(frame)) {
    const hits = CORNERS.flatMap((corner) => {
      const distance = handleDistance(box, corner, p);
      return distance === null ? [] : [{ corner, distance }];
    });
    const nearest = hits.reduce<(typeof hits)[number] | null>(
      (best, next) =>
        best === null || next.distance < best.distance ? next : best,
      null,
    );
    if (nearest) return nearest.corner;
  }
  const inside =
    p.x >= box.x &&
    p.x <= box.x + box.width &&
    p.y >= box.y &&
    p.y <= box.y + box.height;
  return inside ? "move" : null;
}

export interface Scale {
  /** The fixed point: the skeleton's corner opposite the dragged one. */
  readonly anchor: Point;
  readonly sx: number;
  readonly sy: number;
}

export const IDENTITY_SCALE_FACTOR = 1;

/** New extent on one axis, kept at least `MIN_RESIZE_EXTENT` away from 0. */
function axisScale(from: number, to: number): number | null {
  // Too thin to scale without a jump: leave the axis alone.
  if (Math.abs(from) < MIN_RESIZE_EXTENT - EXTENT_TOLERANCE) return null;
  const sign = Math.sign(to) || Math.sign(from);
  const extent = Math.max(Math.abs(to), MIN_RESIZE_EXTENT);
  return (sign * extent) / from;
}

/**
 * The scale that moves the skeleton's `corner` by (`dx`, `dy`) while its
 * opposite corner stays put. With `keepAspect` both axes take the larger
 * factor (each keeps its own sign, so a drag across still mirrors). An axis
 * without extent (a straight vertical line has no width) cannot be scaled; it
 * keeps factor 1, or follows the other axis with `keepAspect`.
 */
export function resizeScale(
  skeleton: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  keepAspect: boolean,
): Scale {
  const anchor = cornerPoint(skeleton, oppositeCorner(corner));
  const grabbed = cornerPoint(skeleton, corner);
  const rawX = axisScale(grabbed.x - anchor.x, grabbed.x + dx - anchor.x);
  const rawY = axisScale(grabbed.y - anchor.y, grabbed.y + dy - anchor.y);
  if (!keepAspect)
    return {
      anchor,
      sx: rawX ?? IDENTITY_SCALE_FACTOR,
      sy: rawY ?? IDENTITY_SCALE_FACTOR,
    };
  const magnitudes = [rawX, rawY]
    .filter((factor): factor is number => factor !== null)
    .map(Math.abs);
  const uniform =
    magnitudes.length > 0 ? Math.max(...magnitudes) : IDENTITY_SCALE_FACTOR;
  return {
    anchor,
    sx: Math.sign(rawX ?? 1) * uniform,
    sy: Math.sign(rawY ?? 1) * uniform,
  };
}

function scalePoint<P extends Point>(
  point: P,
  anchor: Point,
  sx: number,
  sy: number,
): P {
  return {
    ...point,
    x: anchor.x + (point.x - anchor.x) * sx,
    y: anchor.y + (point.y - anchor.y) * sy,
  };
}

/**
 * Text keeps its proportions: its font grows by the geometric mean
 * sqrt(|sx·sy|) of the two factors (the factor that keeps its area right), and
 * its box stays centred on where the scale takes the old box's centre. Text is
 * never mirrored, only moved.
 */
export function textScaleFactor(sx: number, sy: number): number {
  return Math.sqrt(Math.abs(sx * sy));
}

/**
 * A copy of the shape scaled by (`sx`, `sy`) around `anchor`; the id stays.
 * Stroke widths are not scaled. Negative factors mirror the geometry.
 */
export function scaleShape(
  shape: Shape,
  anchor: Point,
  sx: number,
  sy: number,
): Shape {
  const map = <P extends Point>(point: P) => scalePoint(point, anchor, sx, sy);
  switch (shape.kind) {
    case "freehand":
      return { ...shape, points: shape.points.map(map) };
    case "polyline":
      return { ...shape, points: shape.points.map(map) };
    case "text": {
      const fontSize = Math.max(
        MIN_FONT_SIZE,
        shape.fontSize * textScaleFactor(sx, sy),
      );
      const factor = fontSize / shape.fontSize;
      const size = {
        width: shape.size.width * factor,
        height: shape.size.height * factor,
      };
      const centre = map({
        x: shape.at.x + shape.size.width / 2,
        y: shape.at.y + shape.size.height / 2,
      });
      return {
        ...shape,
        fontSize,
        size,
        at: { x: centre.x - size.width / 2, y: centre.y - size.height / 2 },
      };
    }
    default:
      return { ...shape, from: map(shape.from), to: map(shape.to) };
  }
}

/**
 * Copies of the listed shapes (in drawing order) moved by (`dx`, `dy`), with
 * new ids and `createdAt` set to `now`, so fading copies get a full lifetime.
 */
export function cloneShapes(
  shapes: readonly Shape[],
  ids: ReadonlySet<string>,
  dx: number,
  dy: number,
  nextId: () => string,
  now: number,
): Shape[] {
  return shapes
    .filter((shape) => ids.has(shape.id))
    .map((shape) => ({
      ...translateShape(shape, dx, dy),
      id: nextId(),
      createdAt: now,
    }));
}
