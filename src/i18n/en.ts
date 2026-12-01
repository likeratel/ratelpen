export const en = {
  "app.name": "ratelpen",
  "common.withShortcut": "{label} ({shortcut})",
  "common.errorWithDetail": "{summary} {detail}",

  "tool.pen": "Pen",
  "tool.highlighter": "Highlighter",
  "tool.line": "Line",
  "tool.arrow": "Arrow",
  "tool.rect": "Rectangle",
  "tool.ellipse": "Ellipse",
  "tool.text": "Text",
  "tool.eraser": "Eraser",
  "tool.scissors": "Scissors",
  "toolHint.eraser": "Rubs out the part of the ink it passes over",
  "toolHint.scissors": "Deletes every whole stroke, shape or text it touches",

  "board.none": "Off",
  "board.white": "White",
  "board.black": "Black",

  "toolbar.label": "Drawing tools",
  "toolbar.move": "Move toolbar",
  "toolbar.color": "Colour {index}",
  "toolbar.moreColors": "More colours",
  "color.picker": "Colour picker",
  "color.wheel": "Colour wheel: drag to choose hue and saturation",
  "color.brightness": "Brightness",
  "color.code": "Colour code (hex or RGB)",
  "color.favorite": "Add to favourites",
  "color.unfavorite": "Remove from favourites",
  "color.favorites": "Favourites",
  "color.noFavorites": "No favourites yet. Press the star to keep a colour.",
  "color.useFavorite": "Use {color}",
  "toolbar.thinner": "Thinner",
  "toolbar.thicker": "Thicker",
  "toolbar.width": "Width {width}",
  "toolbar.fade": "Fading ink",
  "toolbar.spotlight": "Spotlight",
  "toolbar.board": "Board: {board}",
  "toolbar.undo": "Undo",
  "toolbar.redo": "Redo",
  "toolbar.clear": "Clear this screen",
  "toolbar.captureFile": "Save screenshot",
  "toolbar.captureClipboard": "Copy screenshot",
  "toolbar.settings": "Settings",
  "toolbar.exit": "Leave draw mode",

  "text.label": "Text",
  "text.placeholder": "Type, then press Enter",

  "toast.saved": "Saved {path} to Pictures/ratelpen",
  "toast.savedNoPath": "Screenshot saved",
  "toast.lockPermission":
    "To block app switching while drawing, allow ratelpen under System Settings › Privacy & Security › Accessibility, then turn draw mode on again.",
  "toast.lockFailed":
    "The keyboard could not be locked; other apps' shortcuts still work.",
  "toast.copied": "Copied to clipboard",
  "error.capturePermission":
    "Screen recording is not allowed. Allow ratelpen under Screen Recording in System Settings, then try again.",
  "error.captureFailed": "Couldn't capture the screen.",
  "error.session": "Couldn't change the setting.",
  "error.report": "Couldn't update the overlay state.",
  "error.action": "That didn't work.",
  "error.bootstrap": "ratelpen couldn't start.",

  "settings.title": "ratelpen Settings",
  "settings.loading": "Loading settings…",
  "settings.loadFailed": "Couldn't load settings.",
  "settings.save": "Save",
  "settings.saving": "Saving…",
  "settings.saved": "Settings saved.",
  "settings.saveFailed": "Settings were not saved.",
  "settings.unsaved": "Unsaved changes",
  "settings.invalid": "Fix the highlighted fields before saving.",

  "settings.shortcuts": "Global shortcuts",
  "settings.shortcutsHint":
    "Click a field and press a key combination. It must include Command, Control or Option/Alt.",
  "settings.shortcut.toggleDraw": "Toggle draw mode",
  "settings.shortcut.clearAll": "Clear all screens",
  "settings.shortcut.toggleSpotlight": "Toggle spotlight",
  "settings.shortcut.disabled": "Disabled",
  "settings.shortcut.recording": "Press keys…",
  "settings.shortcut.clear": "Disable {name}",
  "settings.shortcut.unavailable":
    "This shortcut is not working: another app is using it. Choose a different one and save.",
  "settings.shortcut.needsModifier":
    "Add Command, Control or Option/Alt to the combination.",
  "settings.shortcut.unsupported": "That key can't be used in a shortcut.",
  "settings.shortcut.duplicate": "Each shortcut must be different.",

  "settings.ink": "Ink",
  "settings.palette": "Palette",
  "settings.paletteColor": "Palette colour {index}",
  "settings.defaultColor": "Default colour",
  "settings.defaultWidth": "Default width (px)",

  "settings.fade": "Fading ink",
  "settings.fadeSeconds": "Disappear after (seconds)",
  "settings.fadeByDefault": "Turn on fading ink when draw mode starts",

  "settings.spotlight": "Spotlight",
  "settings.spotlightStyle": "Style",
  "settings.spotlight.halo": "Halo around the cursor",
  "settings.spotlight.focus": "Dim everything except the cursor",
  "settings.spotlightRadius": "Radius (px)",

  "settings.general": "General",
  "settings.clearOnExit": "Clear drawings when leaving draw mode",
  "settings.lockWhileDrawing":
    "Lock the keyboard while drawing: no app switching, Mission Control or other shortcuts (macOS, needs the Accessibility permission)",
  "settings.launchAtLogin": "Open ratelpen at login",

  "settings.keys": "Drawing keys",
  "settings.keysHint":
    "These work while draw mode is on. Click a field and press a key, with or without modifiers. Each action can have two keys.",
  "settings.keys.fixed": "Fixed keys",
  "settings.keys.action": "Action",
  "settings.keys.key": "Key",
  "settings.keys.colors": "Palette colour",
  "settings.keys.fade": "Fading ink",
  "settings.keys.spotlight": "Spotlight",
  "settings.keys.board": "Cycle board (off, white, black)",
  "settings.keys.undo": "Undo",
  "settings.keys.redo": "Redo",
  "settings.keys.select": "Select, or drag to move (Shift adds)",
  "settings.keys.clear": "Delete the selection, or clear this screen",
  "settings.keys.exit": "Leave draw mode",
  "settings.keys.constrain": "45° lines, squares and circles (while dragging)",

  "settings.drawKeys.slot": "{action}, key {index}",
  "settings.drawKeys.none": "None",
  "settings.drawKeys.remove": "Remove {name}",
  "settings.drawKeys.reset": "Reset drawing keys to defaults",
  "settings.drawKeys.reservedKey":
    "That key is fixed: Esc, Space, 1–8 and undo/redo can't be reassigned.",
  "settings.drawKeys.reserved":
    "Esc, Space, 1–8 and undo/redo can't be used as drawing keys.",
  "settings.drawKeys.duplicate": "Each drawing key can be used only once.",
  "settings.drawKeys.global":
    "A drawing key is the same as a global shortcut. Choose a different one.",
  "settings.drawKeys.invalid": "A drawing key is not valid.",

  "validation.range": "Enter a whole number from {min} to {max}.",
  "validation.color": "Use a colour like #ff3b30.",
} as const;

export type MessageKey = keyof typeof en;
