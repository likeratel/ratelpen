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
import { pickShape, textAt } from "../drawing/selection";
import {
  selectionFrame,
  frameZone,
  type FrameZone,
  type SelectionFrame,
} from "../drawing/transform";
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
  isIdentity,
  marqueeSelection,
  NO_SELECTION,
  startOnFrame,
  startSelect,
  type SelectGesture,
  type SelectPress,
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
  /** Select tool or Space held: presses select and move instead of drawing. */
  readonly selecting: boolean;
  readonly selection: ReadonlySet<string>;
  readonly onSelect: (ids: ReadonlySet<string>) => void;
  readonly onMove: (ids: ReadonlySet<string>, dx: number, dy: number) => void;
  /** Alt+drag on the selection: add moved copies, keep the originals. */
  readonly onDuplicate: (
    ids: ReadonlySet<string>,
    dx: number,
    dy: number,
  ) => void;
  readonly onResize: (
    ids: ReadonlySet<string>,
    anchor: Point,
    sx: number,
    sy: number,
  ) => void;
  /** What the pointer is over while no button is down (cursor, highlight). */
  readonly onHover: (hover: Hover) => void;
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

/** What the pointer is over: a part of the selection frame or a shape. */
export interface Hover {
  readonly zone: FrameZone | null;
  /** The shape a click would pick (select mode only, outside the frame). */
  readonly shapeId: string | null;
}

export const NO_HOVER: Hover = { zone: null, shapeId: null };

function sameHover(a: Hover, b: Hover): boolean {
  return a.zone === b.zone && a.shapeId === b.shapeId;
}

/** What hovering `point` means for the current options. */
export function hoverAt(opts: GestureOptions, point: Point | null): Hover {
  if (!opts.active || point === null) return NO_HOVER;
  const frame =
    opts.selection.size > 0
      ? selectionFrame(opts.shapes, opts.selection)
      : null;
  const zone = frame ? frameZone(frame, point) : null;
  if (zone) return { zone, shapeId: null };
  if (!opts.selecting) return NO_HOVER;
  return { zone: null, shapeId: pickShape(opts.shapes, point)?.id ?? null };
}

/** What the gesture in flight wants drawn on the live layer. */
export type LivePreview =
  | { readonly type: "draft"; readonly draft: Draft }
  | {
      readonly type: "move";
      readonly ids: ReadonlySet<string>;
      readonly dx: number;
      readonly dy: number;
      /** Copies are drawn moved; the originals stay on the ink layer. */
      readonly copy: boolean;
    }
  | {
      readonly type: "resize";
      readonly ids: ReadonlySet<string>;
      readonly anchor: Point;
      readonly sx: number;
      readonly sy: number;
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
  if (!gesture) return null;
  switch (gesture.type) {
    case "snip":
      return null;
    case "rub":
      return { type: "rub", pieces: gesture.pieces };
    case "marquee":
      return gesture.rect ? { type: "marquee", rect: gesture.rect } : null;
    case "draft":
      return { type: "draft", draft: gesture.draft };
    case "move": {
      const { ids, dx, dy, copy } = gesture;
      return { type: "move", ids, dx, dy, copy };
    }
    case "resize": {
      const { ids, anchor, sx, sy } = gesture;
      return { type: "resize", ids, anchor, sx, sy };
    }
  }
}

function pressOf(event: PointerEvent, point: Point): SelectPress {
  return {
    point,
    pointerId: event.pointerId,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
  };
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
  /** Where the pointer hovers (null when it left), checked once per frame. */
  private pointer: Point | null = null;
  private hoverFrame = 0;
  private hover: Hover = NO_HOVER;

  constructor(
    private readonly element: HTMLElement,
    private readonly read: () => GestureOptions,
  ) {}

  readonly begin = (event: PointerEvent): void => {
    const opts = this.read();
    if (!opts.active || this.gesture || event.button !== PRIMARY_BUTTON) return;
    event.preventDefault();
    const point = toPoint(event);
    const frame =
      opts.selection.size > 0
        ? selectionFrame(opts.shapes, opts.selection)
        : null;
    if (opts.selecting) {
      this.beginSelect(event, opts, point, frame);
      return;
    }
    // The selection's frame is its handle in every tool.
    const onFrame = startOnFrame(frame, opts.selection, pressOf(event, point));
    if (onFrame) {
      this.beginSelectGesture(event, opts, onFrame);
      return;
    }
    this.setHover(NO_HOVER);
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
    if (!gesture) {
      this.trackHover({ x: event.clientX, y: event.clientY });
      return;
    }
    if (event.pointerId !== gesture.pointerId) return;
    this.pointer = { x: event.clientX, y: event.clientY };
    if (
      gesture.type === "move" ||
      gesture.type === "marquee" ||
      gesture.type === "resize"
    ) {
      this.gesture = extendSelect(gesture, toPoint(event), event.shiftKey);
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
    if (event.key !== "Shift") return;
    if (gesture?.type === "draft")
      this.updateDraft(extendDraft(gesture.draft, [], event.shiftKey));
    if (gesture?.type === "resize") {
      this.gesture = extendSelect(gesture, gesture.last, event.shiftKey);
      this.schedulePaint();
    }
  };

  /** The pointer left the surface: nothing is hovered any more. */
  readonly leave = (): void => {
    this.pointer = null;
    this.setHover(NO_HOVER);
  };

  /** Re-checks the hover after the shapes, the selection or the mode changed. */
  refreshHover(): void {
    if (this.gesture) return;
    this.setHover(hoverAt(this.read(), this.pointer));
  }

  /** Drops the gesture in flight, e.g. when draw mode is turned off mid-drag. */
  abort(): void {
    if (!this.gesture) return;
    this.gesture = null;
    this.finish(this.read());
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.hoverFrame);
    this.frame = 0;
    this.hoverFrame = 0;
    this.gesture = null;
  }

  private trackHover(point: Point): void {
    this.pointer = point;
    if (this.hoverFrame !== 0) return;
    this.hoverFrame = requestAnimationFrame(() => {
      this.hoverFrame = 0;
      this.refreshHover();
    });
  }

  private setHover(next: Hover): void {
    if (sameHover(this.hover, next)) return;
    this.hover = next;
    this.read().onHover(next);
  }

  private beginSelect(
    event: PointerEvent,
    opts: GestureOptions,
    point: Point,
    frame: SelectionFrame | null,
  ): void {
    const start = startSelect(
      opts.shapes,
      opts.selection,
      pressOf(event, point),
      frame,
    );
    if (start.selection !== opts.selection) opts.onSelect(start.selection);
    if (start.gesture) this.beginSelectGesture(event, opts, start.gesture);
    else this.setHover(NO_HOVER);
  }

  private beginSelectGesture(
    event: PointerEvent,
    opts: GestureOptions,
    gesture: SelectGesture,
  ): void {
    this.element.setPointerCapture(event.pointerId);
    this.gesture = gesture;
    // The cursor shows what the drag does until the drop.
    if (gesture.type === "marquee") this.setHover(NO_HOVER);
    else
      this.setHover({
        zone: gesture.type === "move" ? "move" : gesture.corner,
        shapeId: null,
      });
    // The shapes being changed are drawn on the live layer until the drop;
    // a copy leaves its originals where they are.
    const hides =
      gesture.type === "resize" || (gesture.type === "move" && !gesture.copy);
    if (hides) opts.onHide(gesture.ids);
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
    // Checked a frame later, once the drop has reached the selection.
    if (this.pointer) this.trackHover(this.pointer);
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
        if (isClick(finished)) {
          // A click on one of several selected shapes narrows to that shape.
          if (finished.hitId !== null && !finished.copy)
            opts.onSelect(new Set([finished.hitId]));
        } else if (finished.copy)
          opts.onDuplicate(finished.ids, finished.dx, finished.dy);
        else opts.onMove(finished.ids, finished.dx, finished.dy);
        return;
      case "resize":
        if (!isIdentity(finished))
          opts.onResize(
            finished.ids,
            finished.anchor,
            finished.sx,
            finished.sy,
          );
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
