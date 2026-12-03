import { z } from "zod";

// Zod schemas for every payload in CONTRACT.md. Anything that crosses the
// bridge is parsed with these before the UI uses it.

export const TOOLS = [
  "select",
  "pen",
  "highlighter",
  "line",
  "arrow",
  "rect",
  "ellipse",
  "text",
  "eraser",
  "scissors",
] as const;
export const BOARDS = ["none", "white", "black"] as const;
export const SPOTLIGHT_STYLES = ["halo", "focus"] as const;
/** What leaving draw mode does to the drawings (CONTRACT.md, Settings). */
export const EXIT_DRAWINGS = ["clear", "hide", "keep"] as const;
export const PLATFORMS = ["macos", "windows", "linux"] as const;
export const CAPTURE_DESTINATIONS = ["file", "clipboard"] as const;

export const WIDTH_MIN = 1;
export const WIDTH_MAX = 40;
export const FADE_SECONDS_MIN = 1;
export const FADE_SECONDS_MAX = 60;
export const SPOTLIGHT_RADIUS_MIN = 20;
export const SPOTLIGHT_RADIUS_MAX = 300;
export const PALETTE_SIZE = 8;

export const toolSchema = z.enum(TOOLS);
export const boardSchema = z.enum(BOARDS);
export const spotlightStyleSchema = z.enum(SPOTLIGHT_STYLES);
export const exitDrawingsSchema = z.enum(EXIT_DRAWINGS);
export const platformSchema = z.enum(PLATFORMS);
export const captureDestinationSchema = z.enum(CAPTURE_DESTINATIONS);

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Expected a #rrggbb colour");

export const widthSchema = z.number().int().min(WIDTH_MIN).max(WIDTH_MAX);

export const sessionSchema = z.object({
  active: z.boolean(),
  tool: toolSchema,
  color: hexColorSchema,
  width: widthSchema,
  fadeEnabled: z.boolean(),
  spotlight: z.boolean(),
  board: boardSchema,
});

export const sessionPatchSchema = sessionSchema.partial();

export const shortcutsSchema = z.object({
  toggleDraw: z.string(),
  clearAll: z.string(),
  toggleSpotlight: z.string(),
});

/** Draw-mode actions whose keys the user can change (CONTRACT.md, Keyboard). */
export const DRAW_KEY_ACTIONS = [
  "select",
  "pen",
  "highlighter",
  "line",
  "arrow",
  "rect",
  "ellipse",
  "text",
  "eraser",
  "scissors",
  "thinner",
  "thicker",
  "fade",
  "spotlight",
  "board",
  "clear",
] as const;
export const MAX_KEYS_PER_DRAW_ACTION = 2;

const drawKeyListSchema = z
  .array(z.string().min(1))
  .max(MAX_KEYS_PER_DRAW_ACTION);

export const drawKeysSchema = z.object({
  select: drawKeyListSchema,
  pen: drawKeyListSchema,
  highlighter: drawKeyListSchema,
  line: drawKeyListSchema,
  arrow: drawKeyListSchema,
  rect: drawKeyListSchema,
  ellipse: drawKeyListSchema,
  text: drawKeyListSchema,
  eraser: drawKeyListSchema,
  scissors: drawKeyListSchema,
  thinner: drawKeyListSchema,
  thicker: drawKeyListSchema,
  fade: drawKeyListSchema,
  spotlight: drawKeyListSchema,
  board: drawKeyListSchema,
  clear: drawKeyListSchema,
});

export const settingsSchema = z.object({
  version: z.literal(1),
  shortcuts: shortcutsSchema,
  drawKeys: drawKeysSchema,
  palette: z.array(hexColorSchema).length(PALETTE_SIZE),
  defaultColor: hexColorSchema,
  defaultWidth: widthSchema,
  fadeSeconds: z.number().int().min(FADE_SECONDS_MIN).max(FADE_SECONDS_MAX),
  fadeByDefault: z.boolean(),
  spotlightStyle: spotlightStyleSchema,
  spotlightRadius: z
    .number()
    .int()
    .min(SPOTLIGHT_RADIUS_MIN)
    .max(SPOTLIGHT_RADIUS_MAX),
  exitDrawings: exitDrawingsSchema,
  launchAtLogin: z.boolean(),
  lockWhileDrawing: z.boolean(),
});

export const bootstrapSchema = z.object({
  settings: settingsSchema,
  session: sessionSchema,
  platform: platformSchema,
  unavailableShortcuts: z.array(shortcutsSchema.keyof()),
});

export const ipcErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export const captureResultSchema = z.object({
  path: z.string().nullable(),
});

/** Id of a clear sent to every overlay, shared by its undo and redo. */
export const clearIdSchema = z.number().int().positive();

export const overlayCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.enum(["clear", "undo-clear", "redo-clear"]),
    id: clearIdSchema,
  }),
  z.object({ type: z.enum(["lock-permission", "lock-failed"]) }),
]);

export const SHARED_CLEAR_STEPS = ["undo", "redo"] as const;
export const sharedClearStepSchema = z.enum(SHARED_CLEAR_STEPS);

export const cursorSchema = z
  .object({ x: z.number(), y: z.number() })
  .nullable();

export type Tool = z.infer<typeof toolSchema>;
export type Board = z.infer<typeof boardSchema>;
export type SpotlightStyle = z.infer<typeof spotlightStyleSchema>;
export type ExitDrawings = z.infer<typeof exitDrawingsSchema>;
export type Platform = z.infer<typeof platformSchema>;
export type CaptureDestination = z.infer<typeof captureDestinationSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type SessionPatch = z.infer<typeof sessionPatchSchema>;
export type Shortcuts = z.infer<typeof shortcutsSchema>;
export type DrawKeyAction = (typeof DRAW_KEY_ACTIONS)[number];
export type DrawKeys = z.infer<typeof drawKeysSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Bootstrap = z.infer<typeof bootstrapSchema>;
export type IpcError = z.infer<typeof ipcErrorSchema>;
export type CaptureResult = z.infer<typeof captureResultSchema>;
export type OverlayCommand = z.infer<typeof overlayCommandSchema>;
export type CursorPosition = z.infer<typeof cursorSchema>;
export type SharedClearStep = z.infer<typeof sharedClearStepSchema>;

export const DEFAULT_PALETTE: readonly string[] = [
  "#ff3b30",
  "#ff9500",
  "#ffd60a",
  "#34c759",
  "#0a84ff",
  "#bf5af2",
  "#ffffff",
  "#1c1c1e",
];

export const DEFAULT_DRAW_KEYS: DrawKeys = {
  select: ["V"],
  pen: ["P"],
  highlighter: ["H"],
  line: ["L"],
  arrow: ["A"],
  rect: ["R"],
  ellipse: ["O"],
  text: ["T"],
  eraser: ["E"],
  scissors: ["D"],
  thinner: ["BracketLeft"],
  thicker: ["BracketRight"],
  fade: ["F"],
  spotlight: ["S"],
  board: ["B"],
  clear: ["Backspace"],
};

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  shortcuts: {
    toggleDraw: "Alt+Tab",
    clearAll: "Alt+Shift+C",
    toggleSpotlight: "Alt+Shift+S",
  },
  drawKeys: DEFAULT_DRAW_KEYS,
  palette: [...DEFAULT_PALETTE],
  defaultColor: "#ff3b30",
  defaultWidth: 4,
  fadeSeconds: 5,
  fadeByDefault: false,
  spotlightStyle: "focus",
  spotlightRadius: 60,
  exitDrawings: "hide",
  launchAtLogin: false,
  lockWhileDrawing: true,
};

export function sessionFromSettings(
  settings: Settings,
  active: boolean,
): Session {
  return {
    active,
    tool: "pen",
    color: settings.defaultColor,
    width: settings.defaultWidth,
    fadeEnabled: settings.fadeByDefault,
    spotlight: false,
    board: "none",
  };
}
