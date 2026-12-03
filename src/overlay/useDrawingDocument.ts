import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addShape,
  addShapes,
  canRedo,
  canUndo,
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
import {
  applySharedClear,
  emptyHistory,
  redoSharedClear,
  sharedStep,
  undoSharedClear,
  type OverlayHistory,
} from "../drawing/sharedClear";
import type { Point, Shape } from "../drawing/types";

/** Undo or redo of a clear made on every screen at once. */
export type SharedClearStep = "undo" | "redo";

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
  /** This screen's part of the clear `id` sent to every screen. */
  sharedClear: (id: number) => void;
  /** Steps the shared clear `id` here, if it is still this screen's latest. */
  stepSharedClear: (id: number, step: SharedClearStep) => void;
  /** When the step is a shared clear's, asks every screen to take it. */
  undo: () => void;
  redo: () => void;
}

export function useDrawingDocument(
  onSharedStep: (id: number, step: SharedClearStep) => void,
): {
  doc: DrawingDocument;
  canUndo: boolean;
  canRedo: boolean;
  actions: DocumentActions;
} {
  const [history, setHistory] = useState<OverlayHistory>(emptyHistory);
  // The latest history, so undo can tell right away whether its step is a
  // shared clear (which every screen has to take) or this screen's own.
  const latest = useRef(history);
  const sharedStepHandler = useRef(onSharedStep);
  useEffect(() => {
    sharedStepHandler.current = onSharedStep;
  });

  const updateHistory = useCallback(
    (change: (current: OverlayHistory) => OverlayHistory) => {
      const next = change(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      setHistory(next);
    },
    [],
  );
  const update = useCallback(
    (change: (current: DrawingDocument) => DrawingDocument) =>
      updateHistory((current) => {
        const doc = change(current.doc);
        return doc === current.doc ? current : { ...current, doc };
      }),
    [updateHistory],
  );

  const actions = useMemo<DocumentActions>(() => {
    const step = (kind: SharedClearStep, local: typeof undo) => () => {
      const id = sharedStep(latest.current, kind);
      if (id === undefined) update(local);
      else sharedStepHandler.current(id, kind);
    };
    return {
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
      sharedClear: (id) =>
        updateHistory((current) => applySharedClear(current, id)),
      stepSharedClear: (id, kind) =>
        updateHistory((current) =>
          kind === "undo"
            ? undoSharedClear(current, id)
            : redoSharedClear(current, id),
        ),
      undo: step("undo", undo),
      redo: step("redo", redo),
    };
  }, [update, updateHistory]);

  const { doc } = history;
  const shared = (kind: SharedClearStep) =>
    sharedStep(history, kind) !== undefined;
  return {
    doc,
    canUndo: canUndo(doc) || shared("undo"),
    canRedo: canRedo(doc) || shared("redo"),
    actions,
  };
}
