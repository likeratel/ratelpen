import {
  DEFAULT_DRAW_KEYS,
  DRAW_KEY_ACTIONS,
  MAX_KEYS_PER_DRAW_ACTION,
  TOOLS,
  type DrawKeyAction,
  type Platform,
  type Tool,
} from "../bridge";
import { t, type MessageKey } from "../i18n";
import { commandShortcuts } from "../overlay/actions";
import { FieldError, Section } from "./fields";
import type { SectionProps } from "./sections";
import { ShortcutField } from "./ShortcutField";

const OTHER_ACTION_LABELS: Readonly<
  Record<Exclude<DrawKeyAction, Tool>, MessageKey>
> = {
  thinner: "toolbar.thinner",
  thicker: "toolbar.thicker",
  fade: "settings.keys.fade",
  spotlight: "settings.keys.spotlight",
  board: "settings.keys.board",
  clear: "settings.keys.clear",
};

function isTool(action: DrawKeyAction): action is Tool {
  return (TOOLS as readonly string[]).includes(action);
}

function actionLabel(action: DrawKeyAction): string {
  return isTool(action) ? t(`tool.${action}`) : t(OTHER_ACTION_LABELS[action]);
}

const SLOTS = Array.from({ length: MAX_KEYS_PER_DRAW_ACTION }, (_, i) => i);

/** Keys with a fixed meaning, listed for reference. */
function fixedRows(
  platform: Platform,
): ReadonlyArray<readonly [MessageKey, string]> {
  const command = commandShortcuts(platform);
  return [
    ["settings.keys.colors", "1 – 8"],
    ["settings.keys.undo", command.undo],
    ["settings.keys.redo", command.redo],
    ["settings.keys.select", t("settings.keys.spaceGesture")],
    ["settings.keys.moveSelection", t("settings.keys.dragInside")],
    ["settings.keys.resizeSelection", t("settings.keys.dragCorner")],
    [
      "settings.keys.duplicate",
      t("settings.keys.modifierDrag", { modifier: command.duplicate }),
    ],
    ["settings.keys.copy", command.copy],
    ["settings.keys.cut", command.cut],
    ["settings.keys.paste", command.paste],
    ["settings.keys.selectAll", command.selectAll],
    ["settings.keys.nudge", "← ↑ → ↓"],
    ["settings.keys.exit", "Esc"],
    ["settings.keys.constrain", "Shift"],
  ];
}

function FixedKeys({ platform }: { readonly platform: Platform }) {
  return (
    <>
      <h3 className="subheading">{t("settings.keys.fixed")}</h3>
      <table className="key-table">
        <thead>
          <tr>
            <th scope="col">{t("settings.keys.action")}</th>
            <th scope="col">{t("settings.keys.key")}</th>
          </tr>
        </thead>
        <tbody>
          {fixedRows(platform).map(([label, keys]) => (
            <tr key={label}>
              <td>{t(label)}</td>
              <td>
                <kbd>{keys}</kbd>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Editable draw-mode keys, up to two per action, plus the fixed ones. */
export function DrawKeysSection(
  props: SectionProps & { readonly platform: Platform },
) {
  const { draft, errors, update, platform } = props;

  const setKey = (action: DrawKeyAction, slot: number, value: string) =>
    update((d) => {
      const current = d.drawKeys[action];
      const keys = SLOTS.map((i) =>
        i === slot ? value : (current[i] ?? ""),
      ).filter((key) => key !== "");
      return { ...d, drawKeys: { ...d.drawKeys, [action]: keys } };
    });

  return (
    <Section id="keys" title={t("settings.keys")} hint={t("settings.keysHint")}>
      <div className="draw-keys" role="group" aria-label={t("settings.keys")}>
        {DRAW_KEY_ACTIONS.map((action) => {
          const name = actionLabel(action);
          return (
            <div key={action} className="draw-key-row">
              <span className="draw-key-name">{name}</span>
              {SLOTS.map((slot) => (
                <ShortcutField
                  key={slot}
                  kind="drawKey"
                  hideLabel
                  label={t("settings.drawKeys.slot", {
                    action: name,
                    index: slot + 1,
                  })}
                  value={draft.drawKeys[action][slot] ?? ""}
                  platform={platform}
                  onChange={(value) => setKey(action, slot, value)}
                />
              ))}
            </div>
          );
        })}
      </div>
      <FieldError message={errors.drawKeys} />
      <button
        type="button"
        className="secondary-button"
        onClick={() => update((d) => ({ ...d, drawKeys: DEFAULT_DRAW_KEYS }))}
      >
        {t("settings.drawKeys.reset")}
      </button>
      <FixedKeys platform={platform} />
    </Section>
  );
}
