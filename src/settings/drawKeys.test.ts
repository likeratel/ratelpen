import { describe, expect, it } from "vitest";
import { DEFAULT_DRAW_KEYS, DEFAULT_SETTINGS } from "../bridge/types";
import { drawKeysProblem, isReservedDrawKey } from "./drawKeys";

describe("reserved draw keys", () => {
  it.each([
    "Escape",
    "Shift+Escape",
    "Space",
    "Alt+Space",
    "1",
    "8",
    "Shift+3",
    "CmdOrCtrl+Z",
    "CmdOrCtrl+Shift+Z",
    "Ctrl+Z",
    "Ctrl+Shift+Z",
    "Super+Z",
    "CmdOrCtrl+C",
    "CmdOrCtrl+X",
    "CmdOrCtrl+V",
    "CmdOrCtrl+A",
    "Ctrl+C",
    "Super+V",
    "Up",
    "Down",
    "Left",
    "Right",
    "Shift+Left",
  ])("reserves %s", (key) => {
    expect(isReservedDrawKey(key)).toBe(true);
  });

  it.each([
    "P",
    "Z",
    "Shift+Z",
    "Alt+Z",
    "CmdOrCtrl+Alt+Z",
    "9",
    "0",
    "Alt+1",
    "C",
    "V",
    "CmdOrCtrl+Shift+C",
    "CmdOrCtrl+Alt+V",
    "Alt+Left",
    "CmdOrCtrl+Up",
  ])("allows %s", (key) => {
    expect(isReservedDrawKey(key)).toBe(false);
  });
});

describe("draw-key rules", () => {
  it("accepts the defaults", () => {
    expect(drawKeysProblem(DEFAULT_SETTINGS)).toBeNull();
  });

  it("finds reserved keys", () => {
    const drawKeys = { ...DEFAULT_DRAW_KEYS, pen: ["Space"] };
    expect(drawKeysProblem({ ...DEFAULT_SETTINGS, drawKeys })).toBe("reserved");
  });

  it("finds a key used twice, also across actions", () => {
    const same = { ...DEFAULT_DRAW_KEYS, pen: ["Q", "Q"] };
    expect(drawKeysProblem({ ...DEFAULT_SETTINGS, drawKeys: same })).toBe(
      "duplicate",
    );
    const shared = { ...DEFAULT_DRAW_KEYS, pen: ["H"] };
    expect(drawKeysProblem({ ...DEFAULT_SETTINGS, drawKeys: shared })).toBe(
      "duplicate",
    );
  });

  it("finds a collision with a global shortcut, ignoring disabled ones", () => {
    const drawKeys = { ...DEFAULT_DRAW_KEYS, pen: ["Alt+Shift+C"] };
    expect(drawKeysProblem({ ...DEFAULT_SETTINGS, drawKeys })).toBe("global");
    const shortcuts = { ...DEFAULT_SETTINGS.shortcuts, clearAll: "" };
    expect(drawKeysProblem({ shortcuts, drawKeys })).toBeNull();
  });
});
