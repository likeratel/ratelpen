import { drawKeysProblem } from "../settings/drawKeys";
import {
  BridgeError,
  type Bridge,
  type Listener,
  type Unlisten,
} from "./bridge";
import {
  DEFAULT_SETTINGS,
  sessionFromSettings,
  sessionPatchSchema,
  settingsSchema,
  type Bootstrap,
  type CursorPosition,
  type OverlayCommand,
  type Session,
  type SessionPatch,
  type Settings,
} from "./types";

// In-memory stand-in for the core, used in a plain browser and in Playwright.
// It keeps session and settings state, validates input like the core does and
// emits the same events.

/** Shortcuts the fake core pretends another app already owns. */
export const FAKE_UNAVAILABLE_SHORTCUTS: readonly string[] = ["CmdOrCtrl+Q"];

type Channel<T> = Set<Listener<T>>;

export interface FakeBridgeControls {
  emitCursor(position: CursorPosition): void;
  emitOverlayCommand(command: OverlayCommand): void;
  /** Clears every overlay as the tray or the global shortcut would. */
  clearAll(): void;
  setSession(patch: SessionPatch): void;
  /** Saves settings as the settings window would (validated, then broadcast). */
  setSettings(patch: Partial<Settings>): void;
  /** `commands`: every overlay command sent so far, oldest first. */
  snapshot(): {
    session: Session;
    settings: Settings;
    commands: readonly OverlayCommand[];
  };
}

export interface FakeBridge extends Bridge {
  controls: FakeBridgeControls;
}

function emit<T>(channel: Channel<T>, payload: T): void {
  channel.forEach((listener) => listener(payload));
}

function listenTo<T>(channel: Channel<T>, listener: Listener<T>): Unlisten {
  channel.add(listener);
  return () => {
    channel.delete(listener);
  };
}

function invalid(message: string): BridgeError {
  return new BridgeError("invalid_argument", message);
}

function applyPatch(session: Session, patch: SessionPatch): Session {
  const next = { ...session, ...patch };
  return next.active ? next : { ...next, board: "none" };
}

export function createFakeBridge(
  platform: Bootstrap["platform"] = "macos",
): FakeBridge {
  let settings: Settings = DEFAULT_SETTINGS;
  let session: Session = sessionFromSettings(settings, true);
  let lastClearId = 0;
  let commands: readonly OverlayCommand[] = [];
  const sessionChannel: Channel<Session> = new Set();
  const settingsChannel: Channel<Settings> = new Set();
  const commandChannel: Channel<OverlayCommand> = new Set();
  const cursorChannel: Channel<CursorPosition> = new Set();

  const sendCommand = (command: OverlayCommand) => {
    commands = [...commands, command];
    emit(commandChannel, command);
  };

  // Like the core: every overlay gets the same id for one clear.
  const clearAll = () => {
    lastClearId += 1;
    sendCommand({ type: "clear", id: lastClearId });
  };

  const setSession = (patch: SessionPatch): Session => {
    const wasActive = session.active;
    session = applyPatch(session, patch);
    // Like the core: leaving draw mode clears the overlays when asked to.
    if (wasActive && !session.active && settings.exitDrawings === "clear")
      clearAll();
    emit(sessionChannel, session);
    if (!session.spotlight) emit(cursorChannel, null);
    return session;
  };

  const saveSettings = (next: unknown): Settings => {
    const parsed = settingsSchema.safeParse(next);
    if (!parsed.success) throw invalid("Invalid settings");
    if (drawKeysProblem(parsed.data))
      throw new BridgeError("invalid_settings", "Invalid draw keys");
    const taken = Object.values(parsed.data.shortcuts).find((shortcut) =>
      FAKE_UNAVAILABLE_SHORTCUTS.includes(shortcut),
    );
    if (taken)
      throw new BridgeError(
        "shortcut_unavailable",
        `The shortcut ${taken} is already used by another app.`,
      );
    settings = parsed.data;
    emit(settingsChannel, settings);
    return settings;
  };

  const controls: FakeBridgeControls = {
    emitCursor: (position) => emit(cursorChannel, position),
    emitOverlayCommand: sendCommand,
    clearAll,
    setSession: (patch) => {
      setSession(patch);
    },
    setSettings: (patch) => {
      saveSettings({ ...settings, ...patch });
    },
    snapshot: () => ({ session, settings, commands }),
  };

  return {
    controls,
    getBootstrap: async () => ({
      settings,
      session,
      platform,
      unavailableShortcuts: [],
    }),
    updateSession: async (patch) => {
      const parsed = sessionPatchSchema.safeParse(patch);
      if (!parsed.success) throw invalid("Invalid session patch");
      return setSession(parsed.data);
    },
    saveSettings: async (next) => saveSettings(next),
    clearAll: async () => {
      clearAll();
    },
    stepSharedClear: async (id, step) => {
      if (!Number.isInteger(id) || id < 1 || id > lastClearId)
        throw invalid("No clear with this id was sent.");
      if (step !== "undo" && step !== "redo") throw invalid("Invalid step");
      sendCommand({ type: `${step}-clear`, id });
    },
    captureScreen: async () => ({ path: null }),
    openSettings: async () => {
      setSession({ active: false });
    },
    quitApp: async () => {
      setSession({ active: false, spotlight: false });
    },
    onSessionChanged: async (listener) => listenTo(sessionChannel, listener),
    onSettingsChanged: async (listener) => listenTo(settingsChannel, listener),
    onOverlayCommand: async (listener) => listenTo(commandChannel, listener),
    onCursor: async (listener) => {
      const unlisten = listenTo(cursorChannel, listener);
      // Stand-in for the core's cursor tracking: follow this window's pointer.
      const followPointer = (event: PointerEvent) => {
        if (session.spotlight) listener({ x: event.clientX, y: event.clientY });
      };
      window.addEventListener("pointermove", followPointer);
      return () => {
        unlisten();
        window.removeEventListener("pointermove", followPointer);
      };
    },
  };
}
