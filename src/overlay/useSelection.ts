import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  copyShapes,
  pasteShapes,
  type ShapeClipboard,
} from "../drawing/clipboard";
import { createIdGenerator } from "../drawing/draft";
import { cloneShapes } from "../drawing/transform";
import type { Shape } from "../drawing/types";
import type { UiAction } from "./actions";
import { NO_SELECTION } from "./selectGestures";
import type { DocumentActions } from "./useDrawingDocument";
import { isEditableTarget } from "./useOverlayKeyboard";

const SPACE_CODE = "Space";

/**
 * True while Space is held. Space must not also press a focused toolbar
 * button, so its default action is cancelled and that button loses focus.
 */
function useSpaceHeld(enabled: boolean): boolean {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      // macOS sends no keyup for other keys while Cmd is down, so releasing
      // Cmd ends selecting; a Space still held comes back with its repeat.
      if (event.key === "Meta" && event.type === "keyup") setHeld(false);
      if (event.code !== SPACE_CODE || isEditableTarget(event.target)) return;
      // Cmd/Ctrl/Alt+Space belong to the system (input source, search).
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      setHeld(event.type === "keydown");
    };
    const release = () => setHeld(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", release);
      setHeld(false);
    };
  }, [enabled]);

  return enabled && held;
}

interface SelectionDeps {
  readonly active: boolean;
  readonly shapes: readonly Shape[];
  readonly actions: DocumentActions;
  readonly dispatch: (action: UiAction) => void;
}

/** Ids for pasted and duplicated shapes; distinct from drawn shapes' ids. */
const nextCopyId = createIdGenerator("copy");

function idsOf(shapes: readonly Shape[]): ReadonlySet<string> {
  return new Set(shapes.map((shape) => shape.id));
}

/**
 * Which shapes are selected, and the keys that act on them: the clear keys
 * (Backspace by default) remove the selection instead of clearing the screen,
 * Esc drops it before it leaves draw mode, Cmd/Ctrl+C, X, V copy, cut and
 * paste through this overlay's own clipboard (memory only, never the
 * system's), Cmd/Ctrl+A selects everything and the arrow keys nudge.
 */
export function useSelection(deps: SelectionDeps) {
  const { active, shapes, actions, dispatch } = deps;
  const [chosen, setChosen] = useState<ReadonlySet<string>>(NO_SELECTION);
  const selecting = useSpaceHeld(active);
  const clipboard = useRef<ShapeClipboard | null>(null);

  // Shapes can vanish under the selection (undo, fading ink, clear).
  const selection = useMemo(() => {
    if (!active || chosen.size === 0) return NO_SELECTION;
    const alive = shapes.filter((shape) => chosen.has(shape.id));
    return alive.length === chosen.size
      ? chosen
      : new Set(alive.map((shape) => shape.id));
  }, [active, chosen, shapes]);

  // Forget what is gone, so undo/redo cannot bring a selection back.
  useEffect(() => {
    if (selection !== chosen) setChosen(selection);
  }, [selection, chosen]);

  /** Adds new shapes (pasted, duplicated) and selects them. */
  const addSelected = useCallback(
    (added: readonly Shape[]) => {
      if (added.length === 0) return;
      actions.addMany(added);
      setChosen(idsOf(added));
    },
    [actions],
  );

  const duplicate = useCallback(
    (ids: ReadonlySet<string>, dx: number, dy: number) =>
      addSelected(
        cloneShapes(shapes, ids, dx, dy, nextCopyId, performance.now()),
      ),
    [shapes, addSelected],
  );

  const onSelectionKey = useCallback(
    (action: UiAction): boolean => {
      switch (action.type) {
        case "copy":
          clipboard.current =
            copyShapes(shapes, selection) ?? clipboard.current;
          return true;
        case "cut": {
          const copied = copyShapes(shapes, selection);
          if (!copied) return true;
          clipboard.current = copied;
          actions.erase(selection);
          setChosen(NO_SELECTION);
          return true;
        }
        case "paste": {
          if (!active || !clipboard.current) return true;
          const paste = pasteShapes(
            clipboard.current,
            nextCopyId,
            performance.now(),
          );
          clipboard.current = paste.clipboard;
          addSelected(paste.shapes);
          return true;
        }
        case "selectAll":
          if (active) setChosen(idsOf(shapes));
          return true;
        case "nudge":
          if (selection.size > 0)
            actions.nudge(selection, action.dx, action.dy);
          return true;
        case "clear":
          if (selection.size === 0) return false;
          actions.erase(selection);
          setChosen(NO_SELECTION);
          return true;
        case "exit":
          if (selection.size === 0) return false;
          setChosen(NO_SELECTION);
          return true;
        default:
          return false;
      }
    },
    [active, shapes, selection, actions, addSelected],
  );

  const onKeyAction = useCallback(
    (action: UiAction) => {
      if (!onSelectionKey(action)) dispatch(action);
    },
    [onSelectionKey, dispatch],
  );

  return {
    selection,
    selecting,
    select: setChosen,
    duplicate,
    onKeyAction,
  };
}
