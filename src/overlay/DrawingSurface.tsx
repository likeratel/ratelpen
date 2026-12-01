import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { Tool } from "../bridge";
import { draftToShape, type Draft } from "../drawing/draft";
import { expiredIds, hasFadingShapes, shapeOpacity } from "../drawing/fade";
import {
  clearCanvas,
  drawHoverOutline,
  drawMarquee,
  drawSelectionBox,
  drawSelectionFrame,
  drawShape,
  paintShapes,
} from "../drawing/render";
import { shapeBounds, translateShape } from "../drawing/selection";
import { isResizable, scaleShape, selectionFrame } from "../drawing/transform";
import type { InkStyle, Point, Shape, TextShape } from "../drawing/types";
import { eraserDiameter } from "../drawing/erase";
import { prepareCanvas } from "./canvasSetup";
import { eraserCursor } from "./eraserCursor";
import { NO_HOVER, type Hover, type LivePreview } from "./pointerGestures";
import { usePointerDrawing } from "./usePointerDrawing";
import type { Viewport } from "./useViewport";

const DRAFT_ID = "draft";
const NO_IDS: ReadonlySet<string> = new Set();

interface DrawingSurfaceProps {
  readonly viewport: Viewport;
  readonly shapes: readonly Shape[];
  readonly fadeMs: number;
  readonly active: boolean;
  readonly tool: Tool;
  readonly style: InkStyle;
  /** Spotlight mode: the pointer only points, nothing is drawn or selected. */
  readonly pointing: boolean;
  /** Space is held: the pointer selects whatever the tool. */
  readonly selecting: boolean;
  readonly selection: ReadonlySet<string>;
  readonly onSelect: (ids: ReadonlySet<string>) => void;
  readonly onMove: (ids: ReadonlySet<string>, dx: number, dy: number) => void;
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
  readonly onDraftEnd: (draft: Draft) => void;
  readonly onErase: (ids: ReadonlySet<string>) => void;
  readonly onCut: (pieces: ReadonlyMap<string, readonly Shape[]>) => void;
  readonly onExpire: (ids: ReadonlySet<string>) => void;
  readonly onTextRequest: (point: Point) => void;
  readonly onTextEdit: (shape: TextShape) => void;
  /** The text open in the editor; it is not drawn while it is edited. */
  readonly editingId: string | null;
  readonly onDrawingChange: (drawing: boolean) => void;
}

/**
 * Two stacked canvases: committed shapes below, the shape being drawn above.
 * The top canvas also receives pointer input.
 */
export function DrawingSurface(props: DrawingSurfaceProps) {
  const { viewport, shapes, fadeMs, onExpire, selection } = props;
  const inkRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const [gestureHidden, setHidden] = useState<ReadonlySet<string>>(NO_IDS);
  const [hover, setHover] = useState<Hover>(NO_HOVER);
  // The select tool works like holding Space.
  const selectMode = props.selecting || props.tool === "select";
  // A gesture is in flight. With Space held that is a move or a rubber band,
  // shown with a closed hand; `:active` does not apply under pointer capture.
  const [pressed, setPressed] = useState(false);
  const { onDrawingChange } = props;
  const onGestureChange = useCallback(
    (drawing: boolean) => {
      setPressed(drawing);
      onDrawingChange(drawing);
    },
    [onDrawingChange],
  );
  const { editingId } = props;
  const hidden = useMemo(
    () =>
      editingId === null
        ? gestureHidden
        : new Set([...gestureHidden, editingId]),
    [gestureHidden, editingId],
  );

  const paintInk = useCallback(
    (now: number) => {
      const canvas = inkRef.current;
      const ctx = canvas && prepareCanvas(canvas, viewport);
      if (ctx) paintShapes(ctx, shapes, { now, fadeMs, hidden });
    },
    [viewport, shapes, fadeMs, hidden],
  );

  // The live layer: the gesture in flight plus the selection frames.
  const preview = useRef<LivePreview | null>(null);
  const repaintLive = useCallback(() => {
    const canvas = liveRef.current;
    const ctx = canvas && prepareCanvas(canvas, viewport);
    if (ctx)
      paintLiveLayer(ctx, preview.current, shapes, selection, hover.shapeId, {
        now: performance.now(),
        fadeMs,
      });
  }, [viewport, shapes, selection, hover.shapeId, fadeMs]);

  const paintLive = useCallback(
    (next: LivePreview | null) => {
      preview.current = next;
      repaintLive();
    },
    [repaintLive],
  );

  useEffect(() => paintInk(performance.now()), [paintInk]);
  // Shapes or the selection changed: repaint without dropping the gesture.
  useEffect(() => repaintLive(), [repaintLive]);
  // While the eraser's pieces are on the live layer they fade with the rest.
  const paintFading = useCallback(
    (now: number) => {
      paintInk(now);
      if (preview.current?.type === "rub") repaintLive();
    },
    [paintInk, repaintLive],
  );
  useFadeLoop(shapes, fadeMs, paintFading, onExpire);

  usePointerDrawing(liveRef, {
    active: props.active && !props.pointing,
    tool: props.tool,
    style: props.style,
    shapes,
    selecting: selectMode,
    selection,
    onSelect: props.onSelect,
    onMove: props.onMove,
    onDuplicate: props.onDuplicate,
    onResize: props.onResize,
    onHover: setHover,
    onDraftEnd: props.onDraftEnd,
    onErase: props.onErase,
    onCut: props.onCut,
    onHide: setHidden,
    onTextRequest: props.onTextRequest,
    onTextEdit: props.onTextEdit,
    onDrawingChange: onGestureChange,
    paintLive,
  });

  return (
    <>
      <canvas ref={inkRef} className="ink-layer" data-testid="ink-canvas" />
      <canvas
        ref={liveRef}
        className={`ink-layer input-layer tool-${props.tool}${pointerClass({
          pointing: props.pointing,
          selecting: props.selecting,
          pressed,
          zone: hover.zone,
        })}`}
        data-testid="input-canvas"
        data-hover={hover.zone ?? (hover.shapeId === null ? "" : "shape")}
        style={
          {
            "--eraser-cursor": eraserCursor(eraserDiameter(props.style.width)),
          } as CSSProperties
        }
      />
    </>
  );
}

/** Cursor classes: frame handles first, then Space's grab hand. */
function pointerClass(state: {
  readonly pointing: boolean;
  readonly selecting: boolean;
  readonly pressed: boolean;
  readonly zone: Hover["zone"];
}): string {
  if (state.pointing) return " is-pointing";
  // A move or resize in flight keeps the zone it started on.
  if (state.zone !== null) return ` on-frame on-frame-${state.zone}`;
  if (!state.selecting) return "";
  return state.pressed ? " is-selecting is-grabbing" : " is-selecting";
}

/** The shapes as the gesture in flight shows them (moved, copied, scaled). */
function transformed(preview: LivePreview | null) {
  return (shape: Shape): Shape => {
    if (preview?.type === "move" && preview.ids.has(shape.id))
      return translateShape(shape, preview.dx, preview.dy);
    if (preview?.type === "resize" && preview.ids.has(shape.id))
      return scaleShape(shape, preview.anchor, preview.sx, preview.sy);
    return shape;
  };
}

function paintLiveLayer(
  ctx: CanvasRenderingContext2D,
  preview: LivePreview | null,
  shapes: readonly Shape[],
  selection: ReadonlySet<string>,
  hoverId: string | null,
  fade: { readonly now: number; readonly fadeMs: number },
): void {
  clearCanvas(ctx);
  if (preview?.type === "draft")
    drawShape(ctx, draftToShape(preview.draft, DRAFT_ID, performance.now()));
  if (preview?.type === "marquee") drawMarquee(ctx, preview.rect);
  // The eraser's originals are hidden on the ink layer; their pieces show here.
  // Pieces of shapes that expired during the drag are not drawn.
  if (preview?.type === "rub")
    shapes.forEach((shape) => {
      preview.pieces.get(shape.id)?.forEach((piece) => {
        drawShape(ctx, piece, shapeOpacity(piece, fade.now, fade.fadeMs));
      });
    });
  const changing =
    preview?.type === "move" || preview?.type === "resize" ? preview.ids : null;
  const show = transformed(preview);
  // Shapes being moved or scaled are hidden on the ink layer (copies leave
  // theirs), so they are drawn here; the frame follows them.
  const framed = shapes
    .filter((shape) => changing?.has(shape.id) || selection.has(shape.id))
    .map((shape) => {
      const shown = show(shape);
      if (changing?.has(shape.id)) drawShape(ctx, shown);
      return shown;
    });
  if (framed.length > 1)
    framed.forEach((shape) => drawSelectionBox(ctx, shapeBounds(shape)));
  const frame = selectionFrame(
    framed,
    new Set(framed.map((shape) => shape.id)),
  );
  if (frame) drawSelectionFrame(ctx, frame.box, isResizable(frame));
  const hovered =
    preview === null && hoverId !== null
      ? shapes.find((shape) => shape.id === hoverId)
      : undefined;
  if (hovered && !selection.has(hovered.id))
    drawHoverOutline(ctx, shapeBounds(hovered));
}

/** Animates fading shapes; runs only while at least one exists. */
function useFadeLoop(
  shapes: readonly Shape[],
  fadeMs: number,
  paint: (now: number) => void,
  onExpire: (ids: ReadonlySet<string>) => void,
): void {
  const fading = hasFadingShapes(shapes);

  useEffect(() => {
    if (!fading) return;
    let frame = 0;
    const tick = () => {
      const now = performance.now();
      const expired = expiredIds(shapes, now, fadeMs);
      if (expired.size > 0) {
        onExpire(expired);
        return;
      }
      paint(now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [fading, shapes, fadeMs, paint, onExpire]);
}
