import { cloneShapes } from "./transform";
import type { Shape } from "./types";

// The overlay's own clipboard for shapes. It lives in memory only, in one
// overlay (one display); the system clipboard is never touched. Pure.

/** How far each paste lands from the previous paste (or the copied shapes). */
export const PASTE_OFFSET = 16;

export interface ShapeClipboard {
  /** Where the last copy or paste put the shapes; the next paste is offset from here. */
  readonly shapes: readonly Shape[];
}

/** The listed shapes, in drawing order, or null when none of them exists. */
export function copyShapes(
  shapes: readonly Shape[],
  ids: ReadonlySet<string>,
): ShapeClipboard | null {
  const copied = shapes.filter((shape) => ids.has(shape.id));
  return copied.length > 0 ? { shapes: copied } : null;
}

export interface Paste {
  /** New shapes to add: new ids, offset, `createdAt` = `now`. */
  readonly shapes: readonly Shape[];
  /** The clipboard after this paste, so the next one cascades. */
  readonly clipboard: ShapeClipboard;
}

/** Copies of the clipboard `PASTE_OFFSET` px right of and below the last ones. */
export function pasteShapes(
  clipboard: ShapeClipboard,
  nextId: () => string,
  now: number,
): Paste {
  const all = new Set(clipboard.shapes.map((shape) => shape.id));
  const shapes = cloneShapes(
    clipboard.shapes,
    all,
    PASTE_OFFSET,
    PASTE_OFFSET,
    nextId,
    now,
  );
  return { shapes, clipboard: { shapes } };
}
