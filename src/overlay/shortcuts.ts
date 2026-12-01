import {
  BOARDS,
  DRAW_KEY_ACTIONS,
  PALETTE_SIZE,
  WIDTH_MAX,
  WIDTH_MIN,
  type Board,
  type DrawKeyAction,
  type DrawKeys,
  type Platform,
  type Tool,
} from "../bridge/types";
import { keyComboFromEvent, splitAccelerator } from "../settings/accelerator";

// Pure mapping from key presses to overlay actions (CONTRACT.md, Keyboard).

export type OverlayAction =
  | { type: "tool"; tool: Tool }
  | { type: "color"; index: number }
  | { type: "setColor"; color: string }
  | { type: "width"; direction: -1 | 1 }
  | { type: "toggleFade" }
  | { type: "toggleSpotlight" }
  | { type: "cycleBoard" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "clear" }
  | { type: "exit" };

export interface KeyInput {
  readonly key: string;
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

/** Comfortable width stops for `[` / `]` and the toolbar buttons. */
export const WIDTH_STEPS: readonly number[] = [
  1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 40,
];

export function stepWidth(width: number, direction: -1 | 1): number {
  const next =
    direction > 0
      ? WIDTH_STEPS.find((step) => step > width)
      : [...WIDTH_STEPS].reverse().find((step) => step < width);
  const fallback = direction > 0 ? WIDTH_MAX : WIDTH_MIN;
  return next ?? fallback;
}

export function nextBoard(board: Board): Board {
  const index = BOARDS.indexOf(board);
  return BOARDS[(index + 1) % BOARDS.length];
}

function digitOf(input: KeyInput): number | null {
  const match = /^Digit([0-9])$/.exec(input.code);
  if (match) return Number(match[1]);
  return /^[0-9]$/.test(input.key) ? Number(input.key) : null;
}

/** Overlay action for each configurable draw-mode key. */
export const DRAW_KEY_ACTION: Readonly<Record<DrawKeyAction, OverlayAction>> = {
  pen: { type: "tool", tool: "pen" },
  highlighter: { type: "tool", tool: "highlighter" },
  line: { type: "tool", tool: "line" },
  arrow: { type: "tool", tool: "arrow" },
  rect: { type: "tool", tool: "rect" },
  ellipse: { type: "tool", tool: "ellipse" },
  text: { type: "tool", tool: "text" },
  eraser: { type: "tool", tool: "eraser" },
  scissors: { type: "tool", tool: "scissors" },
  thinner: { type: "width", direction: -1 },
  thicker: { type: "width", direction: 1 },
  fade: { type: "toggleFade" },
  spotlight: { type: "toggleSpotlight" },
  board: { type: "cycleBoard" },
  clear: { type: "clear" },
};

/**
 * Keys that never change: Esc, Cmd/Ctrl+Z (+Shift) and the palette digits.
 * Z is the physical key, like the draw keys and the reserved-key rules.
 */
function fixedAction(input: KeyInput): OverlayAction | null {
  const command = input.metaKey || input.ctrlKey;
  if (command) {
    if (input.code !== "KeyZ" || input.altKey) return null;
    return input.shiftKey ? { type: "redo" } : { type: "undo" };
  }
  if (input.altKey) return null;
  if (input.key === "Escape") return { type: "exit" };
  const digit = digitOf(input);
  if (digit !== null && digit >= 1 && digit <= PALETTE_SIZE)
    return { type: "color", index: digit - 1 };
  return null;
}

function boundAction(
  accelerator: string,
  drawKeys: DrawKeys,
): OverlayAction | null {
  const action = DRAW_KEY_ACTIONS.find((name) =>
    drawKeys[name].includes(accelerator),
  );
  return action ? DRAW_KEY_ACTION[action] : null;
}

/**
 * Maps a key press to an overlay action. Fixed keys come first, then the
 * user's draw keys, matched on the physical key (`event.code`) so an IME or
 * another script does not get in the way. A key bound without modifiers also
 * fires with Shift held, unless Shift+key is bound to something itself.
 */
export function actionForKey(
  input: KeyInput,
  drawKeys: DrawKeys,
  platform: Platform,
): OverlayAction | null {
  const fixed = fixedAction(input);
  if (fixed) return fixed;
  const combo = keyComboFromEvent(input, platform);
  if (combo.kind !== "ok") return null;
  const exact = boundAction(combo.accelerator, drawKeys);
  if (exact) return exact;
  const onlyShift =
    input.shiftKey && !input.metaKey && !input.ctrlKey && !input.altKey;
  if (!onlyShift) return null;
  const { key } = splitAccelerator(combo.accelerator);
  return boundAction(key, drawKeys);
}
