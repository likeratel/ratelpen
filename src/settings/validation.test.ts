import { describe, expect, it } from "vitest";
import { DEFAULT_DRAW_KEYS, DEFAULT_SETTINGS } from "../bridge/types";
import { parseNumberInput, validateSettingsForm } from "./validation";

describe("settings form validation", () => {
  it("accepts the defaults", () => {
    expect(validateSettingsForm(DEFAULT_SETTINGS)).toEqual({
      ok: true,
      settings: DEFAULT_SETTINGS,
    });
  });

  it("allows disabled shortcuts", () => {
    const draft = {
      ...DEFAULT_SETTINGS,
      shortcuts: { toggleDraw: "", clearAll: "", toggleSpotlight: "" },
    };
    expect(validateSettingsForm(draft).ok).toBe(true);
  });

  it("rejects duplicate shortcuts", () => {
    const shortcuts = {
      ...DEFAULT_SETTINGS.shortcuts,
      clearAll: DEFAULT_SETTINGS.shortcuts.toggleDraw,
    };
    const result = validateSettingsForm({ ...DEFAULT_SETTINGS, shortcuts });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.shortcuts).toBeTruthy();
  });

  it.each([
    ["a reserved key", { pen: ["Escape"] }, "can't be used"],
    ["a key used twice", { pen: ["H"] }, "only once"],
    ["a global shortcut", { pen: ["Alt+Shift+S"] }, "global shortcut"],
  ])("rejects draw keys with %s", (_, change, message) => {
    const drawKeys = { ...DEFAULT_DRAW_KEYS, ...change };
    const result = validateSettingsForm({ ...DEFAULT_SETTINGS, drawKeys });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.drawKeys).toContain(message);
  });

  it("rejects more than two keys for one action and allows none", () => {
    const tooMany = { ...DEFAULT_DRAW_KEYS, pen: ["P", "Q", "W"] };
    const result = validateSettingsForm({
      ...DEFAULT_SETTINGS,
      drawKeys: tooMany,
    });
    expect(!result.ok && result.errors.drawKeys).toBeTruthy();
    const none = { ...DEFAULT_DRAW_KEYS, pen: [] };
    expect(
      validateSettingsForm({ ...DEFAULT_SETTINGS, drawKeys: none }).ok,
    ).toBe(true);
  });

  it("reports out-of-range and empty numbers per field", () => {
    const result = validateSettingsForm({
      ...DEFAULT_SETTINGS,
      defaultWidth: 0,
      fadeSeconds: parseNumberInput(""),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual([
      "defaultWidth",
      "fadeSeconds",
    ]);
  });
});
