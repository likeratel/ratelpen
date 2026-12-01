import { describe, expect, it } from "vitest";
import { drawingsVisible } from "./exitDrawings";

describe("drawings while draw mode is off", () => {
  it("always shows them in draw mode", () => {
    expect(drawingsVisible(true, "hide")).toBe(true);
    expect(drawingsVisible(true, "keep")).toBe(true);
    expect(drawingsVisible(true, "clear")).toBe(true);
  });

  it("hides them out of draw mode only with hide", () => {
    expect(drawingsVisible(false, "hide")).toBe(false);
    expect(drawingsVisible(false, "keep")).toBe(true);
    expect(drawingsVisible(false, "clear")).toBe(true);
  });
});
