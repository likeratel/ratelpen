import {
  DRAW_KEY_ACTIONS,
  PALETTE_SIZE,
  type DrawKeyAction,
  type DrawKeys,
  type Settings,
} from "../bridge/types";
import { splitAccelerator } from "./accelerator";

// Rules for the configurable draw-mode keys (CONTRACT.md, Keyboard). The core
// checks the same rules in `Settings::validate`.

/** Modifiers that turn Z into undo/redo and C, X, V, A into the clipboard keys. */
const COMMAND_MODIFIERS: ReadonlySet<string> = new Set([
  "CmdOrCtrl",
  "Ctrl",
  "Super",
]);

/** Keys the overlay keeps for itself whatever modifiers are held. */
const ALWAYS_RESERVED_KEYS: ReadonlySet<string> = new Set(["ESCAPE", "SPACE"]);

/** Copy, cut, paste and select all, with a command modifier. */
const CLIPBOARD_KEYS: ReadonlySet<string> = new Set(["C", "X", "V", "A"]);

/** Nudge the selection, alone or with Shift. */
const ARROW_KEYS: ReadonlySet<string> = new Set([
  "UP",
  "DOWN",
  "LEFT",
  "RIGHT",
]);

function isPaletteDigit(key: string): boolean {
  const digit = Number(key);
  return /^[0-9]$/.test(key) && digit >= 1 && digit <= PALETTE_SIZE;
}

/**
 * Keys with a fixed meaning: Esc, Space, the palette digits 1–8 (also with
 * Shift), Cmd/Ctrl+Z with or without Shift (undo, redo), Cmd/Ctrl+C, X, V, A
 * without Alt or Shift (copy, cut, paste, select all) and the arrow keys
 * alone or with Shift (nudge). Same rules as `is_reserved_draw_key` in Rust.
 */
export function isReservedDrawKey(accelerator: string): boolean {
  const { modifiers, key } = splitAccelerator(accelerator);
  const upperKey = key.toUpperCase();
  if (ALWAYS_RESERVED_KEYS.has(upperKey)) return true;
  const onlyShift = modifiers.every((name) => name === "Shift");
  if (onlyShift && (isPaletteDigit(key) || ARROW_KEYS.has(upperKey)))
    return true;
  const command = modifiers.some((name) => COMMAND_MODIFIERS.has(name));
  const alt = modifiers.includes("Alt");
  if (upperKey === "Z") return command && !alt;
  return (
    CLIPBOARD_KEYS.has(upperKey) &&
    command &&
    !alt &&
    !modifiers.includes("Shift")
  );
}

export type DrawKeyProblem = "reserved" | "duplicate" | "global";

/** Every bound key with its action, in settings order. */
export function drawKeyBindings(
  drawKeys: DrawKeys,
): ReadonlyArray<readonly [DrawKeyAction, string]> {
  return DRAW_KEY_ACTIONS.flatMap((action) =>
    drawKeys[action].map((accelerator) => [action, accelerator] as const),
  );
}

/** First rule the draw keys break, or null when they are fine. */
export function drawKeysProblem(
  settings: Pick<Settings, "drawKeys" | "shortcuts">,
): DrawKeyProblem | null {
  const keys = drawKeyBindings(settings.drawKeys).map(([, key]) => key);
  if (keys.some(isReservedDrawKey)) return "reserved";
  if (new Set(keys).size !== keys.length) return "duplicate";
  const globals = Object.values(settings.shortcuts).filter(
    (shortcut) => shortcut !== "",
  );
  if (keys.some((key) => globals.includes(key))) return "global";
  return null;
}
