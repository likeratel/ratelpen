import { useCallback, useMemo, useState } from "react";
import {
  addShape,
  addShapes,
  canRedo,
  canUndo,
  clearDocument,
  emptyDocument,
  eraseShapes,
  moveShapes,
  nudgeShapes,
  redo,
  removeExpired,
  replaceShape,
  replaceWithPieces,
  scaleShapes,
  undo,
  type DrawingDocument,
} from "../drawing/document";
import type { Point, Shape } from "../drawing/types";

export interface DocumentActions {
  add: (shape: Shape) => void;
  /** Pasted or duplicated shapes, as one undo step. */
  addMany: (shapes: readonly Shape[]) => void;
  replace: (shape: Shape) => void;
  erase: (ids: ReadonlySet<string>) => void;
  /** Swaps shapes for what the eraser left of them (by original id). */
  cut: (pieces: ReadonlyMap<string, readonly Shape[]>) => void;
  move: (ids: ReadonlySet<string>, dx: number, dy: number) => void;
  /** Arrow-key move; quick repeats share one undo step. */
  nudge: (ids: ReadonlySet<string>, dx: number, dy: number) => void;
  scale: (
    ids: ReadonlySet<string>,
    anchor: Point,
    sx: number,
    sy: number,
  ) => void;
  expire: (ids: ReadonlySet<string>) => void;
  clear: () => void;
  undo: () => void;
  redo: () => void;
}

export function useDrawingDocument(): {
  doc: DrawingDocument;
  canUndo: boolean;
  canRedo: boolean;
  actions: DocumentActions;
} {
  const [doc, setDoc] = useState<DrawingDocument>(emptyDocument);

  const update = useCallback(
    (change: (current: DrawingDocument) => DrawingDocument) => setDoc(change),
    [],
  );

  const actions = useMemo<DocumentActions>(
    () => ({
      add: (shape) => update((current) => addShape(current, shape)),
      addMany: (shapes) => update((current) => addShapes(current, shapes)),
      replace: (shape) => update((current) => replaceShape(current, shape)),
      erase: (ids) => update((current) => eraseShapes(current, ids)),
      cut: (pieces) => update((current) => replaceWithPieces(current, pieces)),
      move: (ids, dx, dy) =>
        update((current) => moveShapes(current, ids, dx, dy)),
      nudge: (ids, dx, dy) => {
        const now = performance.now();
        update((current) => nudgeShapes(current, ids, dx, dy, now));
      },
      scale: (ids, anchor, sx, sy) =>
        update((current) => scaleShapes(current, ids, anchor, sx, sy)),
      expire: (ids) => update((current) => removeExpired(current, ids)),
      clear: () => update(clearDocument),
      undo: () => update(undo),
      redo: () => update(redo),
    }),
    [update],
  );

  return { doc, canUndo: canUndo(doc), canRedo: canRedo(doc), actions };
}
