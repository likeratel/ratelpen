import { describe, expect, it } from "vitest";
import { selectionFrame } from "../drawing/transform";
import type { Shape } from "../drawing/types";
import {
  extendSelect,
  isIdentity,
  marqueeSelection,
  startOnFrame,
  startSelect,
  type MarqueeGesture,
} from "./selectGestures";

const base = { color: "#ff3b30", width: 4, createdAt: 0, fade: false };
const a: Shape = {
  ...base,
  id: "a",
  kind: "line",
  from: { x: 0, y: 0 },
  to: { x: 100, y: 0 },
};
const b: Shape = {
  ...base,
  id: "b",
  kind: "line",
  from: { x: 0, y: 100 },
  to: { x: 100, y: 100 },
};
const shapes = [a, b];
const press = (x: number, y: number, shiftKey = false, altKey = false) => ({
  point: { x, y },
  pointerId: 1,
  shiftKey,
  altKey,
});

describe("selection gestures", () => {
  it("a press on a shape selects it and starts a move", () => {
    const start = startSelect(shapes, new Set(["b"]), press(50, 0));
    expect([...start.selection]).toEqual(["a"]);
    expect(start.gesture?.type).toBe("move");
  });

  it("a press on a selected shape moves the whole selection", () => {
    const both = new Set(["a", "b"]);
    const start = startSelect(shapes, both, press(50, 0));
    expect(start.selection).toBe(both);
    const moved =
      start.gesture && extendSelect(start.gesture, { x: 60, y: 8 }, false);
    expect(moved).toMatchObject({ type: "move", dx: 10, dy: 8, ids: both });
  });

  it("Shift+press adds or removes one shape without moving", () => {
    const added = startSelect(shapes, new Set(["a"]), press(50, 100, true));
    expect([...added.selection].sort()).toEqual(["a", "b"]);
    expect(added.gesture).toBeNull();
    const removed = startSelect(shapes, added.selection, press(50, 0, true));
    expect([...removed.selection]).toEqual(["b"]);
  });

  it("a press on empty space clears the selection and rubber-bands", () => {
    const start = startSelect(shapes, new Set(["a"]), press(300, 300));
    expect(start.selection.size).toBe(0);
    expect(start.gesture?.type).toBe("marquee");
    // A click without a drag selects nothing.
    expect(marqueeSelection(start.gesture as MarqueeGesture, shapes).size).toBe(
      0,
    );
  });

  it("a rubber band selects what it covers, adding with Shift", () => {
    const start = startSelect(shapes, new Set(["a"]), press(-20, 80, true));
    const dragged =
      start.gesture && extendSelect(start.gesture, { x: 50, y: 120 }, false);
    const result = marqueeSelection(dragged as MarqueeGesture, shapes);
    expect([...result].sort()).toEqual(["a", "b"]);
  });
});

describe("a click that does not drag", () => {
  it("remembers the pressed shape so the selection can narrow to it", async () => {
    const { isClick } = await import("./selectGestures");
    const start = startSelect(shapes, new Set(["a", "b"]), press(50, 100));
    const gesture = start.gesture;
    if (gesture?.type !== "move") throw new Error("expected a move gesture");
    expect(gesture.hitId).toBe("b");
    expect(isClick(gesture)).toBe(true);
    const dragged = extendSelect(gesture, { x: 55, y: 100 }, false);
    expect(dragged.type === "move" && isClick(dragged)).toBe(false);
  });
});

describe("the drag threshold", () => {
  it("a press that moves less than the threshold stays a click", async () => {
    const { DRAG_THRESHOLD, isClick } = await import("./selectGestures");
    const both = new Set(["a", "b"]);
    const frame = selectionFrame(shapes, both);
    const copy = startOnFrame(frame, both, press(50, 50, false, true));
    if (copy?.type !== "move") throw new Error("expected a move");
    const jitter = extendSelect(copy, { x: 51, y: 51 }, false);
    expect(jitter).toMatchObject({ dx: 0, dy: 0, dragged: false });
    expect(jitter.type === "move" && isClick(jitter)).toBe(true);
    const moved = extendSelect(
      jitter,
      { x: 50 + DRAG_THRESHOLD, y: 50 },
      false,
    );
    expect(moved).toMatchObject({ dx: DRAG_THRESHOLD, dy: 0, dragged: true });
    // Once past, it follows the pointer back too.
    expect(extendSelect(moved, { x: 51, y: 50 }, false)).toMatchObject({
      dx: 1,
    });
  });

  it("a resize under the threshold changes nothing", () => {
    const both = new Set(["a", "b"]);
    const frame = selectionFrame(shapes, both);
    const gesture = startOnFrame(frame, both, press(106, 106));
    if (gesture?.type !== "resize") throw new Error("expected a resize");
    const jitter = extendSelect(gesture, { x: 107, y: 108 }, false);
    expect(jitter).toMatchObject({ sx: 1, sy: 1, dragged: false });
    expect(jitter.type === "resize" && isIdentity(jitter)).toBe(true);
  });
});

describe("the selection frame as a handle", () => {
  // a and b (both 4 px wide) span 0..100 × 0..100; with 2 px of half width
  // and 4 px of padding the frame is -6..106 on both axes.
  const both = new Set(["a", "b"]);
  const frame = selectionFrame(shapes, both);

  it("a press inside the frame on empty space moves the selection, in any tool", () => {
    const gesture = startOnFrame(frame, both, press(50, 50));
    expect(gesture).toMatchObject({ type: "move", ids: both, hitId: null });
    expect(gesture && gesture.type === "move" && gesture.copy).toBe(false);
  });

  it("Alt+press inside the frame drags a copy", () => {
    const gesture = startOnFrame(frame, both, press(50, 50, false, true));
    expect(gesture).toMatchObject({ type: "move", copy: true });
  });

  it("a press outside the frame or without a selection is not a frame gesture", () => {
    expect(startOnFrame(frame, both, press(200, 200))).toBeNull();
    expect(startOnFrame(null, new Set(), press(50, 50))).toBeNull();
  });

  it("a corner starts a resize around the opposite corner", () => {
    const gesture = startOnFrame(frame, both, press(106, 106));
    if (gesture?.type !== "resize") throw new Error("expected a resize");
    expect(gesture.corner).toBe("se");
    const dragged = extendSelect(gesture, { x: 206, y: 156 }, false);
    expect(dragged).toMatchObject({
      type: "resize",
      anchor: { x: 0, y: 0 },
      sx: 2,
      sy: 1.5,
    });
    const locked = extendSelect(gesture, { x: 206, y: 156 }, true);
    expect(locked).toMatchObject({ sx: 2, sy: 2, keepAspect: true });
    expect(isIdentity(gesture)).toBe(true);
  });

  it("in select mode the frame wins over a marquee and keeps the selection", () => {
    const start = startSelect(shapes, both, press(50, 50), frame);
    expect(start.selection).toBe(both);
    expect(start.gesture).toMatchObject({ type: "move", ids: both });
  });

  it("in select mode a press on a selected shape inside the frame remembers it", () => {
    const start = startSelect(shapes, both, press(50, 100), frame);
    expect(start.gesture).toMatchObject({
      type: "move",
      hitId: "b",
      ids: both,
    });
  });

  it("Shift+click on a shape inside the frame still toggles it", () => {
    const start = startSelect(shapes, both, press(50, 0, true), frame);
    expect([...start.selection]).toEqual(["b"]);
    expect(start.gesture).toBeNull();
  });

  it("a handle wins over Shift+click toggling", () => {
    const start = startSelect(shapes, both, press(-4, -4, true), frame);
    expect(start.gesture).toMatchObject({ type: "resize", corner: "nw" });
  });
});
