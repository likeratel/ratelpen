import { describe, expect, it } from "vitest";
import {
  acceleratorFromEvent,
  formatAccelerator,
  keyComboFromEvent,
  keyNameForCode,
  type AcceleratorInput,
} from "./accelerator";

function press(
  code: string,
  mods: Partial<AcceleratorInput> = {},
  key = "x",
): AcceleratorInput {
  return {
    key,
    code,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  };
}

describe("accelerator strings", () => {
  it("uses the physical key even when Option changes the character", () => {
    expect(
      acceleratorFromEvent(
        press("KeyD", { altKey: true, shiftKey: true }, "Î"),
        "macos",
      ),
    ).toEqual({
      kind: "ok",
      accelerator: "Alt+Shift+D",
    });
  });

  it("maps Command on macOS and Control elsewhere to CmdOrCtrl", () => {
    expect(
      acceleratorFromEvent(
        press("KeyK", { metaKey: true, shiftKey: true }),
        "macos",
      ),
    ).toEqual({
      kind: "ok",
      accelerator: "CmdOrCtrl+Shift+K",
    });
    expect(
      acceleratorFromEvent(
        press("KeyK", { ctrlKey: true, shiftKey: true }),
        "windows",
      ),
    ).toEqual({
      kind: "ok",
      accelerator: "CmdOrCtrl+Shift+K",
    });
  });

  it("keeps Control distinct from Command on macOS and maps the Windows key to Super", () => {
    expect(
      acceleratorFromEvent(
        press("Digit1", { ctrlKey: true, metaKey: true }),
        "macos",
      ),
    ).toEqual({
      kind: "ok",
      accelerator: "CmdOrCtrl+Ctrl+1",
    });
    expect(
      acceleratorFromEvent(press("F5", { metaKey: true }), "windows"),
    ).toEqual({
      kind: "ok",
      accelerator: "Super+F5",
    });
  });

  it("rejects combinations without a primary modifier", () => {
    expect(acceleratorFromEvent(press("KeyA"), "macos").kind).toBe(
      "needsModifier",
    );
    expect(
      acceleratorFromEvent(press("KeyA", { shiftKey: true }), "macos").kind,
    ).toBe("needsModifier");
  });

  it("waits while only modifiers are held", () => {
    expect(
      acceleratorFromEvent(press("AltLeft", { altKey: true }, "Alt"), "macos")
        .kind,
    ).toBe("pending");
  });

  it("rejects keys it cannot name", () => {
    expect(
      acceleratorFromEvent(press("IntlYen", { altKey: true }), "macos").kind,
    ).toBe("unsupported");
  });

  it("names arrows, punctuation and function keys", () => {
    expect(keyNameForCode("ArrowUp")).toBe("Up");
    expect(keyNameForCode("Slash")).toBe("Slash");
    expect(keyNameForCode("F12")).toBe("F12");
    expect(keyNameForCode("F25")).toBeNull();
  });
});

describe("draw-key combos", () => {
  it("records bare keys and Shift combos without asking for a modifier", () => {
    expect(keyComboFromEvent(press("KeyP"), "macos")).toEqual({
      kind: "ok",
      accelerator: "P",
    });
    expect(
      keyComboFromEvent(press("BracketLeft", { shiftKey: true }, "{"), "macos"),
    ).toEqual({ kind: "ok", accelerator: "Shift+BracketLeft" });
  });

  it("uses the physical key under an IME", () => {
    expect(keyComboFromEvent(press("KeyP", {}, "ㅔ"), "macos")).toEqual({
      kind: "ok",
      accelerator: "P",
    });
  });

  it("orders modifiers like global shortcuts", () => {
    expect(
      keyComboFromEvent(
        press("KeyK", { metaKey: true, altKey: true, shiftKey: true }),
        "macos",
      ),
    ).toEqual({ kind: "ok", accelerator: "CmdOrCtrl+Alt+Shift+K" });
  });

  it("waits on modifiers and rejects unknown keys", () => {
    expect(
      keyComboFromEvent(
        press("ShiftLeft", { shiftKey: true }, "Shift"),
        "macos",
      ).kind,
    ).toBe("pending");
    expect(keyComboFromEvent(press("IntlYen"), "macos").kind).toBe(
      "unsupported",
    );
  });
});

describe("readable accelerators", () => {
  it("uses symbols on macOS in the usual order", () => {
    expect(formatAccelerator("BracketLeft", "macos")).toBe("[");
    expect(formatAccelerator("Backspace", "macos")).toBe("⌫");
    expect(formatAccelerator("CmdOrCtrl+Shift+K", "macos")).toBe("⇧⌘K");
    expect(formatAccelerator("Alt+P", "macos")).toBe("⌥P");
  });

  it("spells modifiers out elsewhere", () => {
    expect(formatAccelerator("CmdOrCtrl+Shift+K", "windows")).toBe(
      "Ctrl+Shift+K",
    );
    expect(formatAccelerator("Alt+BracketRight", "linux")).toBe("Alt+]");
    expect(formatAccelerator("Backspace", "windows")).toBe("Backspace");
  });

  it("shows nothing for an empty binding", () => {
    expect(formatAccelerator("", "macos")).toBe("");
  });
});
