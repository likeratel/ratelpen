import type { CaptureDestination, Platform } from "../bridge";
import type { OverlayAction } from "./shortcuts";

/** Everything the toolbar and the keyboard can ask the overlay to do. */
export type UiAction =
  | OverlayAction
  | { type: "capture"; destination: CaptureDestination }
  | { type: "openSettings" };

export interface CommandShortcuts {
  readonly undo: string;
  readonly redo: string;
  readonly copy: string;
  readonly cut: string;
  readonly paste: string;
  readonly selectAll: string;
  /** Alt+drag on the selection. */
  readonly duplicate: string;
}

/** Shortcut labels for commands with modifiers, per platform. */
export function commandShortcuts(platform: Platform): CommandShortcuts {
  return platform === "macos"
    ? {
        undo: "⌘Z",
        redo: "⇧⌘Z",
        copy: "⌘C",
        cut: "⌘X",
        paste: "⌘V",
        selectAll: "⌘A",
        duplicate: "⌥",
      }
    : {
        undo: "Ctrl+Z",
        redo: "Ctrl+Shift+Z",
        copy: "Ctrl+C",
        cut: "Ctrl+X",
        paste: "Ctrl+V",
        selectAll: "Ctrl+A",
        duplicate: "Alt",
      };
}

/** Label of the fixed key that leaves draw mode. */
export const EXIT_KEY_LABEL = "Esc";
