import { describe, expect, it } from "vitest";
import {
  DEFAULT_DRAW_KEYS,
  DEFAULT_SETTINGS,
  sessionFromSettings,
  type DrawKeys,
} from "../bridge/types";
import { sessionPatchFor } from "./sessionPatch";
import {
  actionForKey as mapKey,
  nextBoard,
  stepWidth,
  type KeyInput,
} from "./shortcuts";

/** Default draw keys on macOS unless a test says otherwise. */
function actionForKey(input: KeyInput, drawKeys: DrawKeys = DEFAULT_DRAW_KEYS) {
  return mapKey(input, drawKeys, "macos");
}

function key(k: string, code: string, mods: Partial<KeyInput> = {}): KeyInput {
  return {
    key: k,
    code,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  };
}

describe("draw-mode keys", () => {
  it("D picks the scissors, also through an IME, and Backspace clears", () => {
    expect(actionForKey(key("d", "KeyD"))).toEqual({
      type: "tool",
      tool: "scissors",
    });
    expect(actionForKey(key("ㅇ", "KeyD"))).toEqual({
      type: "tool",
      tool: "scissors",
    });
    expect(actionForKey(key("e", "KeyE"))).toEqual({
      type: "tool",
      tool: "eraser",
    });
    expect(actionForKey(key("Backspace", "Backspace"))).toEqual({
      type: "clear",
    });
  });

  it("maps tool letters, also through an IME or another layout", () => {
    expect(actionForKey(key("r", "KeyR"))).toEqual({
      type: "tool",
      tool: "rect",
    });
    expect(actionForKey(key("ㅔ", "KeyP"))).toEqual({
      type: "tool",
      tool: "pen",
    });
  });

  it("maps palette digits and width brackets", () => {
    expect(actionForKey(key("3", "Digit3"))).toEqual({
      type: "color",
      index: 2,
    });
    expect(actionForKey(key("9", "Digit9"))).toBeNull();
    expect(actionForKey(key("]", "BracketRight"))).toEqual({
      type: "width",
      direction: 1,
    });
  });

  it("maps undo and redo with Cmd or Ctrl", () => {
    expect(actionForKey(key("z", "KeyZ", { metaKey: true }))).toEqual({
      type: "undo",
    });
    expect(
      actionForKey(key("Z", "KeyZ", { ctrlKey: true, shiftKey: true })),
    ).toEqual({ type: "redo" });
  });

  it("finds undo on the physical Z key, whatever the layout or IME", () => {
    expect(actionForKey(key("ㅋ", "KeyZ", { metaKey: true }))).toEqual({
      type: "undo",
    });
    // AZERTY: the key labelled Z sits where QWERTY has W.
    expect(actionForKey(key("z", "KeyW", { metaKey: true }))).toBeNull();
  });

  it("ignores other modified keys", () => {
    expect(actionForKey(key("p", "KeyP", { metaKey: true }))).toBeNull();
    expect(actionForKey(key("π", "KeyP", { altKey: true }))).toBeNull();
  });

  it("keeps bare keys working with Shift held", () => {
    expect(
      actionForKey(key("Backspace", "Backspace", { shiftKey: true })),
    ).toEqual({ type: "clear" });
    expect(actionForKey(key("{", "BracketLeft", { shiftKey: true }))).toEqual({
      type: "width",
      direction: -1,
    });
    expect(actionForKey(key("!", "Digit1", { shiftKey: true }))).toEqual({
      type: "color",
      index: 0,
    });
  });

  it("maps clear and exit", () => {
    expect(actionForKey(key("Backspace", "Backspace"))).toEqual({
      type: "clear",
    });
    expect(actionForKey(key("Delete", "Delete"))).toBeNull();
    expect(actionForKey(key("Escape", "Escape"))).toEqual({ type: "exit" });
  });
});

describe("selection keys", () => {
  it("V picks the select tool", () => {
    expect(actionForKey(key("v", "KeyV"))).toEqual({
      type: "tool",
      tool: "select",
    });
  });

  it("maps Cmd/Ctrl + C, X, V, A on the physical key", () => {
    expect(actionForKey(key("c", "KeyC", { metaKey: true }))).toEqual({
      type: "copy",
    });
    expect(actionForKey(key("ㅌ", "KeyX", { metaKey: true }))).toEqual({
      type: "cut",
    });
    expect(
      mapKey(key("v", "KeyV", { ctrlKey: true }), DEFAULT_DRAW_KEYS, "windows"),
    ).toEqual({ type: "paste" });
    expect(actionForKey(key("a", "KeyA", { metaKey: true }))).toEqual({
      type: "selectAll",
    });
  });

  it("leaves Shift or Alt variants of the clipboard keys to the draw keys", () => {
    expect(
      actionForKey(key("C", "KeyC", { metaKey: true, shiftKey: true })),
    ).toBeNull();
    expect(
      actionForKey(key("ç", "KeyC", { metaKey: true, altKey: true })),
    ).toBeNull();
    const bound: DrawKeys = {
      ...DEFAULT_DRAW_KEYS,
      rect: ["CmdOrCtrl+Shift+C"],
    };
    expect(
      actionForKey(key("C", "KeyC", { metaKey: true, shiftKey: true }), bound),
    ).toEqual({ type: "tool", tool: "rect" });
  });

  it("takes the clipboard keys before any draw key", () => {
    // Settings reject these, but a stray binding must not win either.
    const bound: DrawKeys = {
      ...DEFAULT_DRAW_KEYS,
      rect: ["CmdOrCtrl+C"],
      thinner: ["Left"],
    };
    expect(actionForKey(key("c", "KeyC", { metaKey: true }), bound)).toEqual({
      type: "copy",
    });
    expect(actionForKey(key("ArrowLeft", "ArrowLeft"), bound)).toEqual({
      type: "nudge",
      dx: -1,
      dy: 0,
    });
  });

  it("nudges 1 px with an arrow key and 10 px with Shift", () => {
    expect(actionForKey(key("ArrowUp", "ArrowUp"))).toEqual({
      type: "nudge",
      dx: 0,
      dy: -1,
    });
    expect(actionForKey(key("ArrowRight", "ArrowRight"))).toEqual({
      type: "nudge",
      dx: 1,
      dy: 0,
    });
    expect(
      actionForKey(key("ArrowDown", "ArrowDown", { shiftKey: true })),
    ).toEqual({ type: "nudge", dx: 0, dy: 10 });
    expect(
      actionForKey(key("ArrowLeft", "ArrowLeft", { altKey: true })),
    ).toBeNull();
    expect(
      actionForKey(key("ArrowLeft", "ArrowLeft", { metaKey: true })),
    ).toBeNull();
  });
});

describe("custom draw keys", () => {
  const custom: DrawKeys = {
    ...DEFAULT_DRAW_KEYS,
    pen: ["Q", "Alt+P"],
    rect: ["CmdOrCtrl+K"],
    highlighter: ["Shift+H"],
    fade: [],
  };

  it("uses the configured keys instead of the defaults", () => {
    expect(actionForKey(key("q", "KeyQ"), custom)).toEqual({
      type: "tool",
      tool: "pen",
    });
    expect(actionForKey(key("p", "KeyP"), custom)).toBeNull();
    expect(actionForKey(key("ㅂ", "KeyQ"), custom)).toEqual({
      type: "tool",
      tool: "pen",
    });
  });

  it("matches modifier combinations on the physical key", () => {
    expect(actionForKey(key("π", "KeyP", { altKey: true }), custom)).toEqual({
      type: "tool",
      tool: "pen",
    });
    expect(actionForKey(key("k", "KeyK", { metaKey: true }), custom)).toEqual({
      type: "tool",
      tool: "rect",
    });
    expect(
      mapKey(key("k", "KeyK", { ctrlKey: true }), custom, "windows"),
    ).toEqual({ type: "tool", tool: "rect" });
    expect(
      actionForKey(key("k", "KeyK", { ctrlKey: true }), custom),
    ).toBeNull();
  });

  it("tells Shift+key apart from the bare key when both matter", () => {
    expect(actionForKey(key("H", "KeyH", { shiftKey: true }), custom)).toEqual({
      type: "tool",
      tool: "highlighter",
    });
    expect(actionForKey(key("h", "KeyH"), custom)).toBeNull();
  });

  it("does nothing for an unbound action", () => {
    expect(actionForKey(key("f", "KeyF"), custom)).toBeNull();
  });

  it("keeps the fixed keys whatever is configured", () => {
    expect(actionForKey(key("Escape", "Escape"), custom)).toEqual({
      type: "exit",
    });
    expect(actionForKey(key("2", "Digit2"), custom)).toEqual({
      type: "color",
      index: 1,
    });
    expect(actionForKey(key("z", "KeyZ", { metaKey: true }), custom)).toEqual({
      type: "undo",
    });
  });
});

describe("session helpers", () => {
  it("steps widths through comfortable stops within range", () => {
    expect(stepWidth(4, 1)).toBe(6);
    expect(stepWidth(5, -1)).toBe(4);
    expect(stepWidth(1, -1)).toBe(1);
    expect(stepWidth(40, 1)).toBe(40);
  });

  it("cycles the board", () => {
    expect(nextBoard("none")).toBe("white");
    expect(nextBoard("white")).toBe("black");
    expect(nextBoard("black")).toBe("none");
  });

  it("turns actions into session patches", () => {
    const session = sessionFromSettings(DEFAULT_SETTINGS, true);
    expect(
      sessionPatchFor({ type: "color", index: 4 }, session, DEFAULT_SETTINGS),
    ).toEqual({
      color: DEFAULT_SETTINGS.palette[4],
    });
    expect(
      sessionPatchFor({ type: "toggleFade" }, session, DEFAULT_SETTINGS),
    ).toEqual({ fadeEnabled: true });
    expect(
      sessionPatchFor({ type: "exit" }, session, DEFAULT_SETTINGS),
    ).toEqual({ active: false });
    expect(
      sessionPatchFor({ type: "undo" }, session, DEFAULT_SETTINGS),
    ).toBeNull();
  });
});
