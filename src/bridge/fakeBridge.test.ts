import { describe, expect, it } from "vitest";
import { createFakeBridge, FAKE_UNAVAILABLE_SHORTCUTS } from "./fakeBridge";
import { DEFAULT_DRAW_KEYS, DEFAULT_SETTINGS, type Session } from "./types";

describe("fake bridge", () => {
  it("starts in draw mode and emits session changes", async () => {
    const bridge = createFakeBridge();
    const seen: Session[] = [];
    await bridge.onSessionChanged((session) => seen.push(session));
    expect((await bridge.getBootstrap()).session.active).toBe(true);
    await bridge.updateSession({ board: "white" });
    const off = await bridge.updateSession({ active: false });
    expect(off.board).toBe("none");
    expect(seen.map((session) => session.board)).toEqual(["white", "none"]);
  });

  it("rejects invalid patches like the core", async () => {
    const bridge = createFakeBridge();
    await expect(bridge.updateSession({ width: 99 })).rejects.toMatchObject({
      code: "invalid_argument",
    });
  });

  it("rejects an unavailable shortcut and keeps the previous settings", async () => {
    const bridge = createFakeBridge();
    const shortcuts = {
      ...DEFAULT_SETTINGS.shortcuts,
      toggleDraw: FAKE_UNAVAILABLE_SHORTCUTS[0],
    };
    await expect(
      bridge.saveSettings({ ...DEFAULT_SETTINGS, shortcuts }),
    ).rejects.toMatchObject({
      code: "shortcut_unavailable",
    });
    expect(bridge.controls.snapshot().settings).toEqual(DEFAULT_SETTINGS);
  });

  it("rejects draw keys the core would reject", async () => {
    const bridge = createFakeBridge();
    const drawKeys = { ...DEFAULT_DRAW_KEYS, pen: ["Escape"] };
    await expect(
      bridge.saveSettings({ ...DEFAULT_SETTINGS, drawKeys }),
    ).rejects.toMatchObject({ code: "invalid_settings" });
  });

  it("clears the overlays on leaving draw mode only with clear", async () => {
    const bridge = createFakeBridge();
    const commands: string[] = [];
    await bridge.onOverlayCommand((command) => commands.push(command.type));
    await bridge.updateSession({ active: false });
    expect(commands).toEqual([]);
    await bridge.updateSession({ active: true });
    bridge.controls.setSettings({ exitDrawings: "clear" });
    await bridge.updateSession({ active: false });
    expect(commands).toEqual(["clear"]);
  });

  it("gives each clear an id and steps only ids it sent", async () => {
    const bridge = createFakeBridge();
    const commands: unknown[] = [];
    await bridge.onOverlayCommand((command) => commands.push(command));
    await bridge.clearAll();
    await bridge.clearAll();
    await bridge.stepSharedClear(2, "undo");
    await bridge.stepSharedClear(2, "redo");
    expect(commands).toEqual([
      { type: "clear", id: 1 },
      { type: "clear", id: 2 },
      { type: "undo-clear", id: 2 },
      { type: "redo-clear", id: 2 },
    ]);
    await expect(bridge.stepSharedClear(3, "undo")).rejects.toMatchObject({
      code: "invalid_argument",
    });
  });

  it("captures without a path", async () => {
    await expect(createFakeBridge().captureScreen("file")).resolves.toEqual({
      path: null,
    });
  });
});
