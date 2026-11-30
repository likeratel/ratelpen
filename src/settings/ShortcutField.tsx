import { X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import type { Platform } from "../bridge";
import { t, type MessageKey } from "../i18n";
import {
  acceleratorFromEvent,
  formatAccelerator,
  keyComboFromEvent,
  type AcceleratorInput,
} from "./accelerator";
import { isReservedDrawKey } from "./drawKeys";

/**
 * `global`: a system-wide shortcut that needs Cmd/Ctrl, Alt or Super.
 * `drawKey`: a draw-mode key, any key with or without modifiers, except the
 * reserved ones.
 */
export type ShortcutKind = "global" | "drawKey";

interface ShortcutFieldProps {
  readonly label: string;
  readonly value: string;
  readonly platform: Platform;
  readonly kind?: ShortcutKind;
  /** Keep the label for screen readers only (the row shows it once). */
  readonly hideLabel?: boolean;
  /** The saved shortcut could not be registered with the system. */
  readonly unavailable?: boolean;
  readonly onChange: (value: string) => void;
}

type RecordOutcome =
  | { readonly kind: "ok"; readonly accelerator: string }
  | { readonly kind: "pending" }
  | { readonly kind: "rejected"; readonly hint: MessageKey };

function recordGlobal(
  input: AcceleratorInput,
  platform: Platform,
): RecordOutcome {
  const result = acceleratorFromEvent(input, platform);
  switch (result.kind) {
    case "ok":
    case "pending":
      return result;
    case "needsModifier":
      return { kind: "rejected", hint: "settings.shortcut.needsModifier" };
    case "unsupported":
      return { kind: "rejected", hint: "settings.shortcut.unsupported" };
  }
}

function recordDrawKey(
  input: AcceleratorInput,
  platform: Platform,
): RecordOutcome {
  const result = keyComboFromEvent(input, platform);
  if (result.kind === "unsupported")
    return { kind: "rejected", hint: "settings.shortcut.unsupported" };
  if (result.kind === "ok" && isReservedDrawKey(result.accelerator))
    return { kind: "rejected", hint: "settings.drawKeys.reservedKey" };
  return result;
}

const RECORDERS: Readonly<
  Record<
    ShortcutKind,
    (input: AcceleratorInput, platform: Platform) => RecordOutcome
  >
> = {
  global: recordGlobal,
  drawKey: recordDrawKey,
};

function isPlainTab(event: KeyboardEvent): boolean {
  return (
    event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey
  );
}

/** Records a key combination as a Tauri accelerator when focused. */
export function ShortcutField({
  label,
  value,
  platform,
  kind = "global",
  hideLabel = false,
  unavailable = false,
  onChange,
}: ShortcutFieldProps) {
  const id = useId();
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState<MessageKey | null>(null);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (isPlainTab(event)) return;
    event.preventDefault();
    const result = RECORDERS[kind](event, platform);
    if (result.kind === "pending") return;
    if (result.kind === "ok") {
      setHint(null);
      onChange(result.accelerator);
      return;
    }
    setHint(result.hint);
  };

  const shown = kind === "drawKey" ? formatAccelerator(value, platform) : value;
  const disabledPlaceholder =
    kind === "drawKey"
      ? "settings.drawKeys.none"
      : "settings.shortcut.disabled";
  const clearLabel = t(
    kind === "drawKey" ? "settings.drawKeys.remove" : "settings.shortcut.clear",
    { name: label },
  );

  return (
    <div
      className={
        kind === "drawKey" ? "shortcut-field compact" : "shortcut-field"
      }
    >
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : undefined}>
        {label}
      </label>
      <div className="shortcut-input">
        <input
          id={id}
          readOnly
          value={shown}
          placeholder={t(
            recording ? "settings.shortcut.recording" : disabledPlaceholder,
          )}
          aria-describedby={hint ? `${id}-hint` : undefined}
          aria-invalid={hint ? true : undefined}
          onKeyDown={handleKeyDown}
          onFocus={() => setRecording(true)}
          onBlur={() => {
            setRecording(false);
            setHint(null);
          }}
        />
        <button
          type="button"
          className="icon-button"
          aria-label={clearLabel}
          title={clearLabel}
          disabled={value === ""}
          onClick={() => onChange("")}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      {unavailable && !hint && (
        <p className="field-error" role="alert">
          {t("settings.shortcut.unavailable")}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="field-error" role="alert">
          {t(hint)}
        </p>
      )}
    </div>
  );
}
