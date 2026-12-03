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
type Tool = "select" | "pen" | "highlighter" | "line" | "arrow" | "rect" | "ellipse" | "text" | "eraser" | "scissors";
type Board = "none" | "white" | "black";
type SpotlightStyle = "halo" | "focus";
type ExitDrawings = "clear" | "hide" | "keep";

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
  drawKeys: DrawKeys;          // optional in a stored file (added after 0.1.0); defaults below; see Migration
  palette: string[];           // exactly 8 "#rrggbb" colours
  defaultColor: string;        // "#rrggbb"
  defaultWidth: number;        // 1..=40
  fadeSeconds: number;         // 1..=60
  fadeByDefault: boolean;
  spotlightStyle: SpotlightStyle;
  spotlightRadius: number;     // 20..=300, logical px
  exitDrawings: ExitDrawings;  // what leaving draw mode does to the drawings; default "hide" (see below)
  launchAtLogin: boolean;
  lockWhileDrawing: boolean;   // default true; optional in a stored file (added after 0.1.0)
}

// Draw-mode keys, 0..=2 accelerators per action (same format as `shortcuts`, but a bare key such as
// "P", "Backspace" or "BracketLeft" is allowed). An empty list leaves the action unbound.
interface DrawKeys {
  select: string[];
  pen: string[]; highlighter: string[]; line: string[]; arrow: string[];
  rect: string[]; ellipse: string[]; text: string[]; eraser: string[]; scissors: string[];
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
patch, in `Settings` or in `drawKeys` are rejected; `drawKeys` must list all 16 actions.

Draw keys are stored in canonical form, exactly as the settings window records them: modifiers only
from `CmdOrCtrl`, `Ctrl`, `Super`, `Alt`, `Shift`, in that order and each at most once, then one key
name: `A`–`Z`, `0`–`9`, `F1`–`F24`, or one of `Space Enter Tab Backspace Delete Escape Insert Home End
PageUp PageDown Up Down Left Right Minus Equal BracketLeft BracketRight Backslash Semicolon Quote
Backquote Comma Period Slash`. So `"Alt+Shift+P"` and `"BracketLeft"` are valid, but `"p"`, `"KeyP"`,
`"Shift+Alt+P"`, `"Cmd+K"` and `"Esc"` are not.

`drawKeys` is rejected with `invalid_settings` when an action has more than two keys, a key is not in
canonical form or not a valid accelerator, a key is reserved, the same key appears twice (also
across actions; compared as parsed shortcuts), or a key equals a non-empty global shortcut.
Reserved: `Escape` and `Space` with any modifiers, `1`–`8` alone or with `Shift`, `Z` with
Cmd/Ctrl/Super but without `Alt` (undo/redo), `C`, `X`, `V` and `A` with Cmd/Ctrl/Super but
without `Alt` and without `Shift` (copy, cut, paste, select all), and `Up`, `Down`, `Left`, `Right`
alone or with `Shift` (nudge).

Error codes: `invalid_session`, `invalid_settings` (also malformed or duplicate shortcuts),
`invalid_argument`, `shortcut_unavailable`, `settings_save_failed`, `autostart_failed`,
`capture_permission`, `capture_failed`, `window_failed`.

Default palette: `#ff3b30 #ff9500 #ffd60a #34c759 #0a84ff #bf5af2 #ffffff #1c1c1e`.
Default draw keys: select `V`, pen `P`, highlighter `H`, line `L`, arrow `A`, rect `R`, ellipse `O`, text `T`,
eraser `E`, scissors `D`, thinner `BracketLeft`, thicker `BracketRight`, fade `F`, spotlight `S`,
board `B`, clear `Backspace`.

Default colour `#ff3b30`, width `4`, fade `5`s off, spotlight style `focus`, radius `60`,
`exitDrawings` `hide`.

### Migration of stored settings

The core migrates `settings.json` before parsing it; a migrated file is never replaced by defaults:

- `clearOnExit` (0.1.0 to 0.3.0) becomes `exitDrawings`: `true` → `"hide"`, `false` → `"keep"`. A file
  with neither gets `"hide"`.
- draw keys that became reserved after 0.3.0 (Cmd/Ctrl/Super + `C`, `X`, `V`, `A` without `Alt` and
  `Shift`; the arrow keys alone or with `Shift`) are removed from every action; the rest of the file
  is kept. Keys that were already reserved before are left for validation to reject.
- no `drawKeys` (0.1.0): the default draw keys.
- `drawKeys` without `scissors` (0.2.0): if `clear` is exactly `["D", "Backspace"]` (the 0.2.0
  default) it becomes `["Backspace"]` and `scissors` gets `["D"]`. Otherwise `scissors` gets `["D"]`
  when no other draw key and no global shortcut is `D`, and `[]` when one is.
- `drawKeys` without `select` (0.3.0 and earlier): `select` gets `["V"]` when no other draw key and
  no global shortcut is `V` (compared as parsed shortcuts, so `Alt+V` does not count), and `[]` when
  one is.

The migrated settings are written back the next time settings are saved. Over IPC, `scissors` and `select` are
required like every other action, and so is `exitDrawings`. Over IPC `clearOnExit` is an unknown field
and is rejected.

## Commands (UI → core)

| Command | Arguments | Returns | Notes |
| --- | --- | --- | --- |
| `get_bootstrap` | – | `Bootstrap` | |
| `update_session` | `{ patch: Partial<Session> }` | `Session` | Validates every field, applies side effects (click-through, focus, cursor tracking), emits `session-changed`. |
| `save_settings` | `{ settings: Settings }` | `Settings` | Validates, re-registers global shortcuts, applies launch at login, persists, emits `settings-changed`. Unchanged shortcuts that failed earlier are only retried and never fail the call. On a new or changed shortcut that cannot be registered: rejects with `code: "shortcut_unavailable"` and leaves the previous settings in force. |
| `clear_all` | – | – | Clears every overlay: sends `overlay-command { type: "clear", id }` with a fresh `id` to each. The toolbar bin, the `clear` keys without a selection and the `clearAll` shortcut recognised by the overlay all go through it. See Clearing. |
| `step_shared_clear` | `{ id: number, step: "undo" \| "redo" }` | – | Sends `overlay-command { type: "undo-clear" \| "redo-clear", id }` to every overlay. Rejects with `code: "invalid_argument"` when `id` is not a clear the core has sent. See Clearing. |
| `capture_screen` | `{ destination: "file" \| "clipboard" }` | `{ path: string \| null }` | Captures the monitor of the calling overlay, annotations included. `file` writes `ratelpen-YYYYMMDD-HHMMSS.png` into the user's Pictures folder under `ratelpen/`. Rejects with `code: "capture_permission"` when screen recording is not permitted, `code: "capture_failed"` otherwise. A second capture within the same second gets a `-2`, `-3`, … suffix; files are never overwritten. A call made while another capture is running is rejected with `capture_failed`. The UI hides its toolbar before calling. |
| `open_settings` | – | – | Turns draw mode off and shows the settings window. |
| `quit_app` | – | – | |

## Events (core → UI)

| Event | Payload | Target |
| --- | --- | --- |
| `session-changed` | `Session` | all windows |
| `settings-changed` | `Settings` | all windows |
| `overlay-command` | `{ type: "clear" \| "undo-clear" \| "redo-clear", id: number }` or `{ type: "lock-permission" \| "lock-failed" }` | all overlays. `clear`: `clear_all`, tray menu, global shortcut, leaving draw mode with `exitDrawings: "clear"`; `id` is a positive integer, the same for every overlay. `undo-clear` / `redo-clear`: `step_shared_clear`. See Clearing. The lock types: see Interaction lock. |
| `cursor` | `{ x: number, y: number } \| null` | each overlay, in that overlay's logical CSS pixels; `null` when the cursor is on another monitor. Sent at up to 60 Hz while `session.spotlight` is true; unchanged positions are skipped but re-sent every 0.5 s. |

## Keyboard (handled by the focused overlay while draw mode is on)

Fixed: `1`–`8` palette colour, `Cmd/Ctrl+Z` undo, `Shift+Cmd/Ctrl+Z` redo, `Cmd/Ctrl+C` copy,
`Cmd/Ctrl+X` cut, `Cmd/Ctrl+V` paste, `Cmd/Ctrl+A` select all (each without `Shift` or `Alt`), the
arrow keys nudge the selection 1 px (with `Shift` 10 px; without a selection they do nothing),
`Esc` leave draw mode.
Configurable through `settings.drawKeys` (defaults): `V` select, `P` pen, `H` highlighter, `L` line, `A` arrow,
`R` rectangle, `O` ellipse, `T` text, `E` eraser, `D` scissors, `[` / `]` thinner / thicker,
`F` fading ink, `S` spotlight, `B` cycle board, `Backspace` clear every screen (the `clear` action, through `clear_all`).
`Delete` is not bound by default.
All draw-mode keys, undo/redo included, follow the physical key position (`event.code`): an IME or a
non-Latin input source does not change them, and on other Latin layouts (AZERTY, Dvorak, …) they sit
at their QWERTY positions. The overlay checks the fixed keys first, then turns the key press into a
canonical accelerator and looks it up in `drawKeys`. A
key bound without modifiers also fires with only `Shift` held, unless `Shift`+that key is bound itself.
Global shortcuts the overlay recognises itself (see Interaction lock) take precedence. In Settings, a
plain `Tab` or `Shift+Tab` moves focus between fields and so cannot be recorded as a draw key.
The fixed keys are checked before `drawKeys`, so a stray stored binding cannot override them.
With a selection, the `clear` keys (`Backspace` by default) delete it and `Esc` drops it instead of
leaving draw mode. Selection behaviour is described under Selection.
Holding `Shift` while dragging constrains lines to 45° steps and rectangles/ellipses to squares/circles.

Double-clicking a text in select mode (see Selection), or clicking it with the text tool, opens it for
editing.
While `session.spotlight` is on, the overlay draws nothing and shows no tool as selected; choosing a
tool sends `{ tool, spotlight: false }`.

## Selection

UI-only; the core just stores the tool. **Select mode** is the `select` tool, or any tool while `Space`
is held (`Space` is a temporary switch). In select mode a click picks a shape (`Shift` toggles one),
dragging a shape selects and moves it, and dragging over empty space selects what the rectangle
touches. Hovering a shape in select mode outlines the shape a click would pick (not while the pointer
is over the selection box, and not for shapes already selected).

The selection is framed by one dashed box (the selected ink's bounds plus 4 px) with a handle on each
corner. The box is the selection's handle **in every tool**, no `Space` needed:

- Pressing inside the box (on ink or on empty space) starts a move. The pointer must travel 3 px
  before a move, a copy or a resize takes effect; a shorter press is a click, which changes
  nothing, except in select mode, where clicking a shape inside the box selects just that shape.
- Pressing on a corner handle resizes. A handle's hit area reaches 10 px out from the corner but
  into the box at most a quarter of the box's shorter side (and at most 10 px), so the middle of
  even a small box moves it; the drawn handle (9 px, smaller in such boxes) lies within that area.
  A selection whose geometry has less than 1 px of extent on both axes (a dot) has no handles.
  A resize scales the selection around the opposite corner of its geometry bounds (points and ends
  without the stroke width), so the dragged corner follows the pointer. `Shift` keeps the aspect
  ratio (both axes take the larger factor). Dragging past the opposite corner mirrors the
  selection; an axis never shrinks below 1 px, and an axis with less than 1 px of extent (a
  vertical line's width) is not scaled. Stroke widths do not scale. Text scales its font by the geometric mean `sqrt(|sx·sy|)` (at least 4 px), keeps its box
  centred where the scale puts the old centre, and is never mirrored.
- With `Alt` held when the press starts, the drop adds moved copies (new ids, `createdAt` = now) and
  leaves the originals; the copies become the selection.
- Pressing outside the box drops the selection and the tool acts as usual (in select mode: picks or
  starts a rectangle).

The pointer shows `move` over the box and diagonal resize cursors over the handles. The selection
keys (Keyboard): `Cmd/Ctrl+C` copies the selected shapes to the overlay's own clipboard, `Cmd/Ctrl+X`
copies and deletes them, `Cmd/Ctrl+V` adds copies with new ids 16 px right of and below the last
copy or paste (repeated pastes cascade) and selects them, `Cmd/Ctrl+A` selects every shape on this
display. The clipboard lives in memory in each overlay web view, so it holds what was copied on that
display only, and it is never the system clipboard. Pasted and duplicated fading ink gets a fresh
`createdAt`, so it fades from the start instead of vanishing at once.

Undo: a move, resize, duplicate, cut, paste or delete is one step each. Arrow-key nudges of the same
selection less than 1 s apart, with no other change in between, share one step.

## Leaving draw mode

`settings.exitDrawings` decides what happens to the drawings when draw mode is turned off:

- `clear`: the core sends `overlay-command { type: "clear", id }` to every overlay (see Clearing).
  Drawings that are still there while draw mode is off (the setting was switched to `clear` after
  leaving) are not shown; they come back with draw mode and are cleared the next time it is left.
- `hide` (default): every overlay keeps its drawing and its undo history in memory. While draw mode is
  off the overlay does not show its ink, also not while the spotlight is on. Turning draw mode on shows the drawings again,
  unchanged. Fading ink keeps its timers and may expire while hidden. The `clearAll` shortcut and the
  tray's Clear All still clear hidden drawings.
- `keep`: the drawings stay on screen, click-through, until cleared.

Saving settings re-applies this rule right away (e.g. switching to `keep` while drawings are hidden
shows them). Capturing only happens in draw mode, so it is unaffected.

Whatever the setting, an overlay window, once created, stays on screen (click-through, transparent)
when draw mode is off: the core no longer hides and re-shows the windows, which made quick toggles lag
or get lost. Turning draw mode on focuses the overlay under the cursor first, then makes the other
overlays take input, then installs the keyboard lock.

## Clearing

Every clear clears every overlay. The core gives each clear a fresh `id` and sends it to every
overlay; each overlay clears itself as one undo step and remembers the `id`. While the clear is still
an overlay's latest change, undo there calls `step_shared_clear { id, step: "undo" }` instead of
undoing locally, and every overlay whose latest change is still that clear undoes it (an overlay that
was already empty only drops the link); redo works the same way with `"redo"`. Any other change on an
overlay (drawing, erasing, fading ink expiring) ends the link there, so that overlay's own later steps
undo first and the clear is then undone on that overlay alone. An overlay that an earlier clear left
empty and still linked moves that link to the new `id` when another clear arrives (keeping what the
earlier clear removed there), so one undo after the latest clear brings every overlay back. A held `clear` key clears once; its key repeat is ignored.

## Eraser and scissors

Both are UI-only; the core just stores the tool. The **scissors** delete every whole shape (stroke,
line, arrow, rectangle, ellipse or text) that a 12 px radius circle around the pointer touches. The
**eraser** rubs out only the ink it passes over: its diameter is `clamp(3 × session.width + 12, 16, 96)`
CSS px, and the pointer shows a ring that size. A stroke is cut where the painted ink (half its
painted width counts, so a highlighter's triple width too) meets the eraser, and every part outside it
stays as its own shape with the original colour, width, brush and fade timing. Lines, arrows,
rectangles and ellipses become straight-segment polylines when the eraser reaches them; an arrow
becomes its shaft and its head (still filled while uncut). Text is not affected. Pieces shorter than
1 px are dropped. The drag is interpolated so fast moves leave no gaps. For both tools, one drag is
one undo step, and undo restores the original shapes exactly.

## Kept in the web view's storage

Not part of the IPC: the toolbar position (`ratelpen.toolbarPosition`) and the user's favourite
colours (`ratelpen.favoriteColors`, at most 10 `#rrggbb` strings) and the colour last used with each
tool (`ratelpen.toolColors`) live in `localStorage`. Once a tool has a remembered colour it wins over
`settings.defaultColor`, which then only seeds tools that have never been used. The select tool,
the eraser and the scissors paint nothing and never get a colour.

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

The overlay recognises `clearAll` (clears every screen through `clear_all`) and `toggleSpotlight` itself while it has the
keyboard, and `toggleDraw` too when its key is one the tap does not know. Not implemented on Windows.
