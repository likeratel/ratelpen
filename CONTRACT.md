# ratelpen IPC contract

The Rust core (`src-tauri`) owns windows, global shortcuts, the tray, settings persistence, cursor
tracking and screen capture. The web UI (`src`) owns drawing, the toolbar and the settings form.
They talk only through the commands and events below. All payloads are JSON with camelCase keys.

## Windows

| Label | URL | Purpose |
| --- | --- | --- |
| `overlay-<n>` | `index.html?view=overlay` | One per monitor. Transparent, borderless, always on top, covers the whole monitor. Created the first time draw mode or the spotlight is turned on. |
| `settings` | `index.html?view=settings` | Normal window, created on demand. |

Launching the app a second time opens the settings window of the running instance. So does a
stored shortcut that cannot be registered at launch. Closing the last window never quits the app.
Each overlay keeps its own drawing. Session state (tool, colour, …) is shared by all overlays.

## Types

```ts
type Tool = "pen" | "highlighter" | "line" | "arrow" | "rect" | "ellipse" | "text" | "eraser";
type Board = "none" | "white" | "black";
type SpotlightStyle = "halo" | "focus";

interface Session {            // not persisted; reset on launch from Settings defaults
  active: boolean;             // draw mode: overlays take input. false = click-through
  tool: Tool;
  color: string;               // "#rrggbb"
  width: number;               // 1..=40, logical px
  fadeEnabled: boolean;        // new ink disappears after settings.fadeSeconds
  spotlight: boolean;
  board: Board;                // forced to "none" whenever active becomes false
}

interface Settings {           // persisted as settings.json in the app config dir
  version: 1;
  shortcuts: {                 // Tauri accelerator strings; "" disables the shortcut
    toggleDraw: string;        // default "Alt+Tab" on macOS, "Alt+Shift+D" elsewhere
    clearAll: string;          // default "Alt+Shift+C"
    toggleSpotlight: string;   // default "Alt+Shift+S"
  };
  drawKeys: DrawKeys;          // optional in a stored file (added after 0.1.0); defaults below
  palette: string[];           // exactly 8 "#rrggbb" colours
  defaultColor: string;        // "#rrggbb"
  defaultWidth: number;        // 1..=40
  fadeSeconds: number;         // 1..=60
  fadeByDefault: boolean;
  spotlightStyle: SpotlightStyle;
  spotlightRadius: number;     // 20..=300, logical px
  clearOnExit: boolean;        // default true: clear every overlay when draw mode is turned off
  launchAtLogin: boolean;
  lockWhileDrawing: boolean;   // default true; optional in a stored file (added after 0.1.0)
}

// Draw-mode keys, 0..=2 accelerators per action (same format as `shortcuts`, but a bare key such as
// "P", "Backspace" or "BracketLeft" is allowed). An empty list leaves the action unbound.
interface DrawKeys {
  pen: string[]; highlighter: string[]; line: string[]; arrow: string[];
  rect: string[]; ellipse: string[]; text: string[]; eraser: string[];
  thinner: string[]; thicker: string[]; fade: string[]; spotlight: string[];
  board: string[]; clear: string[];
}

interface Bootstrap {
  settings: Settings;
  session: Session;
  platform: "macos" | "windows" | "linux";
  // Stored shortcuts the system refused to register (taken by another app).
  unavailableShortcuts: ("toggleDraw" | "clearAll" | "toggleSpotlight")[];
}

interface IpcError { code: string; message: string; }   // rejected value of every command
```

`width`, `defaultWidth`, `fadeSeconds` and `spotlightRadius` are integers. Unknown fields in a session
patch, in `Settings` or in `drawKeys` are rejected; `drawKeys` must list all 14 actions.

Draw keys are stored in canonical form, exactly as the settings window records them: modifiers only
from `CmdOrCtrl`, `Ctrl`, `Super`, `Alt`, `Shift`, in that order and each at most once, then one key
name: `A`–`Z`, `0`–`9`, `F1`–`F24`, or one of `Space Enter Tab Backspace Delete Escape Insert Home End
PageUp PageDown Up Down Left Right Minus Equal BracketLeft BracketRight Backslash Semicolon Quote
Backquote Comma Period Slash`. So `"Alt+Shift+P"` and `"BracketLeft"` are valid, but `"p"`, `"KeyP"`,
`"Shift+Alt+P"`, `"Cmd+K"` and `"Esc"` are not.

`drawKeys` is rejected with `invalid_settings` when an action has more than two keys, a key is not in
canonical form or not a valid accelerator, a key is reserved, the same key appears twice (also
across actions; compared as parsed shortcuts), or a key equals a non-empty global shortcut.
Reserved: `Escape` and `Space` with any modifiers, `1`–`8` alone or with `Shift`, and `Z` with
Cmd/Ctrl/Super but without `Alt` (undo/redo).

Error codes: `invalid_session`, `invalid_settings` (also malformed or duplicate shortcuts),
`invalid_argument`, `shortcut_unavailable`, `settings_save_failed`, `autostart_failed`,
`capture_permission`, `capture_failed`, `window_failed`.

Default palette: `#ff3b30 #ff9500 #ffd60a #34c759 #0a84ff #bf5af2 #ffffff #1c1c1e`.
Default draw keys: pen `P`, highlighter `H`, line `L`, arrow `A`, rect `R`, ellipse `O`, text `T`,
eraser `E`, thinner `BracketLeft`, thicker `BracketRight`, fade `F`, spotlight `S`, board `B`,
clear `D` and `Backspace`.
Default colour `#ff3b30`, width `4`, fade `5`s off, spotlight style `focus`, radius `60`.

## Commands (UI → core)

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `get_bootstrap` | – | `Bootstrap` | |
| `update_session` | `{ patch: Partial<Session> }` | `Session` | Validates every field, applies side effects (click-through, focus, cursor tracking), emits `session-changed`. |
| `save_settings` | `{ settings: Settings }` | `Settings` | Validates, re-registers global shortcuts, applies launch at login, persists, emits `settings-changed`. Unchanged shortcuts that failed earlier are only retried and never fail the call. On a new or changed shortcut that cannot be registered: rejects with `code: "shortcut_unavailable"` and leaves the previous settings in force. |
| `report_content` | `{ hasContent: boolean }` | – | Called by an overlay when it goes from empty to non-empty or back. The core hides overlays only when draw mode is off, spotlight is off and no overlay has content, and shows them again (click-through) when content is reported while draw mode is off. |
| `capture_screen` | `{ destination: "file" \| "clipboard" }` | `{ path: string \| null }` | Captures the monitor of the calling overlay, annotations included. `file` writes `ratelpen-YYYYMMDD-HHMMSS.png` into the user's Pictures folder under `ratelpen/`. Rejects with `code: "capture_permission"` when screen recording is not permitted, `code: "capture_failed"` otherwise. A second capture within the same second gets a `-2`, `-3`, … suffix; files are never overwritten. A call made while another capture is running is rejected with `capture_failed`. The UI hides its toolbar before calling. |
| `open_settings` | – | – | Turns draw mode off and shows the settings window. |
| `quit_app` | – | – | |

## Events (core → UI)

| Event | Payload | Target |
| --- | --- | --- |
| `session-changed` | `Session` | all windows |
| `settings-changed` | `Settings` | all windows |
| `overlay-command` | `{ type: "clear" \| "lock-permission" \| "lock-failed" }` | all overlays. `clear`: tray menu, global shortcut. The lock types: see Interaction lock. |
| `cursor` | `{ x: number, y: number } \| null` | each overlay, in that overlay's logical CSS pixels; `null` when the cursor is on another monitor. Sent at up to 60 Hz while `session.spotlight` is true; unchanged positions are skipped but re-sent every 0.5 s. |

## Keyboard (handled by the focused overlay while draw mode is on)

Fixed: `1`–`8` palette colour, `Cmd/Ctrl+Z` undo, `Shift+Cmd/Ctrl+Z` redo, `Esc` leave draw mode.
Configurable through `settings.drawKeys` (defaults): `P` pen, `H` highlighter, `L` line, `A` arrow,
`R` rectangle, `O` ellipse, `T` text, `E` eraser, `[` / `]` thinner / thicker, `F` fading ink,
`S` spotlight, `B` cycle board, `D`/`Backspace` clear this screen (the `clear` action).
All draw-mode keys, undo/redo included, follow the physical key position (`event.code`): an IME or a
non-Latin input source does not change them, and on other Latin layouts (AZERTY, Dvorak, …) they sit
at their QWERTY positions. The overlay checks the fixed keys first, then turns the key press into a
canonical accelerator and looks it up in `drawKeys`. A
key bound without modifiers also fires with only `Shift` held, unless `Shift`+that key is bound itself.
Global shortcuts the overlay recognises itself (see Interaction lock) take precedence. In Settings, a
plain `Tab` or `Shift+Tab` moves focus between fields and so cannot be recorded as a draw key.
Holding `Space` turns the pointer into a selection tool: click selects a shape (`Shift` toggles one),
dragging a shape moves the selection, dragging over empty space selects what the rectangle touches.
With a selection, the `clear` keys (`D` and `Backspace` by default) delete it and `Esc` drops it instead of leaving draw mode.
Holding `Shift` while dragging constrains lines to 45° steps and rectangles/ellipses to squares/circles.

Double-clicking a text while `Space` is held, or clicking it with the text tool, opens it for editing.
While `session.spotlight` is on, the overlay draws nothing and shows no tool as selected; choosing a
tool sends `{ tool, spotlight: false }`.

## Kept in the web view's storage

Not part of the IPC: the toolbar position (`ratelpen.toolbarPosition`) and the user's favourite
colours (`ratelpen.favoriteColors`, at most 10 `#rrggbb` strings) and the colour last used with each
tool (`ratelpen.toolColors`) live in `localStorage`. Once a tool has a remembered colour it wins over
`settings.defaultColor`, which then only seeds tools that have never been used.

## Interaction lock

While draw mode is on and `settings.lockWhileDrawing` is true, the core holds the keyboard on macOS: an
event tap takes key presses and trackpad gestures before the system does and hands the key presses to
ratelpen only, so the app switcher, Mission Control and other apps' shortcuts do not fire. Media keys
are not touched. The setting is read when draw mode is turned on; changing it while drawing applies the
next time.

Ways out that do not depend on the overlay's web view, all handled inside the tap:

- the `toggleDraw` shortcut leaves draw mode (its key repeat is swallowed until the key is released, so
  holding it cannot switch draw mode back on);
- Force Quit (`Cmd+Option+Esc`) is let through and also leaves draw mode;
- whenever ratelpen is not the active app, everything is let through.

macOS allows the tap only after the user adds ratelpen under Privacy & Security › Accessibility. The
first time ever, the core lets macOS show its dialog and leaves draw mode so the dialog can be clicked.
After that, turning draw mode on without the permission works unlocked and the core sends
`overlay-command { type: "lock-permission" }` once per launch (`"lock-failed"` when the tap cannot be
created).

The overlay recognises `clearAll` (clears this screen) and `toggleSpotlight` itself while it has the
keyboard, and `toggleDraw` too when its key is one the tap does not know. Not implemented on Windows.
