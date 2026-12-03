import {
  clearDocument,
  emptyDocument,
  redo,
  undo,
  type DrawingDocument,
} from "./document";

// A clear sent to every screen at once carries one id. Each overlay keeps
// its own undo history, so the id links the clear's step in each of them:
// undo or redo on any screen asks the core to step that id everywhere.

export type SharedClearPhase = "cleared" | "restored";

export interface SharedClear {
  readonly id: number;
  /** `cleared`: as the clear left it; `restored`: as its undo left it. */
  readonly phase: SharedClearPhase;
  /** Whether the clear removed anything here; an empty screen has no step. */
  readonly changed: boolean;
  /**
   * The document the clear (or its undo) produced. Any other change makes
   * the document differ, which ends the link: this screen's own later steps
   * are undone before the shared clear.
   */
  readonly doc: DrawingDocument;
}

export interface OverlayHistory {
  readonly doc: DrawingDocument;
  readonly shared?: SharedClear;
}

export const emptyHistory: OverlayHistory = { doc: emptyDocument };

function linked(history: OverlayHistory, phase: SharedClearPhase) {
  const { shared } = history;
  return shared?.phase === phase && shared.doc === history.doc
    ? shared
    : undefined;
}

/** The shared clear the next undo (or redo) here would step, if any. */
export function sharedStep(
  history: OverlayHistory,
  step: "undo" | "redo",
): number | undefined {
  return linked(history, step === "undo" ? "cleared" : "restored")?.id;
}

/**
 * Clears this screen as part of the shared clear `id`. A screen that an
 * earlier clear already emptied moves that link to `id`, keeping what that
 * clear removed here, so one undo after the latest clear brings every
 * screen back.
 */
export function applySharedClear(
  history: OverlayHistory,
  id: number,
): OverlayHistory {
  const doc = clearDocument(history.doc);
  const earlier = linked(history, "cleared");
  if (doc === history.doc && earlier)
    return { doc, shared: { ...earlier, id } };
  return {
    doc,
    shared: { id, phase: "cleared", changed: doc !== history.doc, doc },
  };
}

/** Undoes the shared clear `id`, unless this screen changed since. */
export function undoSharedClear(
  history: OverlayHistory,
  id: number,
): OverlayHistory {
  const shared = linked(history, "cleared");
  if (shared?.id !== id) return history;
  const doc = shared.changed ? undo(history.doc) : history.doc;
  return { doc, shared: { ...shared, phase: "restored", doc } };
}

/** Redoes the shared clear `id`, unless this screen changed since. */
export function redoSharedClear(
  history: OverlayHistory,
  id: number,
): OverlayHistory {
  const shared = linked(history, "restored");
  if (shared?.id !== id) return history;
  const doc = shared.changed ? redo(history.doc) : history.doc;
  return { doc, shared: { ...shared, phase: "cleared", doc } };
}
