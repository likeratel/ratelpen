import {
  FADE_SECONDS_MAX,
  FADE_SECONDS_MIN,
  SPOTLIGHT_RADIUS_MAX,
  SPOTLIGHT_RADIUS_MIN,
  WIDTH_MAX,
  WIDTH_MIN,
  settingsSchema,
  type Settings,
} from "../bridge/types";
import { t, type MessageKey } from "../i18n";
import { drawKeysProblem, type DrawKeyProblem } from "./drawKeys";

export type FieldKey =
  | "shortcuts"
  | "drawKeys"
  | "palette"
  | "defaultColor"
  | "defaultWidth"
  | "fadeSeconds"
  | "spotlightRadius";

export type FieldErrors = Partial<Record<FieldKey, string>>;

const RANGES: Readonly<
  Record<
    "defaultWidth" | "fadeSeconds" | "spotlightRadius",
    { min: number; max: number }
  >
> = {
  defaultWidth: { min: WIDTH_MIN, max: WIDTH_MAX },
  fadeSeconds: { min: FADE_SECONDS_MIN, max: FADE_SECONDS_MAX },
  spotlightRadius: { min: SPOTLIGHT_RADIUS_MIN, max: SPOTLIGHT_RADIUS_MAX },
};

/** The core schema plus rules that only make sense for the form. */
export const settingsFormSchema = settingsSchema.superRefine(
  (settings, ctx) => {
    const used = Object.values(settings.shortcuts).filter(
      (value) => value !== "",
    );
    if (new Set(used).size !== used.length)
      ctx.addIssue({
        code: "custom",
        path: ["shortcuts"],
        message: "duplicate",
      });
    const problem = drawKeysProblem(settings);
    if (problem)
      ctx.addIssue({ code: "custom", path: ["drawKeys"], message: problem });
  },
);

const DRAW_KEY_MESSAGES: Readonly<Record<DrawKeyProblem, MessageKey>> = {
  reserved: "settings.drawKeys.reserved",
  duplicate: "settings.drawKeys.duplicate",
  global: "settings.drawKeys.global",
};

function isDrawKeyProblem(value: string): value is DrawKeyProblem {
  return Object.prototype.hasOwnProperty.call(DRAW_KEY_MESSAGES, value);
}

function messageFor(field: FieldKey, issueMessage: string): string {
  switch (field) {
    case "shortcuts":
      return t("settings.shortcut.duplicate");
    case "drawKeys":
      return t(
        isDrawKeyProblem(issueMessage)
          ? DRAW_KEY_MESSAGES[issueMessage]
          : "settings.drawKeys.invalid",
      );
    case "palette":
    case "defaultColor":
      return t("validation.color");
    default:
      return t("validation.range", RANGES[field]);
  }
}

function isFieldKey(value: unknown): value is FieldKey {
  return (
    value === "shortcuts" ||
    value === "drawKeys" ||
    value === "palette" ||
    value === "defaultColor" ||
    value === "defaultWidth" ||
    value === "fadeSeconds" ||
    value === "spotlightRadius"
  );
}

export type FormValidation =
  | { readonly ok: true; readonly settings: Settings }
  | { readonly ok: false; readonly errors: FieldErrors };

export function validateSettingsForm(draft: unknown): FormValidation {
  const parsed = settingsFormSchema.safeParse(draft);
  if (parsed.success) return { ok: true, settings: parsed.data };
  const errors = parsed.error.issues.reduce<FieldErrors>((acc, issue) => {
    const field = issue.path[0];
    if (!isFieldKey(field) || acc[field]) return acc;
    return { ...acc, [field]: messageFor(field, issue.message) };
  }, {});
  return { ok: false, errors };
}

/** Number input value; an empty or partial entry becomes NaN and fails validation. */
export function parseNumberInput(value: string): number {
  return value.trim() === "" ? Number.NaN : Number(value);
}
