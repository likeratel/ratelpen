//! Persisted settings model and validation (`Settings` in `CONTRACT.md`).

use std::str::FromStr;

use serde::{Deserialize, Serialize};
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

use crate::validate::{check_color, check_range};

pub const SETTINGS_VERSION: u32 = 1;
pub const PALETTE_SIZE: usize = 8;
pub const WIDTH_RANGE: std::ops::RangeInclusive<u32> = 1..=40;
pub const FADE_SECONDS_RANGE: std::ops::RangeInclusive<u32> = 1..=60;
pub const SPOTLIGHT_RADIUS_RANGE: std::ops::RangeInclusive<u32> = 20..=300;
/// Keys one draw-mode action may have.
pub const MAX_KEYS_PER_DRAW_ACTION: usize = 2;

const DEFAULT_PALETTE: [&str; PALETTE_SIZE] = [
    "#ff3b30", "#ff9500", "#ffd60a", "#34c759", "#0a84ff", "#bf5af2", "#ffffff", "#1c1c1e",
];
const DEFAULT_COLOR: &str = "#ff3b30";
const DEFAULT_WIDTH: u32 = 4;
const DEFAULT_FADE_SECONDS: u32 = 5;
const DEFAULT_SPOTLIGHT_RADIUS: u32 = 60;
/// Alt+Tab belongs to the window switcher on Windows and most Linux desktops.
#[cfg(target_os = "macos")]
const DEFAULT_TOGGLE_DRAW: &str = "Alt+Tab";
#[cfg(not(target_os = "macos"))]
const DEFAULT_TOGGLE_DRAW: &str = "Alt+Shift+D";
const DEFAULT_CLEAR_ALL: &str = "Alt+Shift+C";
const DEFAULT_TOGGLE_SPOTLIGHT: &str = "Alt+Shift+S";

/// What happens to the drawings when draw mode is turned off.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ExitDrawings {
    /// Every overlay is cleared.
    Clear,
    /// The drawings stay in memory, out of sight, until draw mode is on again.
    #[default]
    Hide,
    /// The drawings stay on screen; clicks pass through them.
    Keep,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SpotlightStyle {
    Halo,
    Focus,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Shortcuts {
    pub toggle_draw: String,
    pub clear_all: String,
    pub toggle_spotlight: String,
}

/// Keys for the configurable draw-mode actions (`drawKeys` in `CONTRACT.md`).
/// Each list holds up to two accelerators; an empty list leaves the action unbound.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DrawKeys {
    pub select: Vec<String>,
    pub pen: Vec<String>,
    pub highlighter: Vec<String>,
    pub line: Vec<String>,
    pub arrow: Vec<String>,
    pub rect: Vec<String>,
    pub ellipse: Vec<String>,
    pub text: Vec<String>,
    pub eraser: Vec<String>,
    pub scissors: Vec<String>,
    pub thinner: Vec<String>,
    pub thicker: Vec<String>,
    pub fade: Vec<String>,
    pub spotlight: Vec<String>,
    pub board: Vec<String>,
    pub clear: Vec<String>,
}

/// Scissors key, taken from the 0.2.0 `clear` default.
const DEFAULT_SCISSORS_KEY: &str = "D";
/// Select tool key, added after 0.3.0.
const DEFAULT_SELECT_KEY: &str = "V";
/// `drawKeys.clear` as 0.2.0 wrote it by default.
const CLEAR_KEYS_0_2_0: [&str; 2] = ["D", "Backspace"];

/// `clearOnExit` as 0.1.0 to 0.3.0 stored it.
const LEGACY_CLEAR_ON_EXIT: &str = "clearOnExit";

/// Brings a stored settings file up to date before it is parsed. Files up to
/// 0.3.0 have `clearOnExit`, which becomes `exitDrawings`; a file with neither
/// gets `"hide"`. Draw keys that became reserved after 0.3.0 (Cmd/Ctrl+C, X,
/// V, A and the arrow keys) are dropped. Files from 0.2.0 have `drawKeys`
/// without `scissors`: when `clear` is still the 0.2.0 default its `D` moves
/// to the scissors; otherwise the scissors get `D` only if no other draw key or
/// global shortcut uses it. Files up to 0.3.0 have no `select` key; it gets `V`
/// on the same terms. Anything unexpected is left alone for parsing and
/// validation to report.
pub fn migrate_stored(value: &mut serde_json::Value) {
    let Some(settings) = value.as_object_mut() else {
        return;
    };
    migrate_exit_drawings(settings);
    migrate_draw_keys(settings);
}

const EXIT_DRAWINGS_FIELD: &str = "exitDrawings";

/// Up to 0.3.0 a boolean `clearOnExit` said whether leaving draw mode clears
/// the drawings. `true` becomes `"hide"` (they no longer get lost) and `false`
/// `"keep"`. A value that is not a boolean is left for parsing to reject. A
/// file with neither field gets the default, `"hide"`.
fn migrate_exit_drawings(settings: &mut serde_json::Map<String, serde_json::Value>) {
    let legacy = settings
        .get(LEGACY_CLEAR_ON_EXIT)
        .and_then(serde_json::Value::as_bool);
    if let Some(clear) = legacy {
        settings.remove(LEGACY_CLEAR_ON_EXIT);
        let exit = if clear {
            ExitDrawings::Hide
        } else {
            ExitDrawings::Keep
        };
        if !settings.contains_key(EXIT_DRAWINGS_FIELD) {
            settings.insert(EXIT_DRAWINGS_FIELD.into(), serde_json::json!(exit));
        }
    }
    let unanswered =
        !settings.contains_key(EXIT_DRAWINGS_FIELD) && !settings.contains_key(LEGACY_CLEAR_ON_EXIT);
    if unanswered {
        settings.insert(
            EXIT_DRAWINGS_FIELD.into(),
            serde_json::json!(ExitDrawings::Hide),
        );
    }
}

/// Stored `drawKeys`: drops keys reserved since, then adds the actions newer
/// versions brought; see `migrate_stored`.
fn migrate_draw_keys(settings: &mut serde_json::Map<String, serde_json::Value>) {
    let globals: Vec<String> = settings
        .get("shortcuts")
        .and_then(serde_json::Value::as_object)
        .map(|shortcuts| {
            shortcuts
                .values()
                .filter_map(serde_json::Value::as_str)
                .map(String::from)
                .collect()
        })
        .unwrap_or_default();
    let Some(draw_keys) = settings
        .get_mut("drawKeys")
        .and_then(serde_json::Value::as_object_mut)
    else {
        return;
    };
    drop_newly_reserved_keys(draw_keys);
    add_scissors_key(draw_keys, &globals);
    add_select_key(draw_keys, &globals);
}

/// Keys that were free up to 0.3.0 but now belong to the selection (copy, cut,
/// paste, select all, nudge) are removed from every action, so the rest of the
/// file still loads. Entries that do not parse are left for validation.
fn drop_newly_reserved_keys(draw_keys: &mut serde_json::Map<String, serde_json::Value>) {
    let newly_reserved = |entry: &serde_json::Value| {
        entry
            .as_str()
            .and_then(|accelerator| Shortcut::from_str(accelerator).ok())
            .is_some_and(|shortcut| is_selection_key(&shortcut))
    };
    for list in draw_keys
        .values_mut()
        .filter_map(serde_json::Value::as_array_mut)
    {
        list.retain(|entry| !newly_reserved(entry));
    }
}

/// Files from 0.2.0 have `drawKeys` without `scissors`; see `migrate_stored`.
fn add_scissors_key(
    draw_keys: &mut serde_json::Map<String, serde_json::Value>,
    globals: &[String],
) {
    if draw_keys.contains_key("scissors") {
        return;
    }
    let old_default = serde_json::json!(CLEAR_KEYS_0_2_0);
    let scissors = if draw_keys.get("clear") == Some(&old_default) {
        draw_keys.insert("clear".into(), serde_json::json!(["Backspace"]));
        vec![DEFAULT_SCISSORS_KEY]
    } else if key_in_use(DEFAULT_SCISSORS_KEY, draw_keys, globals) {
        Vec::new()
    } else {
        vec![DEFAULT_SCISSORS_KEY]
    };
    draw_keys.insert("scissors".into(), serde_json::json!(scissors));
}

/// Files up to 0.3.0 have no `select`: it gets `V` unless a draw key or a
/// global shortcut already uses it.
fn add_select_key(draw_keys: &mut serde_json::Map<String, serde_json::Value>, globals: &[String]) {
    if draw_keys.contains_key("select") {
        return;
    }
    let select = if key_in_use(DEFAULT_SELECT_KEY, draw_keys, globals) {
        Vec::new()
    } else {
        vec![DEFAULT_SELECT_KEY]
    };
    draw_keys.insert("select".into(), serde_json::json!(select));
}

/// True when `key` is bound in any draw-key list or is a global shortcut.
fn key_in_use(
    key: &str,
    draw_keys: &serde_json::Map<String, serde_json::Value>,
    globals: &[String],
) -> bool {
    let Ok(wanted) = Shortcut::from_str(key) else {
        return false;
    };
    let same = |accelerator: &str| {
        Shortcut::from_str(accelerator).is_ok_and(|shortcut| shortcut.id() == wanted.id())
    };
    let bound = draw_keys
        .values()
        .filter_map(serde_json::Value::as_array)
        .flatten()
        .filter_map(serde_json::Value::as_str)
        .any(same);
    bound || globals.iter().any(|global| same(global))
}

fn keys(accelerators: &[&str]) -> Vec<String> {
    accelerators.iter().map(|key| (*key).into()).collect()
}

impl Default for DrawKeys {
    fn default() -> Self {
        Self {
            select: keys(&[DEFAULT_SELECT_KEY]),
            pen: keys(&["P"]),
            highlighter: keys(&["H"]),
            line: keys(&["L"]),
            arrow: keys(&["A"]),
            rect: keys(&["R"]),
            ellipse: keys(&["O"]),
            text: keys(&["T"]),
            eraser: keys(&["E"]),
            scissors: keys(&[DEFAULT_SCISSORS_KEY]),
            thinner: keys(&["BracketLeft"]),
            thicker: keys(&["BracketRight"]),
            fade: keys(&["F"]),
            spotlight: keys(&["S"]),
            board: keys(&["B"]),
            clear: keys(&["Backspace"]),
        }
    }
}

impl DrawKeys {
    /// Every action's key list, with the action's contract name.
    fn lists(&self) -> [(&'static str, &[String]); 16] {
        [
            ("select", &self.select),
            ("pen", &self.pen),
            ("highlighter", &self.highlighter),
            ("line", &self.line),
            ("arrow", &self.arrow),
            ("rect", &self.rect),
            ("ellipse", &self.ellipse),
            ("text", &self.text),
            ("eraser", &self.eraser),
            ("scissors", &self.scissors),
            ("thinner", &self.thinner),
            ("thicker", &self.thicker),
            ("fade", &self.fade),
            ("spotlight", &self.spotlight),
            ("board", &self.board),
            ("clear", &self.clear),
        ]
    }

    /// At most two keys per action, each a valid accelerator that is not
    /// reserved, used once across all actions and not a global shortcut.
    fn validate(&self, globals: &[(ShortcutAction, Shortcut)]) -> Result<(), String> {
        let mut seen: Vec<Shortcut> = Vec::new();
        for (action, accelerators) in self.lists() {
            if accelerators.len() > MAX_KEYS_PER_DRAW_ACTION {
                return Err(format!(
                    "drawKeys.{action} may have at most {MAX_KEYS_PER_DRAW_ACTION} keys."
                ));
            }
            for accelerator in accelerators {
                if !is_canonical_draw_key(accelerator) {
                    return Err(format!(
                        "\"{accelerator}\" is not written as the settings window records keys."
                    ));
                }
                let shortcut = Shortcut::from_str(accelerator)
                    .map_err(|_| format!("\"{accelerator}\" is not a valid key."))?;
                if is_reserved_draw_key(&shortcut) {
                    return Err(format!(
                        "\"{accelerator}\" is reserved and can't be a drawing key."
                    ));
                }
                if seen.iter().any(|other| other.id() == shortcut.id()) {
                    return Err(format!(
                        "\"{accelerator}\" is assigned to more than one drawing action."
                    ));
                }
                if globals
                    .iter()
                    .any(|(_, global)| global.id() == shortcut.id())
                {
                    return Err(format!("\"{accelerator}\" is already a global shortcut."));
                }
                seen.push(shortcut);
            }
        }
        Ok(())
    }
}

/// Modifier names a draw key may use, in the only order the UI writes them.
const CANONICAL_MODIFIERS: [&str; 5] = ["CmdOrCtrl", "Ctrl", "Super", "Alt", "Shift"];

/// Key names besides letters, digits and F1–F24 (`keyNameForCode` in the UI).
const CANONICAL_NAMED_KEYS: [&str; 26] = [
    "Space",
    "Enter",
    "Tab",
    "Backspace",
    "Delete",
    "Escape",
    "Insert",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "Up",
    "Down",
    "Left",
    "Right",
    "Minus",
    "Equal",
    "BracketLeft",
    "BracketRight",
    "Backslash",
    "Semicolon",
    "Quote",
    "Backquote",
    "Comma",
    "Period",
    "Slash",
];
const MAX_FUNCTION_KEY: u32 = 24;

fn is_canonical_key_name(key: &str) -> bool {
    let single = |test: fn(&char) -> bool| key.len() == 1 && key.chars().all(|c| test(&c));
    if single(char::is_ascii_uppercase) || single(char::is_ascii_digit) {
        return true;
    }
    if let Some(number) = key.strip_prefix('F') {
        let plain_number = !number.is_empty()
            && number.len() <= 2
            && !number.starts_with('0')
            && number.chars().all(|c| c.is_ascii_digit());
        return plain_number
            && number
                .parse::<u32>()
                .is_ok_and(|n| (1..=MAX_FUNCTION_KEY).contains(&n));
    }
    CANONICAL_NAMED_KEYS.contains(&key)
}

/// The exact form the settings window records ("CmdOrCtrl+Alt+Shift+P",
/// "BracketLeft"), so the overlay can match key presses by string.
fn is_canonical_draw_key(accelerator: &str) -> bool {
    let mut parts: Vec<&str> = accelerator.split('+').collect();
    let Some(key) = parts.pop() else {
        return false;
    };
    let mut next_allowed = 0;
    for modifier in parts {
        let Some(index) = CANONICAL_MODIFIERS[next_allowed..]
            .iter()
            .position(|name| *name == modifier)
        else {
            return false;
        };
        next_allowed += index + 1;
    }
    is_canonical_key_name(key)
}

const PALETTE_DIGITS: [Code; PALETTE_SIZE] = [
    Code::Digit1,
    Code::Digit2,
    Code::Digit3,
    Code::Digit4,
    Code::Digit5,
    Code::Digit6,
    Code::Digit7,
    Code::Digit8,
];

const COMMAND_MODIFIERS: Modifiers = Modifiers::CONTROL.union(Modifiers::SUPER);

/// Keys the overlay keeps for itself: Esc and Space with any modifiers, the
/// palette digits 1–8 alone or with Shift, Z with Cmd/Ctrl/Super but no Alt
/// (undo, redo), and the selection keys (see `is_selection_key`).
fn is_reserved_draw_key(shortcut: &Shortcut) -> bool {
    let mods = shortcut.mods;
    match shortcut.key {
        Code::Escape | Code::Space => true,
        Code::KeyZ => mods.intersects(COMMAND_MODIFIERS) && !mods.contains(Modifiers::ALT),
        key if PALETTE_DIGITS.contains(&key) => (mods - Modifiers::SHIFT).is_empty(),
        _ => is_selection_key(shortcut),
    }
}

/// Reserved after 0.3.0: C, X, V and A with Cmd/Ctrl/Super and neither Alt
/// nor Shift (copy, cut, paste, select all), and the arrow keys alone or with
/// Shift (nudge).
fn is_selection_key(shortcut: &Shortcut) -> bool {
    let mods = shortcut.mods;
    match shortcut.key {
        Code::KeyC | Code::KeyX | Code::KeyV | Code::KeyA => {
            mods.intersects(COMMAND_MODIFIERS)
                && !mods.intersects(Modifiers::ALT | Modifiers::SHIFT)
        }
        Code::ArrowUp | Code::ArrowDown | Code::ArrowLeft | Code::ArrowRight => {
            (mods - Modifiers::SHIFT).is_empty()
        }
        _ => false,
    }
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub version: u32,
    pub shortcuts: Shortcuts,
    /// Added after 0.1.0; a settings file without it gets the default keys.
    #[serde(default)]
    pub draw_keys: DrawKeys,
    pub palette: Vec<String>,
    pub default_color: String,
    pub default_width: u32,
    pub fade_seconds: u32,
    pub fade_by_default: bool,
    pub spotlight_style: SpotlightStyle,
    pub spotlight_radius: u32,
    /// Replaced `clearOnExit` after 0.3.0. Required over IPC; a stored file
    /// without either gets `hide` from `migrate_stored`.
    pub exit_drawings: ExitDrawings,
    pub launch_at_login: bool,
    /// Added after 0.1.0; a settings file without it keeps working.
    #[serde(default = "enabled")]
    pub lock_while_drawing: bool,
}

fn enabled() -> bool {
    true
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: SETTINGS_VERSION,
            shortcuts: Shortcuts {
                toggle_draw: DEFAULT_TOGGLE_DRAW.into(),
                clear_all: DEFAULT_CLEAR_ALL.into(),
                toggle_spotlight: DEFAULT_TOGGLE_SPOTLIGHT.into(),
            },
            draw_keys: DrawKeys::default(),
            palette: DEFAULT_PALETTE
                .iter()
                .map(|color| (*color).into())
                .collect(),
            default_color: DEFAULT_COLOR.into(),
            default_width: DEFAULT_WIDTH,
            fade_seconds: DEFAULT_FADE_SECONDS,
            fade_by_default: false,
            spotlight_style: SpotlightStyle::Focus,
            spotlight_radius: DEFAULT_SPOTLIGHT_RADIUS,
            exit_drawings: ExitDrawings::Hide,
            launch_at_login: false,
            lock_while_drawing: true,
        }
    }
}

impl Settings {
    /// Validates every field. Out-of-range numbers are rejected, never clamped.
    pub fn validate(&self) -> Result<(), String> {
        if self.version != SETTINGS_VERSION {
            return Err(format!("version must be {SETTINGS_VERSION}."));
        }
        let globals = self.shortcuts.parsed()?;
        self.draw_keys.validate(&globals)?;
        if self.palette.len() != PALETTE_SIZE {
            return Err(format!(
                "palette must contain exactly {PALETTE_SIZE} colours."
            ));
        }
        for color in &self.palette {
            check_color("palette", color)?;
        }
        check_color("defaultColor", &self.default_color)?;
        check_range("defaultWidth", self.default_width, WIDTH_RANGE)?;
        check_range("fadeSeconds", self.fade_seconds, FADE_SECONDS_RANGE)?;
        check_range(
            "spotlightRadius",
            self.spotlight_radius,
            SPOTLIGHT_RADIUS_RANGE,
        )
    }
}

/// The global shortcut actions, in a fixed order.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ShortcutAction {
    ToggleDraw,
    ClearAll,
    ToggleSpotlight,
}

impl Shortcuts {
    /// Non-empty accelerators paired with their action.
    pub fn bindings(&self) -> Vec<(ShortcutAction, &str)> {
        [
            (ShortcutAction::ToggleDraw, self.toggle_draw.as_str()),
            (ShortcutAction::ClearAll, self.clear_all.as_str()),
            (
                ShortcutAction::ToggleSpotlight,
                self.toggle_spotlight.as_str(),
            ),
        ]
        .into_iter()
        .filter(|(_, accelerator)| !accelerator.is_empty())
        .collect()
    }

    /// Parses every non-empty accelerator. Two actions may not share a shortcut.
    pub fn parsed(&self) -> Result<Vec<(ShortcutAction, Shortcut)>, String> {
        let mut parsed: Vec<(ShortcutAction, Shortcut)> = Vec::new();
        for (action, accelerator) in self.bindings() {
            let shortcut = Shortcut::from_str(accelerator)
                .map_err(|_| format!("\"{accelerator}\" is not a valid shortcut."))?;
            if parsed
                .iter()
                .any(|(_, existing)| existing.id() == shortcut.id())
            {
                return Err(format!(
                    "\"{accelerator}\" is assigned to more than one action."
                ));
            }
            parsed.push((action, shortcut));
        }
        Ok(parsed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with(update: impl FnOnce(&mut Settings)) -> Settings {
        let mut settings = Settings::default();
        update(&mut settings);
        settings
    }

    #[test]
    fn a_settings_file_from_before_the_lock_option_still_loads() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json.as_object_mut().unwrap().remove("lockWhileDrawing");
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert!(settings.lock_while_drawing);
    }

    #[test]
    fn a_settings_file_without_draw_keys_gets_the_defaults() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json.as_object_mut().unwrap().remove("drawKeys");
        json.as_object_mut().unwrap().remove("lockWhileDrawing");
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(settings.draw_keys, DrawKeys::default());
        assert!(settings.validate().is_ok());
    }

    /// Settings as 0.2.0 stored them: `drawKeys` without `scissors`.
    fn stored_0_2_0(change: impl FnOnce(&mut serde_json::Value)) -> Settings {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        let draw_keys = json["drawKeys"].as_object_mut().unwrap();
        draw_keys.remove("scissors");
        draw_keys.insert("clear".into(), serde_json::json!(["D", "Backspace"]));
        change(&mut json);
        migrate_stored(&mut json);
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(settings.validate(), Ok(()));
        settings
    }

    #[test]
    fn migrates_the_0_2_0_clear_default_to_scissors() {
        let settings = stored_0_2_0(|_| {});
        assert_eq!(settings.draw_keys.clear, keys(&["Backspace"]));
        assert_eq!(settings.draw_keys.scissors, keys(&["D"]));
    }

    #[test]
    fn gives_scissors_d_when_it_is_free() {
        let settings = stored_0_2_0(|json| {
            json["drawKeys"]["clear"] = serde_json::json!(["Delete"]);
            json["defaultWidth"] = serde_json::json!(7);
        });
        assert_eq!(settings.draw_keys.clear, keys(&["Delete"]));
        assert_eq!(settings.draw_keys.scissors, keys(&["D"]));
        assert_eq!(settings.default_width, 7);
    }

    #[test]
    fn leaves_scissors_unbound_when_d_is_taken() {
        let settings = stored_0_2_0(|json| {
            json["drawKeys"]["clear"] = serde_json::json!(["Backspace"]);
            json["drawKeys"]["pen"] = serde_json::json!(["P", "D"]);
        });
        assert_eq!(settings.draw_keys.pen, keys(&["P", "D"]));
        assert!(settings.draw_keys.scissors.is_empty());
        let settings = stored_0_2_0(|json| {
            json["drawKeys"]["clear"] = serde_json::json!(["D"]);
        });
        assert_eq!(settings.draw_keys.clear, keys(&["D"]));
        assert!(settings.draw_keys.scissors.is_empty());
    }

    #[test]
    fn keeps_clear_in_another_order_and_leaves_scissors_unbound() {
        let settings = stored_0_2_0(|json| {
            json["drawKeys"]["clear"] = serde_json::json!(["Backspace", "D"]);
        });
        assert_eq!(settings.draw_keys.clear, keys(&["Backspace", "D"]));
        assert!(settings.draw_keys.scissors.is_empty());
    }

    #[test]
    fn a_global_shortcut_with_d_and_a_modifier_does_not_block_scissors() {
        let settings = stored_0_2_0(|json| {
            json["drawKeys"]["clear"] = serde_json::json!(["Backspace"]);
            json["shortcuts"]["clearAll"] = serde_json::json!("Alt+D");
        });
        assert_eq!(settings.draw_keys.scissors, keys(&["D"]));
    }

    #[test]
    fn leaves_scissors_unbound_when_a_global_shortcut_is_d() {
        let settings = stored_0_2_0(|json| {
            json["drawKeys"]["clear"] = serde_json::json!(["Backspace"]);
            json["shortcuts"]["clearAll"] = serde_json::json!("D");
        });
        assert!(settings.draw_keys.scissors.is_empty());
    }

    #[test]
    fn migration_keeps_current_and_0_1_0_files_as_they_are() {
        let mut json = serde_json::to_value(with(|s| s.draw_keys.scissors.clear())).unwrap();
        let before = json.clone();
        migrate_stored(&mut json);
        assert_eq!(json, before);
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json.as_object_mut().unwrap().remove("drawKeys");
        let before = json.clone();
        migrate_stored(&mut json);
        assert_eq!(json, before);
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(settings.draw_keys, DrawKeys::default());
    }

    /// Settings as 0.3.0 stored them: `drawKeys` without `select`.
    fn stored_0_3_0(change: impl FnOnce(&mut serde_json::Value)) -> Settings {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["drawKeys"].as_object_mut().unwrap().remove("select");
        change(&mut json);
        migrate_stored(&mut json);
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(settings.validate(), Ok(()));
        settings
    }

    #[test]
    fn gives_select_v_when_it_is_free() {
        let settings = stored_0_3_0(|json| json["fadeSeconds"] = serde_json::json!(8));
        assert_eq!(settings.draw_keys.select, keys(&["V"]));
        assert_eq!(settings.fade_seconds, 8);
        let mut rest = settings.draw_keys.clone();
        rest.select = DrawKeys::default().select;
        assert_eq!(rest, DrawKeys::default());
    }

    #[test]
    fn leaves_select_unbound_when_v_is_taken() {
        let settings = stored_0_3_0(|json| json["drawKeys"]["pen"] = serde_json::json!(["P", "V"]));
        assert_eq!(settings.draw_keys.pen, keys(&["P", "V"]));
        assert!(settings.draw_keys.select.is_empty());
        let settings = stored_0_3_0(|json| json["shortcuts"]["clearAll"] = serde_json::json!("V"));
        assert!(settings.draw_keys.select.is_empty());
        // V with a modifier is another key.
        let settings = stored_0_3_0(|json| {
            json["drawKeys"]["rect"] = serde_json::json!(["Alt+V"]);
            json["shortcuts"]["clearAll"] = serde_json::json!("Alt+Shift+V");
        });
        assert_eq!(settings.draw_keys.select, keys(&["V"]));
    }

    #[test]
    fn a_0_2_0_file_gets_both_scissors_and_select() {
        let settings = stored_0_2_0(|json| {
            json["drawKeys"].as_object_mut().unwrap().remove("select");
        });
        assert_eq!(settings.draw_keys.scissors, keys(&["D"]));
        assert_eq!(settings.draw_keys.select, keys(&["V"]));
        assert_eq!(settings.draw_keys.clear, keys(&["Backspace"]));
    }

    #[test]
    fn drops_keys_reserved_since_0_3_0_and_keeps_the_rest() {
        let settings = stored_0_3_0(|json| {
            json["drawKeys"]["pen"] = serde_json::json!(["P", "CmdOrCtrl+V"]);
            json["drawKeys"]["thinner"] = serde_json::json!(["Left", "BracketLeft"]);
            json["drawKeys"]["thicker"] = serde_json::json!(["Shift+Right"]);
            json["drawKeys"]["rect"] = serde_json::json!(["Ctrl+A", "CmdOrCtrl+Shift+A"]);
            json["drawKeys"]["fade"] = serde_json::json!(["Super+C", "Alt+Up"]);
            json["defaultWidth"] = serde_json::json!(9);
        });
        assert_eq!(settings.draw_keys.pen, keys(&["P"]));
        assert_eq!(settings.draw_keys.thinner, keys(&["BracketLeft"]));
        assert!(settings.draw_keys.thicker.is_empty());
        assert_eq!(settings.draw_keys.rect, keys(&["CmdOrCtrl+Shift+A"]));
        assert_eq!(settings.draw_keys.fade, keys(&["Alt+Up"]));
        assert_eq!(settings.default_width, 9);
    }

    #[test]
    fn a_dropped_v_shortcut_frees_v_for_select() {
        // CmdOrCtrl+V is not V, so select still gets V; the paste key goes.
        let settings = stored_0_3_0(|json| {
            json["drawKeys"]["board"] = serde_json::json!(["CmdOrCtrl+V", "B"]);
        });
        assert_eq!(settings.draw_keys.board, keys(&["B"]));
        assert_eq!(settings.draw_keys.select, keys(&["V"]));
    }

    #[test]
    fn migration_leaves_older_reserved_keys_for_validation() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["drawKeys"]["pen"] = serde_json::json!(["Escape"]);
        migrate_stored(&mut json);
        assert_eq!(json["drawKeys"]["pen"], serde_json::json!(["Escape"]));
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert!(settings.validate().is_err());
    }

    #[test]
    fn requires_select_outside_a_stored_file() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["drawKeys"].as_object_mut().unwrap().remove("select");
        assert!(serde_json::from_value::<Settings>(json).is_err());
    }

    #[test]
    fn requires_exit_drawings_outside_a_stored_file() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json.as_object_mut().unwrap().remove("exitDrawings");
        assert!(serde_json::from_value::<Settings>(json).is_err());
    }

    #[test]
    fn requires_scissors_outside_a_stored_file() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["drawKeys"].as_object_mut().unwrap().remove("scissors");
        assert!(serde_json::from_value::<Settings>(json).is_err());
    }

    /// A stored file the way an older version wrote it: `clearOnExit` instead
    /// of `exitDrawings`, then `change` for the version's other differences.
    fn stored_legacy(
        clear_on_exit: serde_json::Value,
        change: impl FnOnce(&mut serde_json::Map<String, serde_json::Value>),
    ) -> Result<Settings, serde_json::Error> {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        let object = json.as_object_mut().unwrap();
        object.remove("exitDrawings");
        object.insert("clearOnExit".into(), clear_on_exit);
        change(object);
        migrate_stored(&mut json);
        serde_json::from_value(json)
    }

    #[test]
    fn clear_on_exit_true_becomes_hide_and_false_becomes_keep() {
        let hide = stored_legacy(serde_json::json!(true), |_| {}).unwrap();
        assert_eq!(hide.exit_drawings, ExitDrawings::Hide);
        let keep = stored_legacy(serde_json::json!(false), |_| {}).unwrap();
        assert_eq!(keep.exit_drawings, ExitDrawings::Keep);
    }

    #[test]
    fn migrates_0_1_0_and_0_2_0_files_as_well() {
        // 0.1.0: no drawKeys and no lockWhileDrawing.
        let v010 = stored_legacy(serde_json::json!(false), |object| {
            object.remove("drawKeys");
            object.remove("lockWhileDrawing");
        })
        .unwrap();
        assert_eq!(v010.exit_drawings, ExitDrawings::Keep);
        assert_eq!(v010.draw_keys, DrawKeys::default());
        assert_eq!(v010.validate(), Ok(()));
        // 0.2.0: drawKeys without scissors, clear still D and Backspace.
        let v020 = stored_legacy(serde_json::json!(true), |object| {
            let draw_keys = object["drawKeys"].as_object_mut().unwrap();
            draw_keys.remove("scissors");
            draw_keys.insert("clear".into(), serde_json::json!(["D", "Backspace"]));
        })
        .unwrap();
        assert_eq!(v020.exit_drawings, ExitDrawings::Hide);
        assert_eq!(v020.draw_keys.scissors, keys(&["D"]));
        assert_eq!(v020.validate(), Ok(()));
    }

    #[test]
    fn a_file_without_either_field_gets_hide() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json.as_object_mut().unwrap().remove("exitDrawings");
        migrate_stored(&mut json);
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(settings.exit_drawings, ExitDrawings::Hide);
    }

    #[test]
    fn an_existing_exit_drawings_wins_over_a_leftover_clear_on_exit() {
        let mut json =
            serde_json::to_value(with(|s| s.exit_drawings = ExitDrawings::Clear)).unwrap();
        json["clearOnExit"] = serde_json::json!(false);
        migrate_stored(&mut json);
        let settings: Settings = serde_json::from_value(json).unwrap();
        assert_eq!(settings.exit_drawings, ExitDrawings::Clear);
    }

    #[test]
    fn rejects_clear_on_exit_outside_a_stored_file_and_odd_values() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["clearOnExit"] = serde_json::json!(true);
        assert!(serde_json::from_value::<Settings>(json).is_err());
        assert!(stored_legacy(serde_json::json!("yes"), |_| {}).is_err());
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["exitDrawings"] = serde_json::json!("fade");
        assert!(serde_json::from_value::<Settings>(json).is_err());
    }

    #[test]
    fn exit_drawings_is_written_in_lower_case() {
        let json = serde_json::to_value(Settings::default()).unwrap();
        assert_eq!(json["exitDrawings"], "hide");
        assert!(json.get("clearOnExit").is_none());
        let keep = serde_json::to_value(with(|s| s.exit_drawings = ExitDrawings::Keep)).unwrap();
        assert_eq!(keep["exitDrawings"], "keep");
    }

    #[test]
    fn default_draw_keys_match_the_contract() {
        let json = serde_json::to_value(Settings::default()).unwrap();
        assert_eq!(json["drawKeys"]["pen"], serde_json::json!(["P"]));
        assert_eq!(
            json["drawKeys"]["thinner"],
            serde_json::json!(["BracketLeft"])
        );
        assert_eq!(json["drawKeys"]["clear"], serde_json::json!(["Backspace"]));
        assert_eq!(json["drawKeys"]["scissors"], serde_json::json!(["D"]));
        assert_eq!(json["drawKeys"]["select"], serde_json::json!(["V"]));
    }

    #[test]
    fn draw_keys_allow_none_two_and_modifier_combos() {
        let settings = with(|s| {
            s.draw_keys.pen = vec!["Alt+P".into(), "Shift+P".into()];
            s.draw_keys.rect = vec!["CmdOrCtrl+K".into()];
            s.draw_keys.fade = Vec::new();
            s.draw_keys.eraser = vec!["9".into()];
        });
        assert_eq!(settings.validate(), Ok(()));
    }

    #[test]
    fn rejects_more_than_two_draw_keys() {
        let settings = with(|s| s.draw_keys.pen = keys(&["P", "Q", "W"]));
        assert!(settings.validate().is_err());
    }

    #[test]
    fn rejects_reserved_draw_keys() {
        for key in [
            "Escape",
            "Shift+Escape",
            "Space",
            "Alt+Space",
            "1",
            "8",
            "Shift+3",
            "CmdOrCtrl+Z",
            "CmdOrCtrl+Shift+Z",
            "Ctrl+Z",
            "Ctrl+Shift+Z",
            "Super+Z",
            "CmdOrCtrl+C",
            "CmdOrCtrl+X",
            "CmdOrCtrl+V",
            "CmdOrCtrl+A",
            "Ctrl+C",
            "Super+V",
            "Up",
            "Down",
            "Left",
            "Right",
            "Shift+Left",
        ] {
            let settings = with(|s| s.draw_keys.pen = keys(&[key]));
            assert!(settings.validate().is_err(), "{key} should be reserved");
        }
        for key in [
            "Z",
            "Shift+Z",
            "Alt+Z",
            "CmdOrCtrl+Alt+Z",
            "9",
            "Alt+1",
            "C",
            "CmdOrCtrl+Shift+C",
            "CmdOrCtrl+Alt+V",
            "Alt+Left",
            "CmdOrCtrl+Up",
        ] {
            let settings = with(|s| s.draw_keys.pen = keys(&[key]));
            assert_eq!(settings.validate(), Ok(()), "{key} should be allowed");
        }
    }

    #[test]
    fn rejects_invalid_or_empty_draw_keys() {
        assert!(with(|s| s.draw_keys.pen = keys(&["Nope"]))
            .validate()
            .is_err());
        assert!(with(|s| s.draw_keys.pen = keys(&[""])).validate().is_err());
    }

    #[test]
    fn rejects_draw_keys_not_in_canonical_form() {
        for key in [
            "p",
            "KeyP",
            "Digit1",
            "Shift+Alt+P",
            "Cmd+K",
            "Command+K",
            "Option+P",
            "Control+P",
            "Alt+Alt+P",
            "Esc",
            "[",
            "bracketleft",
            "F0",
            "F25",
            "F01",
            "Alt+",
            "+P",
            "Alt+Shift",
        ] {
            let settings = with(|s| s.draw_keys.pen = keys(&[key]));
            assert!(settings.validate().is_err(), "{key} should be rejected");
        }
        for key in [
            "CmdOrCtrl+Ctrl+Super+Alt+Shift+P",
            "F1",
            "F24",
            "Alt+BracketLeft",
            "Shift+Slash",
            "0",
            "Enter",
        ] {
            let settings = with(|s| s.draw_keys.pen = keys(&[key]));
            assert_eq!(settings.validate(), Ok(()), "{key} should be accepted");
        }
    }

    #[test]
    fn rejects_duplicate_draw_keys() {
        assert!(with(|s| s.draw_keys.pen = keys(&["Q", "Q"]))
            .validate()
            .is_err());
        assert!(with(|s| s.draw_keys.pen = keys(&["H"])).validate().is_err());
        assert!(with(|s| {
            s.draw_keys.pen = keys(&["Alt+Shift+P"]);
            s.draw_keys.rect = keys(&["Shift+Alt+P"]);
        })
        .validate()
        .is_err());
    }

    #[test]
    fn rejects_draw_keys_that_are_global_shortcuts() {
        let settings = with(|s| s.draw_keys.pen = keys(&[DEFAULT_CLEAR_ALL]));
        assert!(settings.validate().is_err());
        let settings = with(|s| {
            s.draw_keys.pen = keys(&[DEFAULT_CLEAR_ALL]);
            s.shortcuts.clear_all = String::new();
        });
        assert_eq!(settings.validate(), Ok(()));
    }

    #[test]
    fn rejects_unknown_or_missing_draw_actions() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["drawKeys"]["laser"] = serde_json::json!(["X"]);
        assert!(serde_json::from_value::<Settings>(json).is_err());
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["drawKeys"].as_object_mut().unwrap().remove("pen");
        assert!(serde_json::from_value::<Settings>(json).is_err());
    }

    #[test]
    fn defaults_match_the_contract_and_are_valid() {
        let settings = Settings::default();
        assert!(settings.validate().is_ok());
        let json = serde_json::to_value(&settings).unwrap();
        assert_eq!(json["shortcuts"]["toggleDraw"], DEFAULT_TOGGLE_DRAW);
        assert_eq!(json["palette"][7], "#1c1c1e");
        assert_eq!(json["spotlightStyle"], "focus");
        assert_eq!(json["fadeSeconds"], 5);
        assert_eq!(json["spotlightRadius"], 60);
        assert_eq!(json["version"], 1);
    }

    #[test]
    fn round_trips_through_camel_case_json() {
        let settings = Settings::default();
        let text = serde_json::to_string(&settings).unwrap();
        assert_eq!(serde_json::from_str::<Settings>(&text).unwrap(), settings);
    }

    #[test]
    fn rejects_out_of_range_numbers_instead_of_clamping() {
        let cases = [
            with(|s| s.default_width = 0),
            with(|s| s.default_width = 41),
            with(|s| s.fade_seconds = 0),
            with(|s| s.fade_seconds = 61),
            with(|s| s.spotlight_radius = 19),
            with(|s| s.spotlight_radius = 301),
            with(|s| s.version = 2),
        ];
        for settings in cases {
            assert!(settings.validate().is_err(), "{settings:?}");
        }
        assert!(with(|s| s.spotlight_radius = 300).validate().is_ok());
        assert!(with(|s| s.fade_seconds = 60).validate().is_ok());
    }

    #[test]
    fn rejects_bad_palette_and_colours() {
        assert!(with(|s| s.palette.truncate(7)).validate().is_err());
        assert!(with(|s| s.palette.push("#000000".into()))
            .validate()
            .is_err());
        assert!(with(|s| s.palette[3] = "green".into()).validate().is_err());
        assert!(with(|s| s.default_color = "#12345".into())
            .validate()
            .is_err());
    }

    #[test]
    fn empty_shortcuts_are_allowed_and_skipped() {
        let settings = with(|s| {
            s.shortcuts.clear_all = String::new();
            s.shortcuts.toggle_spotlight = String::new();
        });
        assert!(settings.validate().is_ok());
        let bindings = settings.shortcuts.parsed().unwrap();
        assert_eq!(bindings.len(), 1);
        assert_eq!(bindings[0].0, ShortcutAction::ToggleDraw);
    }

    #[test]
    fn rejects_invalid_and_duplicate_shortcuts() {
        assert!(with(|s| s.shortcuts.toggle_draw = "Alt+Nope".into())
            .validate()
            .is_err());
        assert!(with(|s| {
            s.shortcuts.toggle_draw = "Alt+Shift+D".into();
            s.shortcuts.clear_all = "Shift+Alt+D".into();
        })
        .validate()
        .is_err());
    }

    #[test]
    fn rejects_unknown_or_missing_fields() {
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json["extra"] = serde_json::json!(true);
        assert!(serde_json::from_value::<Settings>(json).is_err());
        let mut json = serde_json::to_value(Settings::default()).unwrap();
        json.as_object_mut().unwrap().remove("palette");
        assert!(serde_json::from_value::<Settings>(json).is_err());
    }
}
