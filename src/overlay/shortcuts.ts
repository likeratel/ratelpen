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
  | { type: "exit" }
  | { type: "copy" }
  | { type: "cut" }
  | { type: "paste" }
  | { type: "selectAll" }
  | { type: "nudge"; dx: number; dy: number };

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
  select: { type: "tool", tool: "select" },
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

/** Pixels an arrow key moves the selection, and with Shift held. */
export const NUDGE_STEP = 1;
export const NUDGE_STEP_LARGE = 10;

const ARROW_DIRECTIONS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

/** Cmd/Ctrl + C, X, V, A (without Shift or Alt), by physical key. */
const CLIPBOARD_ACTIONS: Readonly<Record<string, OverlayAction>> = {
  KeyC: { type: "copy" },
  KeyX: { type: "cut" },
  KeyV: { type: "paste" },
  KeyA: { type: "selectAll" },
};

function commandAction(input: KeyInput): OverlayAction | null {
  if (input.altKey) return null;
  if (input.code === "KeyZ")
    return input.shiftKey ? { type: "redo" } : { type: "undo" };
  if (input.shiftKey) return null;
  return CLIPBOARD_ACTIONS[input.code] ?? null;
}

function nudgeAction(input: KeyInput): OverlayAction | null {
  const direction = ARROW_DIRECTIONS[input.code] ?? ARROW_DIRECTIONS[input.key];
  if (!direction) return null;
  const step = input.shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP;
  return { type: "nudge", dx: direction[0] * step, dy: direction[1] * step };
}

/**
 * Keys that never change: Esc, Cmd/Ctrl+Z (+Shift), Cmd/Ctrl+C/X/V/A, the
 * arrow keys (+Shift) and the palette digits. Letters are physical keys, like
 * the draw keys and the reserved-key rules (`isReservedDrawKey`).
 */
function fixedAction(input: KeyInput): OverlayAction | null {
  if (input.metaKey || input.ctrlKey) return commandAction(input);
  if (input.altKey) return null;
  if (input.key === "Escape") return { type: "exit" };
  const nudge = nudgeAction(input);
  if (nudge) return nudge;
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
