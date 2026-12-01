import { normalizeRect } from "../drawing/geometry";
import { pickShape, shapesInRect, toggleId } from "../drawing/selection";
import {
  frameZone,
  resizeScale,
  type Corner,
  type SelectionFrame,
} from "../drawing/transform";
import type { Point, Rect, Shape } from "../drawing/types";

// Selection gestures, pure state transitions. In select mode (the select tool
// or Space held) a click picks a shape, dragging a shape moves the selection
// and dragging over empty space rubber-bands. In every tool the frame around
// an existing selection is its handle: the inside moves it (Alt: a copy), the
// corners resize it.

export const NO_SELECTION: ReadonlySet<string> = new Set();

/**
 * How far (CSS px) the pointer must travel before a press on the selection
 * moves, copies or resizes it; less is a click, so a jittery click changes
 * nothing.
 */
export const DRAG_THRESHOLD = 3;

export interface MoveGesture {
  readonly type: "move";
  readonly pointerId: number;
  readonly start: Point;
  /** The shape under the press, if any; a click without a drag picks it. */
  readonly hitId: string | null;
  readonly ids: ReadonlySet<string>;
  /** Alt was held: the drop adds moved copies and leaves the originals. */
  readonly copy: boolean;
  /** The pointer has passed `DRAG_THRESHOLD`; until then dx and dy stay 0. */
  readonly dragged: boolean;
  readonly dx: number;
  readonly dy: number;
}

export interface ResizeGesture {
  readonly type: "resize";
  readonly pointerId: number;
  readonly start: Point;
  readonly corner: Corner;
  readonly ids: ReadonlySet<string>;
  /** The selection's geometry bounds when the drag began. */
  readonly skeleton: Rect;
  /** Last pointer position, to re-apply Shift when only Shift changes. */
  readonly last: Point;
  readonly keepAspect: boolean;
  /** The pointer has passed `DRAG_THRESHOLD`; until then the scale stays 1. */
  readonly dragged: boolean;
  readonly anchor: Point;
  readonly sx: number;
  readonly sy: number;
}

export interface MarqueeGesture {
  readonly type: "marquee";
  readonly pointerId: number;
  readonly start: Point;
  /** Selection kept from before the drag (Shift adds to it). */
  readonly base: ReadonlySet<string>;
  readonly rect: Rect | null;
}

export type SelectGesture = MoveGesture | ResizeGesture | MarqueeGesture;

export interface SelectStart {
  readonly selection: ReadonlySet<string>;
  /** Null when the press only toggled a shape (Shift+click). */
  readonly gesture: SelectGesture | null;
}

export interface SelectPress {
  readonly point: Point;
  readonly pointerId: number;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

function moveGesture(
  press: SelectPress,
  ids: ReadonlySet<string>,
  hitId: string | null,
): MoveGesture {
  return {
    type: "move",
    pointerId: press.pointerId,
    start: press.point,
    hitId,
    ids,
    copy: press.altKey,
    dragged: false,
    dx: 0,
    dy: 0,
  };
}

function resizeGesture(
  press: SelectPress,
  frame: SelectionFrame,
  corner: Corner,
  ids: ReadonlySet<string>,
): ResizeGesture {
  return {
    type: "resize",
    pointerId: press.pointerId,
    start: press.point,
    corner,
    ids,
    skeleton: frame.skeleton,
    last: press.point,
    keepAspect: press.shiftKey,
    dragged: false,
    anchor: { x: frame.skeleton.x, y: frame.skeleton.y },
    sx: 1,
    sy: 1,
  };
}

/**
 * A press on the frame of the current selection, in any tool: a corner
 * resizes, the inside moves. Null when the press misses the frame (or nothing
 * is selected), so the tool does its normal job.
 */
export function startOnFrame(
  frame: SelectionFrame | null,
  selection: ReadonlySet<string>,
  press: SelectPress,
): MoveGesture | ResizeGesture | null {
  if (!frame || selection.size === 0) return null;
  const zone = frameZone(frame, press.point);
  if (zone === null) return null;
  if (zone === "move") return moveGesture(press, selection, null);
  return resizeGesture(press, frame, zone, selection);
}

/** What a press means in select mode, given what is under the pointer. */
export function startSelect(
  shapes: readonly Shape[],
  selection: ReadonlySet<string>,
  press: SelectPress,
  frame: SelectionFrame | null = null,
): SelectStart {
  const { point, shiftKey } = press;
  // A handle wins over whatever ink lies under it.
  const onFrame = startOnFrame(frame, selection, press);
  if (onFrame?.type === "resize") return { selection, gesture: onFrame };
  const hit = pickShape(shapes, point);
  if (hit && shiftKey)
    return { selection: toggleId(selection, hit.id), gesture: null };
  if (onFrame)
    return {
      selection,
      gesture: moveGesture(press, selection, hit?.id ?? null),
    };
  if (hit) {
    const ids = selection.has(hit.id) ? selection : new Set([hit.id]);
    return { selection: ids, gesture: moveGesture(press, ids, hit.id) };
  }
  const base = shiftKey ? selection : NO_SELECTION;
  return {
    selection: base,
    gesture: {
      type: "marquee",
      pointerId: press.pointerId,
      start: point,
      base,
      rect: null,
    },
  };
}

function passedThreshold(
  gesture: MoveGesture | ResizeGesture,
  point: Point,
): boolean {
  if (gesture.dragged) return true;
  const distance = Math.hypot(
    point.x - gesture.start.x,
    point.y - gesture.start.y,
  );
  return distance >= DRAG_THRESHOLD;
}

/** Follows the pointer; `shiftKey` keeps a resize's aspect ratio. */
export function extendSelect(
  gesture: SelectGesture,
  point: Point,
  shiftKey: boolean,
): SelectGesture {
  switch (gesture.type) {
    case "move":
      if (!passedThreshold(gesture, point)) return gesture;
      return {
        ...gesture,
        dragged: true,
        dx: point.x - gesture.start.x,
        dy: point.y - gesture.start.y,
      };
    case "resize": {
      if (!passedThreshold(gesture, point))
        return { ...gesture, last: point, keepAspect: shiftKey };
      const scale = resizeScale(
        gesture.skeleton,
        gesture.corner,
        point.x - gesture.start.x,
        point.y - gesture.start.y,
        shiftKey,
      );
      return {
        ...gesture,
        ...scale,
        dragged: true,
        last: point,
        keepAspect: shiftKey,
      };
    }
    case "marquee":
      return { ...gesture, rect: normalizeRect(gesture.start, point) };
  }
}

/** The selection a finished rubber band leaves behind. */
export function marqueeSelection(
  gesture: MarqueeGesture,
  shapes: readonly Shape[],
): ReadonlySet<string> {
  if (!gesture.rect) return gesture.base;
  return new Set([...gesture.base, ...shapesInRect(shapes, gesture.rect)]);
}

/** True when the press was released without dragging past the threshold. */
export function isClick(gesture: MoveGesture): boolean {
  return !gesture.dragged;
}

/** True when a finished resize changed nothing. */
export function isIdentity(gesture: ResizeGesture): boolean {
  return !gesture.dragged || (gesture.sx === 1 && gesture.sy === 1);
}
