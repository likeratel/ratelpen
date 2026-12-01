import type { Tool } from "../bridge";
import {
  extendDraft,
  isDraftTool,
  startDraft,
  type Draft,
} from "../drawing/draft";
import { eraseAlong, eraserDiameter, eraserPath } from "../drawing/erase";
import { createIdGenerator } from "../drawing/draft";
import { hitAlongSegment, normalizePressure } from "../drawing/geometry";
import { textAt } from "../drawing/selection";
import type {
  InkStyle,
  Point,
  PressurePoint,
  Rect,
  Shape,
  TextShape,
} from "../drawing/types";
import {
  extendSelect,
  isClick,
  marqueeSelection,
  NO_SELECTION,
  startSelect,
  type SelectGesture,
} from "./selectGestures";

/** Radius of the scissors around the pointer, in CSS px. */
export const SCISSORS_RADIUS = 12;

/** Ids for the pieces the eraser leaves; distinct from drawn shapes' ids. */
const nextPieceId = createIdGenerator("piece");
const PRIMARY_BUTTON = 0;

export interface GestureOptions {
  readonly active: boolean;
  readonly tool: Tool;
  readonly style: InkStyle;
  readonly shapes: readonly Shape[];
  /** Space is held: presses select and move instead of drawing. */
  readonly selecting: boolean;
  readonly selection: ReadonlySet<string>;
  readonly onSelect: (ids: ReadonlySet<string>) => void;
  readonly onMove: (ids: ReadonlySet<string>, dx: number, dy: number) => void;
  readonly onDraftEnd: (draft: Draft) => void;
  /** Scissors: remove these whole shapes. */
  readonly onErase: (ids: ReadonlySet<string>) => void;
  /** Eraser: replace shapes (by id) with what is left of them. */
  readonly onCut: (pieces: ReadonlyMap<string, readonly Shape[]>) => void;
  /** Shapes to leave out of the committed layer while a gesture shows them. */
  readonly onHide: (ids: ReadonlySet<string>) => void;
  readonly onTextRequest: (point: Point) => void;
  /** Reopen an existing text for editing. */
  readonly onTextEdit: (shape: TextShape) => void;
  readonly onDrawingChange: (drawing: boolean) => void;
  readonly paintLive: (preview: LivePreview | null) => void;
}

/** What the gesture in flight wants drawn on the live layer. */
export type LivePreview =
  | { readonly type: "draft"; readonly draft: Draft }
  | {
      readonly type: "move";
      readonly ids: ReadonlySet<string>;
      readonly dx: number;
      readonly dy: number;
    }
  | { readonly type: "marquee"; readonly rect: Rect }
  /** What the eraser has left so far of the shapes it reached. */
  | {
      readonly type: "rub";
      /** By original id, so pieces of shapes gone meanwhile can be left out. */
      readonly pieces: ReadonlyMap<string, readonly Shape[]>;
    };

interface DraftGesture {
  readonly type: "draft";
  readonly pointerId: number;
  readonly draft: Draft;
}

/** Scissors: whole shapes touched so far. */
interface SnipGesture {
  readonly type: "snip";
  readonly pointerId: number;
  readonly last: Point;
  readonly hits: ReadonlySet<string>;
}

/** Eraser: what is left of each shape it reached, by original id. */
interface RubGesture {
  readonly type: "rub";
  readonly pointerId: number;
  readonly last: Point;
  readonly radius: number;
  readonly pieces: ReadonlyMap<string, readonly Shape[]>;
}

type Gesture = DraftGesture | SnipGesture | RubGesture | SelectGesture;

function previewOf(gesture: Gesture | null): LivePreview | null {
  if (!gesture || gesture.type === "snip") return null;
  if (gesture.type === "rub") return { type: "rub", pieces: gesture.pieces };
  if (gesture.type === "marquee")
    return gesture.rect ? { type: "marquee", rect: gesture.rect } : null;
  return gesture;
}

function toPoint(event: PointerEvent): PressurePoint {
  return {
    x: event.clientX,
    y: event.clientY,
    pressure: normalizePressure(event.pressure),
  };
}

/** Every sample since the last event, so fast strokes keep their detail. */
function samples(event: PointerEvent): PressurePoint[] {
  const coalesced =
    typeof event.getCoalescedEvents === "function"
      ? event.getCoalescedEvents()
      : [];
  return (coalesced.length > 0 ? coalesced : [event]).map(toPoint);
}

/** Extends a scissors gesture along `points`; one drag is one erase. */
export function snipAlong(
  gesture: SnipGesture,
  shapes: readonly Shape[],
  points: readonly Point[],
): SnipGesture {
  const remaining = shapes.filter((shape) => !gesture.hits.has(shape.id));
  const swept = points.reduce(
    (acc, point) => ({
      last: point,
      hits: [
        ...acc.hits,
        ...hitAlongSegment(remaining, acc.last, point, SCISSORS_RADIUS),
      ],
    }),
    { last: gesture.last, hits: [] as string[] },
  );
  if (swept.hits.length === 0) return { ...gesture, last: swept.last };
  return {
    ...gesture,
    last: swept.last,
    hits: new Set([...gesture.hits, ...swept.hits]),
  };
}

/** Extends an eraser gesture along `points`, interpolating between them. */
export function rubAlong(
  gesture: RubGesture,
  shapes: readonly Shape[],
  points: readonly Point[],
): RubGesture {
  return points.reduce<RubGesture>((acc, point) => {
    const centres = eraserPath(acc.last, point, acc.radius);
    const pieces = eraseAlong(
      shapes,
      acc.pieces,
      centres,
      acc.radius,
      nextPieceId,
    );
    return { ...acc, last: point, pieces };
  }, gesture);
}

/**
 * Turns raw pointer events on the drawing surface into drafts, erasures and
 * selection changes. Holds only the in-flight gesture; committed shapes and
 * the selection stay in React state.
 */
export class PointerGestures {
  private gesture: Gesture | null = null;
  private frame = 0;

  constructor(
    private readonly element: HTMLElement,
    private readonly read: () => GestureOptions,
  ) {}

  readonly begin = (event: PointerEvent): void => {
    const opts = this.read();
    if (!opts.active || this.gesture || event.button !== PRIMARY_BUTTON) return;
    event.preventDefault();
    const point = toPoint(event);
    if (opts.selecting) {
      this.beginSelect(event, opts, point);
      return;
    }
    if (opts.selection.size > 0) opts.onSelect(NO_SELECTION);
    if (opts.tool === "text") {
      const existing = textAt(opts.shapes, point);
      if (existing) opts.onTextEdit(existing);
      else opts.onTextRequest(point);
      return;
    }
    const tool = opts.tool;
    if (tool !== "eraser" && tool !== "scissors" && !isDraftTool(tool)) return;
    this.element.setPointerCapture(event.pointerId);
    if (tool === "scissors") {
      const start: SnipGesture = {
        type: "snip",
        pointerId: event.pointerId,
        last: point,
        hits: new Set(),
      };
      const gesture = snipAlong(start, opts.shapes, [point]);
      this.gesture = gesture;
      opts.onHide(gesture.hits);
    } else if (tool === "eraser") {
      const start: RubGesture = {
        type: "rub",
        pointerId: event.pointerId,
        last: point,
        radius: eraserDiameter(opts.style.width) / 2,
        pieces: new Map(),
      };
      this.updateRub(rubAlong(start, opts.shapes, [point]));
    } else if (isDraftTool(tool)) {
      const draft = startDraft(tool, point, opts.style);
      this.gesture = { type: "draft", pointerId: event.pointerId, draft };
      this.schedulePaint();
    }
    opts.onDrawingChange(true);
  };

  /** Typed as Event because `pointerrawupdate` is not in the DOM typings. */
  readonly move = (event: Event): void => {
    if (!(event instanceof PointerEvent)) return;
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (gesture.type === "move" || gesture.type === "marquee") {
      this.gesture = extendSelect(gesture, toPoint(event));
      this.schedulePaint();
      return;
    }
    const points = samples(event);
    if (gesture.type === "draft") {
      this.updateDraft(extendDraft(gesture.draft, points, event.shiftKey));
      return;
    }
    if (gesture.type === "rub") {
      this.updateRub(rubAlong(gesture, this.read().shapes, points));
      return;
    }
    const next = snipAlong(gesture, this.read().shapes, points);
    this.gesture = next;
    if (next.hits !== gesture.hits) this.read().onHide(next.hits);
  };

  /** Space + double-click on a text edits it, whatever the tool. */
  readonly doubleClick = (event: MouseEvent): void => {
    const opts = this.read();
    if (!opts.active || !opts.selecting || this.gesture) return;
    const existing = textAt(opts.shapes, {
      x: event.clientX,
      y: event.clientY,
    });
    if (existing) opts.onTextEdit(existing);
  };

  readonly up = (event: PointerEvent): void => this.end(event, true);

  readonly cancel = (event: PointerEvent): void => this.end(event, false);

  /** Re-applies the Shift constraint when Shift changes without movement. */
  readonly shiftChanged = (event: KeyboardEvent): void => {
    const gesture = this.gesture;
    if (event.key !== "Shift" || gesture?.type !== "draft") return;
    this.updateDraft(extendDraft(gesture.draft, [], event.shiftKey));
  };

  /** Drops the gesture in flight, e.g. when draw mode is turned off mid-drag. */
  abort(): void {
    if (!this.gesture) return;
    this.gesture = null;
    this.finish(this.read());
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.gesture = null;
  }

  private beginSelect(
    event: PointerEvent,
    opts: GestureOptions,
    point: Point,
  ): void {
    const start = startSelect(opts.shapes, opts.selection, {
      point,
      pointerId: event.pointerId,
      shiftKey: event.shiftKey,
    });
    opts.onSelect(start.selection);
    if (!start.gesture) return;
    this.element.setPointerCapture(event.pointerId);
    this.gesture = start.gesture;
    // The shapes being moved are drawn on the live layer until the drop.
    if (start.gesture.type === "move") opts.onHide(start.gesture.ids);
    this.schedulePaint();
    opts.onDrawingChange(true);
  }

  /** The eraser's originals stay hidden while their pieces show live. */
  private updateRub(next: RubGesture): void {
    const previous = this.gesture;
    this.gesture = next;
    const grew =
      previous?.type !== "rub" || previous.pieces.size !== next.pieces.size;
    if (grew) this.read().onHide(new Set(next.pieces.keys()));
    if (previous?.type !== "rub" || previous.pieces !== next.pieces)
      this.schedulePaint();
  }

  private updateDraft(draft: Draft): void {
    if (this.gesture?.type !== "draft") return;
    this.gesture = { ...this.gesture, draft };
    this.schedulePaint();
  }

  private end(event: PointerEvent, keep: boolean): void {
    const finished = this.gesture;
    if (!finished || event.pointerId !== finished.pointerId) return;
    this.gesture = null;
    const opts = this.read();
    if (keep) this.commit(finished, opts);
    this.finish(opts);
  }

  private commit(finished: Gesture, opts: GestureOptions): void {
    switch (finished.type) {
      case "draft":
        opts.onDraftEnd(finished.draft);
        return;
      case "snip":
        if (finished.hits.size > 0) opts.onErase(finished.hits);
        return;
      case "rub":
        if (finished.pieces.size > 0) opts.onCut(finished.pieces);
        return;
      case "move":
        // A click on one of several selected shapes narrows to that shape.
        if (isClick(finished)) opts.onSelect(new Set([finished.hitId]));
        else opts.onMove(finished.ids, finished.dx, finished.dy);
        return;
      case "marquee":
        opts.onSelect(marqueeSelection(finished, opts.shapes));
    }
  }

  /** Clears everything a gesture put on screen, kept or not. */
  private finish(opts: GestureOptions): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    opts.onHide(NO_SELECTION);
    opts.paintLive(null);
    opts.onDrawingChange(false);
  }

  private schedulePaint(): void {
    if (this.frame !== 0) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.read().paintLive(previewOf(this.gesture));
    });
  }
}
