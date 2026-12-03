//! Session transitions and their window side effects.
//!
//! Everything here waits on the main thread, so it must run on an async task,
//! never directly inside a main-thread callback. `dispatch` does that for the
//! tray and global shortcuts.

use std::future::Future;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};

use crate::platform::{LockConfig, LockOutcome};
use crate::settings::{ExitDrawings, ShortcutAction};
use crate::shortcuts::ShortcutRegistry;
use crate::{
    cursor::CursorTracker,
    error::{IpcError, IpcResult, INVALID_ARGUMENT, INVALID_SESSION},
    overlay, platform,
    session::{Session, SessionPatch},
    state::AppState,
    tray,
};

pub const SESSION_CHANGED: &str = "session-changed";
pub const SETTINGS_CHANGED: &str = "settings-changed";
pub const OVERLAY_COMMAND: &str = "overlay-command";

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum OverlayCommand {
    /// Clear this screen. Every overlay gets the same `id`, so undoing or
    /// redoing the clear on one screen does it on every screen.
    Clear { id: u64 },
    /// Undo the clear `id` here, unless this screen changed since.
    #[serde(rename = "undo-clear")]
    UndoClear { id: u64 },
    /// Redo the clear `id` here, unless this screen changed since.
    #[serde(rename = "redo-clear")]
    RedoClear { id: u64 },
    /// The keyboard lock needs the Accessibility permission.
    #[serde(rename = "lock-permission")]
    LockPermission,
    /// The keyboard lock could not be started.
    #[serde(rename = "lock-failed")]
    LockFailed,
}

/// Which way a shared clear moves through the overlays' undo history.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum ClearStep {
    Undo,
    Redo,
}

/// What to do with the app that was frontmost before draw mode.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum FocusReturn {
    Restore,
    /// Another of our windows is about to take focus.
    Keep,
}

/// Runs `task` on the async runtime and logs a failure.
pub fn dispatch<F>(context: &'static str, task: F)
where
    F: Future<Output = IpcResult<()>> + Send + 'static,
{
    tauri::async_runtime::spawn(async move {
        if let Err(error) = task.await {
            log::error!("{context} failed: {error}");
        }
    });
}

pub async fn update_session(app: &AppHandle, patch: SessionPatch) -> IpcResult<Session> {
    update_session_with(app, move |_| patch, FocusReturn::Restore).await
}

/// Applies the patch built from the current session, under the transition lock
/// so toggles from the tray, shortcuts and UI never interleave.
pub async fn update_session_with(
    app: &AppHandle,
    build: impl FnOnce(&Session) -> SessionPatch,
    focus: FocusReturn,
) -> IpcResult<Session> {
    let state = app.state::<AppState>();
    let _transition = state.transitions.lock().await;
    let previous = state.session();
    let next = previous
        .apply(&build(&previous))
        .map_err(|reason| IpcError::new(INVALID_SESSION, reason))?;
    apply_effects(app, &previous, &next, focus)?;
    state.set_session(next.clone());
    publish_session(app, &next);
    Ok(next)
}

pub async fn toggle_draw(app: AppHandle) -> IpcResult<()> {
    let build = |session: &Session| SessionPatch::active(!session.active);
    let result = update_session_with(&app, build, FocusReturn::Restore).await;
    if result.is_err() {
        tray::resync(&app);
    }
    result.map(drop)
}

pub async fn toggle_spotlight(app: AppHandle) -> IpcResult<()> {
    let build = |session: &Session| SessionPatch::spotlight(!session.spotlight);
    let result = update_session_with(&app, build, FocusReturn::Restore).await;
    if result.is_err() {
        tray::resync(&app);
    }
    result.map(drop)
}

pub async fn clear_all(app: AppHandle) -> IpcResult<()> {
    let state = app.state::<AppState>();
    let _transition = state.transitions.lock().await;
    send_clear(&app);
    Ok(())
}

/// Undoes or redoes the clear `id` on every overlay. Each overlay applies it
/// only when that clear is still its latest change.
pub async fn step_shared_clear(app: &AppHandle, id: u64, step: ClearStep) -> IpcResult<()> {
    let state = app.state::<AppState>();
    if !state.clear_was_sent(id) {
        return Err(IpcError::new(
            INVALID_ARGUMENT,
            "No clear with this id was sent.",
        ));
    }
    let _transition = state.transitions.lock().await;
    let command = match step {
        ClearStep::Undo => OverlayCommand::UndoClear { id },
        ClearStep::Redo => OverlayCommand::RedoClear { id },
    };
    send_to_overlays(app, command);
    Ok(())
}

fn apply_effects(
    app: &AppHandle,
    previous: &Session,
    next: &Session,
    focus: FocusReturn,
) -> IpcResult<()> {
    if next.active && !previous.active {
        activate(app)?;
    } else if previous.active && !next.active {
        deactivate(app, focus);
    }
    let needs_passive_overlays =
        next.spotlight && !next.active && (previous.active || !previous.spotlight);
    if needs_passive_overlays {
        match show_for_spotlight(app) {
            // Draw mode is already off at this point, so finish the change.
            Err(error) if previous.active => {
                log::error!("The spotlight overlays could not be shown: {error}");
            }
            Err(error) => return Err(error),
            Ok(()) => {}
        }
    }
    app.state::<CursorTracker>()
        .set_enabled(app, next.spotlight);
    Ok(())
}

fn activate(app: &AppHandle) -> IpcResult<()> {
    let state = app.state::<AppState>();
    state.remember_focus(platform::capture_focus());
    let shown = overlay::ensure_overlays(app).and_then(|layout| {
        let target = overlay::overlay_under_cursor(app, &layout);
        overlay::show_interactive(app, target.as_deref())
    });
    if let Err(error) = shown {
        deactivate(app, FocusReturn::Restore);
        return Err(error);
    }
    if state.settings().lock_while_drawing {
        lock_interaction(app);
    }
    Ok(())
}

/// Best effort: each step logs its own failure so the rest still runs.
fn deactivate(app: &AppHandle, focus: FocusReturn) {
    let state = app.state::<AppState>();
    platform::set_interaction_lock(app, None, |_| {});
    if let Err(error) = overlay::make_click_through(app) {
        log::error!("Leaving draw mode left an overlay taking input: {error}");
    }
    // The overlays stay on screen, click-through. With `Hide` each one keeps
    // its drawing and only stops showing the ink.
    if state.settings().exit_drawings == ExitDrawings::Clear {
        send_clear(app);
    }
    let previous = state.take_focus();
    if let (Some(previous), FocusReturn::Restore) = (previous, focus) {
        platform::restore_focus(app, previous);
    }
}

/// Marks that macOS has shown its Accessibility dialog once, so later
/// launches do not interrupt draw mode for it again.
const LOCK_PROMPT_MARKER: &str = "accessibility-prompted";
/// Overlays created for this activation need a moment before they listen.
const NOTICE_DELAY: Duration = Duration::from_millis(700);
/// The permission notice is shown once per launch, not on every activation.
static PERMISSION_NOTICE_SHOWN: AtomicBool = AtomicBool::new(false);

fn lock_prompt_marker(app: &AppHandle) -> Option<PathBuf> {
    let state = app.state::<AppState>();
    Some(state.settings_path.parent()?.join(LOCK_PROMPT_MARKER))
}

/// The settings folder may not exist yet when nothing has been saved.
fn remember_prompt(marker: PathBuf) -> std::io::Result<()> {
    if let Some(folder) = marker.parent() {
        std::fs::create_dir_all(folder)?;
    }
    std::fs::write(marker, b"")
}

fn leave_draw_mode(app: AppHandle, focus: FocusReturn) {
    dispatch("Leaving draw mode", async move {
        let build = |_: &Session| SessionPatch::active(false);
        let result = update_session_with(&app, build, focus).await;
        if result.is_err() {
            tray::resync(&app);
        }
        result.map(drop)
    });
}

/// Holds the keyboard for draw mode. When that is not possible the overlays
/// say so, because the user asked for a lock that is not in force.
fn lock_interaction(app: &AppHandle) {
    let marker = lock_prompt_marker(app);
    let exit_app = app.clone();
    let config = LockConfig {
        exit_shortcut: app
            .state::<ShortcutRegistry>()
            .wanted_for(ShortcutAction::ToggleDraw),
        on_exit: Arc::new(move || leave_draw_mode(exit_app.clone(), FocusReturn::Restore)),
        may_prompt: marker.as_ref().is_some_and(|path| !path.exists()),
    };
    let notify = app.clone();
    platform::set_interaction_lock(app, Some(config), move |outcome| match outcome {
        LockOutcome::Changed => {}
        // macOS is showing its permission dialog underneath the overlay,
        // which would take every click. Step out of draw mode so the dialog
        // can be answered. This happens once; afterwards a notice is shown.
        LockOutcome::PermissionPrompted => {
            log::info!("Leaving draw mode so the Accessibility dialog can be used.");
            if let Some(Err(error)) = marker.map(remember_prompt) {
                log::warn!("The permission prompt could not be remembered: {error}");
            }
            leave_draw_mode(notify, FocusReturn::Keep);
        }
        LockOutcome::NeedsPermission => {
            log::warn!("The keyboard lock needs the Accessibility permission.");
            if !PERMISSION_NOTICE_SHOWN.swap(true, Ordering::SeqCst) {
                send_notice(notify, OverlayCommand::LockPermission);
            }
        }
        LockOutcome::Failed => {
            log::error!("The keyboard lock could not be started.");
            send_notice(notify, OverlayCommand::LockFailed);
        }
    });
}

fn send_notice(app: AppHandle, command: OverlayCommand) {
    let spawned = std::thread::Builder::new()
        .name("lock-notice".into())
        .spawn(move || {
            std::thread::sleep(NOTICE_DELAY);
            for window in overlay::overlay_windows(&app) {
                if let Err(error) = app.emit_to(window.label(), OVERLAY_COMMAND, command) {
                    log::error!(
                        "The lock notice could not reach {}: {error}",
                        window.label()
                    );
                }
            }
        });
    if let Err(error) = spawned {
        log::error!("The lock notice could not be sent: {error}");
    }
}

fn show_for_spotlight(app: &AppHandle) -> IpcResult<()> {
    overlay::ensure_overlays(app)?;
    overlay::show_passive(app)
}

/// Tells every overlay to clear, as one clear that undoes on every screen.
fn send_clear(app: &AppHandle) {
    let id = app.state::<AppState>().next_clear_id();
    send_to_overlays(app, OverlayCommand::Clear { id });
}

fn send_to_overlays(app: &AppHandle, command: OverlayCommand) {
    for window in overlay::overlay_windows(app) {
        if let Err(error) = app.emit_to(window.label(), OVERLAY_COMMAND, command) {
            log::error!(
                "The overlay command could not reach {}: {error}",
                window.label()
            );
        }
    }
}

fn publish_session(app: &AppHandle, session: &Session) {
    if let Err(error) = app.emit(SESSION_CHANGED, session) {
        log::error!("The session change could not be broadcast: {error}");
    }
    tray::sync(app, session);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlay_command_matches_the_contract() {
        let json = serde_json::to_value(OverlayCommand::Clear { id: 3 }).unwrap();
        assert_eq!(json, serde_json::json!({"type": "clear", "id": 3}));
        let json = serde_json::to_value(OverlayCommand::UndoClear { id: 3 }).unwrap();
        assert_eq!(json, serde_json::json!({"type": "undo-clear", "id": 3}));
        let json = serde_json::to_value(OverlayCommand::RedoClear { id: 3 }).unwrap();
        assert_eq!(json, serde_json::json!({"type": "redo-clear", "id": 3}));
        let json = serde_json::to_value(OverlayCommand::LockPermission).unwrap();
        assert_eq!(json, serde_json::json!({"type": "lock-permission"}));
        let json = serde_json::to_value(OverlayCommand::LockFailed).unwrap();
        assert_eq!(json, serde_json::json!({"type": "lock-failed"}));
    }

    #[test]
    fn clear_steps_read_the_contract_names() {
        let step: ClearStep = serde_json::from_value(serde_json::json!("undo")).unwrap();
        assert_eq!(step, ClearStep::Undo);
        let step: ClearStep = serde_json::from_value(serde_json::json!("redo")).unwrap();
        assert_eq!(step, ClearStep::Redo);
        assert!(serde_json::from_value::<ClearStep>(serde_json::json!("again")).is_err());
    }
}
