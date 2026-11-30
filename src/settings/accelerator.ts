import type { Platform } from "../bridge";

// Converts a key press into a Tauri accelerator string such as
// "Alt+Shift+D" or "CmdOrCtrl+Shift+K". Uses `event.code` so the result does
// not depend on the keyboard layout or on Option producing special characters.

export interface AcceleratorInput {
  readonly key: string;
  readonly code: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
}

export type AcceleratorResult =
  | { readonly kind: "ok"; readonly accelerator: string }
  /** Only modifiers are down so far; keep listening. */
  | { readonly kind: "pending" }
  /** A global shortcut needs Cmd/Ctrl, Alt or Super, not just Shift. */
  | { readonly kind: "needsModifier" }
  | { readonly kind: "unsupported" };

const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  "Meta",
  "Control",
  "Alt",
  "AltGraph",
  "Shift",
  "OS",
  "Super",
  "Hyper",
  "Fn",
  "CapsLock",
]);

const NAMED_CODES: Readonly<Record<string, string>> = {
  Space: "Space",
  Enter: "Enter",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  Escape: "Escape",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Minus: "Minus",
  Equal: "Equal",
  BracketLeft: "BracketLeft",
  BracketRight: "BracketRight",
  Backslash: "Backslash",
  Semicolon: "Semicolon",
  Quote: "Quote",
  Backquote: "Backquote",
  Comma: "Comma",
  Period: "Period",
  Slash: "Slash",
};

const MAX_FUNCTION_KEY = 24;

/** Accelerator key name for a physical key code, or null if unsupported. */
export function keyNameForCode(code: string): string | null {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1];
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit) return digit[1];
  const fn = /^F([0-9]{1,2})$/.exec(code);
  if (fn && Number(fn[1]) >= 1 && Number(fn[1]) <= MAX_FUNCTION_KEY)
    return `F${fn[1]}`;
  return NAMED_CODES[code] ?? null;
}

function modifierNames(input: AcceleratorInput, platform: Platform): string[] {
  const isMac = platform === "macos";
  const command = isMac ? input.metaKey : input.ctrlKey;
  const extraCtrl = isMac && input.ctrlKey;
  const superKey = !isMac && input.metaKey;
  return [
    command ? "CmdOrCtrl" : null,
    extraCtrl ? "Ctrl" : null,
    superKey ? "Super" : null,
    input.altKey ? "Alt" : null,
    input.shiftKey ? "Shift" : null,
  ].filter((name): name is string => name !== null);
}

export type KeyComboResult = Exclude<
  AcceleratorResult,
  { readonly kind: "needsModifier" }
>;

/**
 * Any key, with or without modifiers, in accelerator form ("P", "Shift+P",
 * "CmdOrCtrl+K"). Draw-mode keys are recorded and matched with this.
 */
export function keyComboFromEvent(
  input: AcceleratorInput,
  platform: Platform,
): KeyComboResult {
  if (MODIFIER_KEYS.has(input.key)) return { kind: "pending" };
  const key = keyNameForCode(input.code);
  if (key === null) return { kind: "unsupported" };
  const modifiers = modifierNames(input, platform);
  return { kind: "ok", accelerator: [...modifiers, key].join("+") };
}

/** A global shortcut: like `keyComboFromEvent`, but needs a modifier other than Shift. */
export function acceleratorFromEvent(
  input: AcceleratorInput,
  platform: Platform,
): AcceleratorResult {
  const combo = keyComboFromEvent(input, platform);
  if (combo.kind !== "ok") return combo;
  const modifiers = combo.accelerator.split("+").slice(0, -1);
  const hasPrimary = modifiers.some((name) => name !== "Shift");
  if (!hasPrimary) return { kind: "needsModifier" };
  return combo;
}

/** Splits "Alt+Shift+P" into its modifiers and key. */
export function splitAccelerator(accelerator: string): {
  readonly modifiers: readonly string[];
  readonly key: string;
} {
  const parts = accelerator.split("+");
  return { modifiers: parts.slice(0, -1), key: parts[parts.length - 1] };
}

const MAC_MODIFIER_LABELS: Readonly<Record<string, string>> = {
  CmdOrCtrl: "⌘",
  Ctrl: "⌃",
  Super: "⌘",
  Alt: "⌥",
  Shift: "⇧",
};

/** macOS lists modifiers as ⌃⌥⇧⌘. */
const MAC_MODIFIER_ORDER: readonly string[] = [
  "Ctrl",
  "Alt",
  "Shift",
  "CmdOrCtrl",
  "Super",
];

const OTHER_MODIFIER_LABELS: Readonly<Record<string, string>> = {
  CmdOrCtrl: "Ctrl",
  Ctrl: "Ctrl",
  Super: "Win",
  Alt: "Alt",
  Shift: "Shift",
};

const KEY_LABELS: Readonly<Record<string, string>> = {
  BracketLeft: "[",
  BracketRight: "]",
  Minus: "-",
  Equal: "=",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Escape: "Esc",
  Up: "↑",
  Down: "↓",
  Left: "←",
  Right: "→",
};

const MAC_KEY_LABELS: Readonly<Record<string, string>> = {
  Backspace: "⌫",
  Delete: "⌦",
  Enter: "↩",
  Tab: "⇥",
};

/**
 * Human-readable form of an accelerator: "⌥⇧P" on macOS, "Alt+Shift+P"
 * elsewhere. Shared by the toolbar tooltips and the settings window.
 */
export function formatAccelerator(
  accelerator: string,
  platform: Platform,
): string {
  if (accelerator === "") return "";
  const { modifiers, key } = splitAccelerator(accelerator);
  const isMac = platform === "macos";
  const keyLabel =
    (isMac ? MAC_KEY_LABELS[key] : undefined) ?? KEY_LABELS[key] ?? key;
  if (!isMac) {
    const names = modifiers.map((name) => OTHER_MODIFIER_LABELS[name] ?? name);
    return [...names, keyLabel].join("+");
  }
  const ordered = [...modifiers].sort(
    (a, b) => MAC_MODIFIER_ORDER.indexOf(a) - MAC_MODIFIER_ORDER.indexOf(b),
  );
  const symbols = ordered.map((name) => MAC_MODIFIER_LABELS[name] ?? name);
  return [...symbols, keyLabel].join("");
}
