import { describe, expect, it } from "vitest";
import { drawingsVisible } from "./exitDrawings";

describe("drawings while draw mode is off", () => {
  it("always shows them in draw mode", () => {
    expect(drawingsVisible(true, "hide")).toBe(true);
    expect(drawingsVisible(true, "keep")).toBe(true);
    expect(drawingsVisible(true, "clear")).toBe(true);
  });

  it("shows them out of draw mode only with keep", () => {
    expect(drawingsVisible(false, "hide")).toBe(false);
    expect(drawingsVisible(false, "keep")).toBe(true);
  });

  it("keeps hidden drawings out of sight when the setting becomes clear", () => {
    expect(drawingsVisible(false, "clear")).toBe(false);
  });
});
