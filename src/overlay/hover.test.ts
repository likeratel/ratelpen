import { describe, expect, it } from "vitest";
import type { Shape } from "../drawing/types";
import { hoverAt, NO_HOVER, type GestureOptions } from "./pointerGestures";

const line: Shape = {
  id: "a",
  kind: "line",
  color: "#ff3b30",
  width: 4,
  createdAt: 0,
  fade: false,
  from: { x: 0, y: 0 },
  to: { x: 100, y: 0 },
};
const other: Shape = {
  ...line,
  id: "b",
  from: { x: 0, y: 200 },
  to: { x: 100, y: 200 },
};

const ignore = () => undefined;

function options(patch: Partial<GestureOptions>): GestureOptions {
  return {
    active: true,
    tool: "pen",
    style: { color: "#ff3b30", width: 4, fade: false },
    shapes: [line, other],
    selecting: false,
    selection: new Set(),
    onSelect: ignore,
    onMove: ignore,
    onDuplicate: ignore,
    onResize: ignore,
    onHover: ignore,
    onDraftEnd: ignore,
    onErase: ignore,
    onCut: ignore,
    onHide: ignore,
    onTextRequest: ignore,
    onTextEdit: ignore,
    onDrawingChange: ignore,
    paintLive: ignore,
    ...patch,
  };
}

describe("hovering", () => {
  it("highlights the shape a click would pick, only in select mode", () => {
    expect(hoverAt(options({ selecting: true }), { x: 50, y: 200 })).toEqual({
      zone: null,
      shapeId: "b",
    });
    expect(hoverAt(options({}), { x: 50, y: 200 })).toEqual(NO_HOVER);
    expect(hoverAt(options({ selecting: true }), { x: 50, y: 100 })).toEqual(
      NO_HOVER,
    );
  });

  it("shows the frame's zones in any tool instead of a highlight", () => {
    const selected = { selection: new Set(["a"]) };
    expect(hoverAt(options(selected), { x: 50, y: 0 })).toEqual({
      zone: "move",
      shapeId: null,
    });
    expect(
      hoverAt(options({ ...selected, selecting: true }), { x: 50, y: 0 }),
    ).toEqual({ zone: "move", shapeId: null });
    // The frame is -6..106 × -6..6; its top-left handle is at (-6, -6).
    expect(hoverAt(options(selected), { x: -6, y: -6 })).toMatchObject({
      zone: "nw",
    });
  });

  it("shows nothing while draw mode is off or the pointer is away", () => {
    expect(
      hoverAt(options({ active: false, selecting: true }), { x: 50, y: 0 }),
    ).toEqual(NO_HOVER);
    expect(hoverAt(options({ selecting: true }), null)).toEqual(NO_HOVER);
  });
});
