import { translateShape } from "./selection";
import { scaleShape } from "./transform";
import type { Point, Shape } from "./types";

// Immutable drawing document with snapshot-based undo/redo. Shapes are
// immutable, so a snapshot is just an array of shared references.

export const HISTORY_LIMIT = 100;

type Snapshot = readonly Shape[];

/** The last arrow-key nudge, so the next one can join its undo step. */
export interface NudgeMark {
  /** The nudged ids, sorted and joined. */
  readonly ids: string;
  readonly at: number;
}

export interface DrawingDocument {
  readonly shapes: Snapshot;
  readonly past: readonly Snapshot[];
  readonly future: readonly Snapshot[];
  /** Set only by `nudgeShapes`; every other change drops it. */
  readonly lastNudge?: NudgeMark;
}

/** Nudges of the same shapes this close together are one undo step. */
export const NUDGE_COALESCE_MS = 1000;

export const emptyDocument: DrawingDocument = {
  shapes: [],
  past: [],
  future: [],
};

function commit(doc: DrawingDocument, shapes: Snapshot): DrawingDocument {
  const past = [...doc.past, doc.shapes].slice(-HISTORY_LIMIT);
  return { shapes, past, future: [] };
}

export function addShape(doc: DrawingDocument, shape: Shape): DrawingDocument {
  return commit(doc, [...doc.shapes, shape]);
}

/** Adds shapes on top (pasted or duplicated), as one undo step. */
export function addShapes(
  doc: DrawingDocument,
  shapes: readonly Shape[],
): DrawingDocument {
  if (shapes.length === 0) return doc;
  return commit(doc, [...doc.shapes, ...shapes]);
}

/** Removes every shape whose id is listed, as one undo step. */
export function eraseShapes(
  doc: DrawingDocument,
  ids: ReadonlySet<string>,
): DrawingDocument {
  const remaining = doc.shapes.filter((shape) => !ids.has(shape.id));
  if (remaining.length === doc.shapes.length) return doc;
  return commit(doc, remaining);
}

/**
 * Replaces shapes (by id) with what the eraser left of them, in place so the
 * stacking order stays, as one undo step.
 */
export function replaceWithPieces(
  doc: DrawingDocument,
  pieces: ReadonlyMap<string, readonly Shape[]>,
): DrawingDocument {
  if (!doc.shapes.some((shape) => pieces.has(shape.id))) return doc;
  return commit(
    doc,
    doc.shapes.flatMap((shape) => pieces.get(shape.id) ?? [shape]),
  );
}

/** Moves the listed shapes by (`dx`, `dy`), as one undo step. */
export function moveShapes(
  doc: DrawingDocument,
  ids: ReadonlySet<string>,
  dx: number,
  dy: number,
): DrawingDocument {
  const moves = doc.shapes.some((shape) => ids.has(shape.id));
  if (!moves || (dx === 0 && dy === 0)) return doc;
  return commit(
    doc,
    doc.shapes.map((shape) =>
      ids.has(shape.id) ? translateShape(shape, dx, dy) : shape,
    ),
  );
}

/** Scales the listed shapes around `anchor` (see `scaleShape`), as one undo step. */
export function scaleShapes(
  doc: DrawingDocument,
  ids: ReadonlySet<string>,
  anchor: Point,
  sx: number,
  sy: number,
): DrawingDocument {
  const scales = doc.shapes.some((shape) => ids.has(shape.id));
  if (!scales || (sx === 1 && sy === 1)) return doc;
  return commit(
    doc,
    doc.shapes.map((shape) =>
      ids.has(shape.id) ? scaleShape(shape, anchor, sx, sy) : shape,
    ),
  );
}

function idsKey(ids: ReadonlySet<string>): string {
  return [...ids].sort().join("\n");
}

/**
 * Moves the listed shapes by an arrow-key step. Nudges of the same shapes
 * less than `NUDGE_COALESCE_MS` apart, with nothing else changed in between,
 * share one undo step.
 */
export function nudgeShapes(
  doc: DrawingDocument,
  ids: ReadonlySet<string>,
  dx: number,
  dy: number,
  now: number,
): DrawingDocument {
  const moved = moveShapes(doc, ids, dx, dy);
  if (moved === doc) return doc;
  const mark: NudgeMark = { ids: idsKey(ids), at: now };
  const last = doc.lastNudge;
  const joins =
    last !== undefined &&
    last.ids === mark.ids &&
    now - last.at < NUDGE_COALESCE_MS;
  // Joining keeps the snapshot from before the first nudge as the undo step.
  if (joins)
    return {
      shapes: moved.shapes,
      past: doc.past,
      future: [],
      lastNudge: mark,
    };
  return { ...moved, lastNudge: mark };
}

function sameText(a: Shape, b: Shape): boolean {
  return a.kind === "text" && b.kind === "text" && a.text === b.text;
}

/**
 * Swaps in an edited version of a shape (same id), as one undo step. When the
 * original is gone (fading ink ran out while it was being edited) the edit is
 * kept as a new shape rather than lost.
 */
export function replaceShape(
  doc: DrawingDocument,
  shape: Shape,
): DrawingDocument {
  const current = doc.shapes.find((existing) => existing.id === shape.id);
  if (!current) return addShape(doc, shape);
  if (sameText(current, shape)) return doc;
  return commit(
    doc,
    doc.shapes.map((existing) => (existing.id === shape.id ? shape : existing)),
  );
}

export function clearDocument(doc: DrawingDocument): DrawingDocument {
  if (doc.shapes.length === 0) return doc;
  return commit(doc, []);
}

export function canUndo(doc: DrawingDocument): boolean {
  return doc.past.length > 0;
}

export function canRedo(doc: DrawingDocument): boolean {
  return doc.future.length > 0;
}

export function undo(doc: DrawingDocument): DrawingDocument {
  if (doc.past.length === 0) return doc;
  const previous = doc.past[doc.past.length - 1];
  return {
    shapes: previous,
    past: doc.past.slice(0, -1),
    future: [doc.shapes, ...doc.future],
  };
}

export function redo(doc: DrawingDocument): DrawingDocument {
  if (doc.future.length === 0) return doc;
  const [next, ...future] = doc.future;
  return { shapes: next, past: [...doc.past, doc.shapes], future };
}

function sameShapes(a: Snapshot, b: Snapshot): boolean {
  return a.length === b.length && a.every((shape, index) => shape === b[index]);
}

/** Drops snapshots that became identical to their newer neighbour. */
function collapse(snapshots: readonly Snapshot[], newer: Snapshot): Snapshot[] {
  return snapshots.filter((snapshot, index) => {
    const neighbour = snapshots[index + 1] ?? newer;
    return !sameShapes(snapshot, neighbour);
  });
}

/**
 * Removes faded-out shapes everywhere, including history, without creating an
 * undo step: expired ink must not come back with undo.
 */
export function removeExpired(
  doc: DrawingDocument,
  ids: ReadonlySet<string>,
): DrawingDocument {
  if (ids.size === 0) return doc;
  const keep = (snapshot: Snapshot) =>
    snapshot.filter((shape) => !ids.has(shape.id));
  const shapes = keep(doc.shapes);
  const past = collapse(doc.past.map(keep), shapes);
  const futureReversed = collapse([...doc.future.map(keep)].reverse(), shapes);
  return { shapes, past, future: futureReversed.reverse() };
}
