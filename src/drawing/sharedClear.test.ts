import { describe, expect, it } from "vitest";
import { addShape, emptyDocument } from "./document";
import {
  applySharedClear,
  emptyHistory,
  redoSharedClear,
  sharedStep,
  undoSharedClear,
  type OverlayHistory,
} from "./sharedClear";
import type { Shape } from "./types";

function line(id: string): Shape {
  return {
    id,
    kind: "line",
    color: "#ff3b30",
    width: 4,
    createdAt: 0,
    fade: false,
    from: { x: 0, y: 0 },
    to: { x: 10, y: 10 },
  };
}

const ids = (history: OverlayHistory) =>
  history.doc.shapes.map((shape) => shape.id);

const withShape = (history: OverlayHistory, id: string): OverlayHistory => ({
  ...history,
  doc: addShape(history.doc, line(id)),
});

describe("shared clear", () => {
  it("undoes and redoes the clear as one shared step", () => {
    const drawn = withShape(emptyHistory, "a");
    const cleared = applySharedClear(drawn, 1);
    expect(ids(cleared)).toEqual([]);
    expect(sharedStep(cleared, "undo")).toBe(1);
    expect(sharedStep(cleared, "redo")).toBeUndefined();

    const restored = undoSharedClear(cleared, 1);
    expect(ids(restored)).toEqual(["a"]);
    expect(sharedStep(restored, "undo")).toBeUndefined();
    expect(sharedStep(restored, "redo")).toBe(1);

    const again = redoSharedClear(restored, 1);
    expect(ids(again)).toEqual([]);
    expect(sharedStep(again, "undo")).toBe(1);
  });

  it("links an empty screen too, without a step of its own", () => {
    const cleared = applySharedClear(emptyHistory, 4);
    expect(cleared.doc).toBe(emptyDocument);
    expect(sharedStep(cleared, "undo")).toBe(4);
    const restored = undoSharedClear(cleared, 4);
    expect(restored.doc).toBe(emptyDocument);
    expect(sharedStep(restored, "redo")).toBe(4);
  });

  it("moves an empty screen's link to the next clear, keeping its step", () => {
    const drawn = withShape(emptyHistory, "a");
    const first = applySharedClear(drawn, 1);
    const second = applySharedClear(first, 2);
    expect(second.doc).toBe(first.doc);
    expect(sharedStep(second, "undo")).toBe(2);
    expect(ids(undoSharedClear(second, 2))).toEqual(["a"]);
    expect(undoSharedClear(second, 1)).toBe(second);
  });

  it("brings every screen back with one undo when only some drew between clears", () => {
    // A and B drew, all cleared, only B drew again, all cleared again.
    let a = applySharedClear(withShape(emptyHistory, "a1"), 1);
    let b = applySharedClear(withShape(emptyHistory, "b1"), 1);
    b = withShape(b, "b2");
    a = applySharedClear(a, 2);
    b = applySharedClear(b, 2);
    const id = sharedStep(a, "undo");
    expect(id).toBe(2);
    expect(sharedStep(b, "undo")).toBe(2);
    expect(ids(undoSharedClear(a, 2))).toEqual(["a1"]);
    // B was cleared of b2 only; b1 went with the first clear.
    expect(ids(undoSharedClear(b, 2))).toEqual(["b2"]);
  });

  it("gives a screen drawn on after a clear the new clear's link", () => {
    const first = applySharedClear(withShape(emptyHistory, "a"), 1);
    const second = applySharedClear(withShape(first, "b"), 2);
    expect(sharedStep(second, "undo")).toBe(2);
    expect(ids(undoSharedClear(second, 2))).toEqual(["b"]);
  });

  it("ignores another clear's id and a step in the wrong direction", () => {
    const cleared = applySharedClear(withShape(emptyHistory, "a"), 2);
    expect(undoSharedClear(cleared, 3)).toBe(cleared);
    expect(redoSharedClear(cleared, 2)).toBe(cleared);
  });

  it("lets a screen that changed since keep its own history", () => {
    const cleared = applySharedClear(withShape(emptyHistory, "a"), 1);
    const drawnAfter = withShape(cleared, "b");
    expect(sharedStep(drawnAfter, "undo")).toBeUndefined();
    expect(undoSharedClear(drawnAfter, 1)).toBe(drawnAfter);
    expect(ids(drawnAfter)).toEqual(["b"]);
  });

  it("does not change the history it was given", () => {
    const drawn = withShape(emptyHistory, "a");
    const snapshot = JSON.stringify(drawn);
    applySharedClear(drawn, 1);
    expect(JSON.stringify(drawn)).toBe(snapshot);
  });
});
