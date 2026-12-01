import {
  Circle,
  ClipboardCopy,
  Eraser,
  Flashlight,
  GripVertical,
  Highlighter,
  ImageDown,
  LogOut,
  Minus,
  MousePointer2,
  Palette,
  MoveUpRight,
  Pen,
  Plus,
  Presentation,
  Redo2,
  Scissors,
  Settings as SettingsIcon,
  Slash,
  Square,
  Timer,
  Trash,
  Type,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  TOOLS,
  type DrawKeyAction,
  type DrawKeys,
  type Platform,
  type Session,
  type Tool,
} from "../bridge";
import { t } from "../i18n";
import { formatAccelerator } from "../settings/accelerator";
import { EXIT_KEY_LABEL, commandShortcuts, type UiAction } from "./actions";
import { ColorPicker } from "./ColorPicker";
import {
  ICON_SIZE,
  ICON_STROKE,
  ToolbarButton,
  ToolbarDivider,
} from "./ToolbarButton";
import { useToolbarDrag } from "./useToolbarDrag";

const TOOL_ICONS: Readonly<Record<Tool, LucideIcon>> = {
  select: MousePointer2,
  pen: Pen,
  highlighter: Highlighter,
  line: Slash,
  arrow: MoveUpRight,
  rect: Square,
  ellipse: Circle,
  text: Type,
  eraser: Eraser,
  scissors: Scissors,
};

interface ToolbarProps {
  readonly session: Session;
  readonly palette: readonly string[];
  readonly drawKeys: DrawKeys;
  readonly platform: Platform;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** True while the pointer is down on the canvas. */
  readonly drawing: boolean;
  /** True while a screenshot is being taken. */
  readonly hidden: boolean;
  readonly onAction: (action: UiAction) => void;
}

type Dispatch = (action: UiAction) => void;

/** Tooltip label of the first key bound to an action, if any. */
type KeyLabel = (action: DrawKeyAction) => string | undefined;

function keyLabeler(drawKeys: DrawKeys, platform: Platform): KeyLabel {
  return (action) => {
    const first = drawKeys[action][0];
    return first === undefined ? undefined : formatAccelerator(first, platform);
  };
}

function Icon({ icon: Component }: { readonly icon: LucideIcon }) {
  return <Component size={ICON_SIZE} strokeWidth={ICON_STROKE} aria-hidden />;
}

function ToolButtons(props: {
  tool: Tool | null;
  keyLabel: KeyLabel;
  onAction: Dispatch;
}) {
  const { tool, keyLabel, onAction } = props;
  return (
    <div className="tb-group" role="group">
      {TOOLS.map((item) => (
        <ToolbarButton
          key={item}
          label={t(`tool.${item}`)}
          shortcut={keyLabel(item)}
          description={
            item === "select" || item === "eraser" || item === "scissors"
              ? t(`toolHint.${item}`)
              : undefined
          }
          pressed={tool === item}
          onClick={() => onAction({ type: "tool", tool: item })}
        >
          <Icon icon={TOOL_ICONS[item]} />
        </ToolbarButton>
      ))}
    </div>
  );
}

function PaletteButtons(props: {
  palette: readonly string[];
  color: string;
  onAction: Dispatch;
}) {
  return (
    <div className="tb-group" role="group">
      {props.palette.map((color, index) => {
        const label = t("toolbar.color", { index: index + 1 });
        return (
          <button
            key={`${index}-${color}`}
            type="button"
            className="tb-swatch"
            aria-label={label}
            aria-pressed={props.color.toLowerCase() === color.toLowerCase()}
            title={t("common.withShortcut", { label, shortcut: index + 1 })}
            style={{ "--swatch": color } as CSSProperties}
            onClick={() => props.onAction({ type: "color", index })}
          />
        );
      })}
      <ColorPickerButton color={props.color} onAction={props.onAction} />
    </div>
  );
}

/** Space in px the picker needs above the toolbar before it opens below. */
const PICKER_HEIGHT = 380;

function ColorPickerButton(props: { color: string; onAction: Dispatch }) {
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Starting to draw, or clicking anywhere else, puts the picker away.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target))
        return;
      setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const toggle = () => {
    const top = ref.current?.getBoundingClientRect().top ?? PICKER_HEIGHT;
    setBelow(top < PICKER_HEIGHT);
    setOpen((current) => !current);
  };

  return (
    <div
      ref={ref}
      className={`color-anchor ${below ? "opens-below" : "opens-above"}`}
    >
      <ToolbarButton
        label={t("toolbar.moreColors")}
        pressed={open}
        onClick={toggle}
      >
        <Icon icon={Palette} />
      </ToolbarButton>
      {open && (
        <ColorPicker
          color={props.color}
          onPick={(color) => props.onAction({ type: "setColor", color })}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function WidthControls({
  width,
  keyLabel,
  onAction,
}: {
  width: number;
  keyLabel: KeyLabel;
  onAction: Dispatch;
}) {
  return (
    <div className="tb-group" role="group">
      <ToolbarButton
        label={t("toolbar.thinner")}
        shortcut={keyLabel("thinner")}
        onClick={() => onAction({ type: "width", direction: -1 })}
      >
        <Icon icon={Minus} />
      </ToolbarButton>
      <output className="tb-width" aria-label={t("toolbar.width", { width })}>
        {width}
      </output>
      <ToolbarButton
        label={t("toolbar.thicker")}
        shortcut={keyLabel("thicker")}
        onClick={() => onAction({ type: "width", direction: 1 })}
      >
        <Icon icon={Plus} />
      </ToolbarButton>
    </div>
  );
}

function ModeToggles({
  session,
  keyLabel,
  onAction,
}: {
  session: Session;
  keyLabel: KeyLabel;
  onAction: Dispatch;
}) {
  return (
    <div className="tb-group" role="group">
      <ToolbarButton
        label={t("toolbar.fade")}
        shortcut={keyLabel("fade")}
        pressed={session.fadeEnabled}
        onClick={() => onAction({ type: "toggleFade" })}
      >
        <Icon icon={Timer} />
      </ToolbarButton>
      <ToolbarButton
        label={t("toolbar.spotlight")}
        shortcut={keyLabel("spotlight")}
        pressed={session.spotlight}
        onClick={() => onAction({ type: "toggleSpotlight" })}
      >
        <Icon icon={Flashlight} />
      </ToolbarButton>
      <ToolbarButton
        label={t("toolbar.board", { board: t(`board.${session.board}`) })}
        shortcut={keyLabel("board")}
        pressed={session.board !== "none"}
        onClick={() => onAction({ type: "cycleBoard" })}
      >
        <Icon icon={Presentation} />
      </ToolbarButton>
    </div>
  );
}

function HistoryButtons(props: {
  platform: Platform;
  keyLabel: KeyLabel;
  canUndo: boolean;
  canRedo: boolean;
  onAction: Dispatch;
}) {
  const keys = commandShortcuts(props.platform);
  return (
    <div className="tb-group" role="group">
      <ToolbarButton
        label={t("toolbar.undo")}
        shortcut={keys.undo}
        disabled={!props.canUndo}
        onClick={() => props.onAction({ type: "undo" })}
      >
        <Icon icon={Undo2} />
      </ToolbarButton>
      <ToolbarButton
        label={t("toolbar.redo")}
        shortcut={keys.redo}
        disabled={!props.canRedo}
        onClick={() => props.onAction({ type: "redo" })}
      >
        <Icon icon={Redo2} />
      </ToolbarButton>
      <ToolbarButton
        label={t("toolbar.clear")}
        shortcut={props.keyLabel("clear")}
        onClick={() => props.onAction({ type: "clear" })}
      >
        <Icon icon={Trash} />
      </ToolbarButton>
    </div>
  );
}

function AppButtons({ onAction }: { onAction: Dispatch }) {
  return (
    <div className="tb-group" role="group">
      <ToolbarButton
        label={t("toolbar.captureFile")}
        onClick={() => onAction({ type: "capture", destination: "file" })}
      >
        <Icon icon={ImageDown} />
      </ToolbarButton>
      <ToolbarButton
        label={t("toolbar.captureClipboard")}
        onClick={() => onAction({ type: "capture", destination: "clipboard" })}
      >
        <Icon icon={ClipboardCopy} />
      </ToolbarButton>
      <ToolbarButton
        label={t("toolbar.settings")}
        onClick={() => onAction({ type: "openSettings" })}
      >
        <Icon icon={SettingsIcon} />
      </ToolbarButton>
      <ToolbarButton
        label={t("toolbar.exit")}
        shortcut={EXIT_KEY_LABEL}
        onClick={() => onAction({ type: "exit" })}
      >
        <Icon icon={LogOut} />
      </ToolbarButton>
    </div>
  );
}

export function Toolbar(props: ToolbarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { position, gripHandlers } = useToolbarDrag(ref);
  const { session, onAction } = props;
  const keyLabel = keyLabeler(props.drawKeys, props.platform);
  const placement: CSSProperties = position
    ? {
        left: position.x,
        top: position.y,
        right: "auto",
        bottom: "auto",
        marginInline: 0,
      }
    : {};
  const className = [
    "toolbar",
    props.drawing ? "is-passive" : "",
    props.hidden ? "is-hidden" : "",
  ].join(" ");

  return (
    <div
      ref={ref}
      className={className}
      role="toolbar"
      aria-label={t("toolbar.label")}
      style={placement}
    >
      <span
        className="tb-grip"
        title={t("toolbar.move")}
        aria-hidden="true"
        {...gripHandlers}
      >
        <Icon icon={GripVertical} />
      </span>
      <ToolButtons
        tool={session.spotlight ? null : session.tool}
        keyLabel={keyLabel}
        onAction={onAction}
      />
      <ToolbarDivider />
      <PaletteButtons
        palette={props.palette}
        color={session.color}
        onAction={onAction}
      />
      <ToolbarDivider />
      <WidthControls
        width={session.width}
        keyLabel={keyLabel}
        onAction={onAction}
      />
      <ToolbarDivider />
      <ModeToggles session={session} keyLabel={keyLabel} onAction={onAction} />
      <ToolbarDivider />
      <HistoryButtons
        platform={props.platform}
        keyLabel={keyLabel}
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        onAction={onAction}
      />
      <ToolbarDivider />
      <AppButtons onAction={onAction} />
    </div>
  );
}
