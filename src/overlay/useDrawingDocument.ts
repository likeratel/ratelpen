import { useCallback, useMemo, useState } from "react";
import {
  addShape,
  canRedo,
  canUndo,
  clearDocument,
  emptyDocument,
  eraseShapes,
  moveShapes,
  redo,
  removeExpired,
  replaceShape,
  replaceWithPieces,
  undo,
  type DrawingDocument,
} from "../drawing/document";
import type { Shape } from "../drawing/types";

export interface DocumentActions {
  add: (shape: Shape) => void;
  replace: (shape: Shape) => void;
  erase: (ids: ReadonlySet<string>) => void;
  /** Swaps shapes for what the eraser left of them (by original id). */
  cut: (pieces: ReadonlyMap<string, readonly Shape[]>) => void;
  move: (ids: ReadonlySet<string>, dx: number, dy: number) => void;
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
      replace: (shape) => update((current) => replaceShape(current, shape)),
      erase: (ids) => update((current) => eraseShapes(current, ids)),
      cut: (pieces) => update((current) => replaceWithPieces(current, pieces)),
      move: (ids, dx, dy) =>
        update((current) => moveShapes(current, ids, dx, dy)),
      expire: (ids) => update((current) => removeExpired(current, ids)),
      clear: () => update(clearDocument),
      undo: () => update(undo),
      redo: () => update(redo),
    }),
    [update],
  );

  return { doc, canUndo: canUndo(doc), canRedo: canRedo(doc), actions };
}
