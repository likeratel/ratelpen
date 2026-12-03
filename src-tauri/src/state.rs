//! Shared application state.
//!
//! Locking rules:
//! - The `std` mutexes guard plain data and are held only for a copy or an
//!   assignment, never across a window, tray or shortcut call. Main-thread
//!   handlers may take them without risking a deadlock.
//! - `transitions` and `saving` are async mutexes that serialize multi-step
//!   changes (window side effects, shortcut re-registration). They are only
//!   taken from async tasks, never on the main thread, because those steps
//!   wait for the main thread.

use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex, MutexGuard,
    },
};

use tauri::async_runtime::Mutex as AsyncMutex;

use crate::{
    geometry::MonitorFrame, platform::PreviousFocus, session::Session, settings::Settings,
};

/// Overlay labels and the monitor each one covers, in monitor order.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct OverlayLayout {
    pub overlays: Vec<(String, MonitorFrame)>,
    pub primary_scale: f64,
}

pub struct AppState {
    pub settings_path: PathBuf,
    settings: Mutex<Settings>,
    session: Mutex<Session>,
    /// The id of the last clear sent to every overlay; 0 before the first.
    last_clear: AtomicU64,
    layout: Mutex<OverlayLayout>,
    previous_focus: Mutex<Option<PreviousFocus>>,
    pub transitions: AsyncMutex<()>,
    pub saving: AsyncMutex<()>,
    pub capturing: AsyncMutex<()>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| {
        log::error!("Recovering state after a panic while it was locked.");
        poisoned.into_inner()
    })
}

impl AppState {
    pub fn new(settings_path: PathBuf, settings: Settings) -> Self {
        let session = Session::from_settings(&settings);
        Self {
            settings_path,
            settings: Mutex::new(settings),
            session: Mutex::new(session),
            last_clear: AtomicU64::new(0),
            layout: Mutex::new(OverlayLayout::default()),
            previous_focus: Mutex::new(None),
            transitions: AsyncMutex::new(()),
            saving: AsyncMutex::new(()),
            capturing: AsyncMutex::new(()),
        }
    }

    pub fn settings(&self) -> Settings {
        lock(&self.settings).clone()
    }

    pub fn set_settings(&self, settings: Settings) {
        *lock(&self.settings) = settings;
    }

    pub fn session(&self) -> Session {
        lock(&self.session).clone()
    }

    pub fn set_session(&self, session: Session) {
        *lock(&self.session) = session;
    }

    /// A fresh id for a clear sent to every overlay, so its undo and redo
    /// can reach every overlay too.
    pub fn next_clear_id(&self) -> u64 {
        self.last_clear.fetch_add(1, Ordering::SeqCst) + 1
    }

    /// Whether `id` names a clear this core has sent.
    pub fn clear_was_sent(&self, id: u64) -> bool {
        id >= 1 && id <= self.last_clear.load(Ordering::SeqCst)
    }

    pub fn layout(&self) -> OverlayLayout {
        lock(&self.layout).clone()
    }

    pub fn set_layout(&self, layout: OverlayLayout) {
        *lock(&self.layout) = layout;
    }

    pub fn remember_focus(&self, focus: Option<PreviousFocus>) {
        *lock(&self.previous_focus) = focus;
    }

    pub fn take_focus(&self) -> Option<PreviousFocus> {
        lock(&self.previous_focus).take()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clear_ids_are_fresh_and_only_sent_ones_are_known() {
        let state = AppState::new(PathBuf::from("settings.json"), Settings::default());
        assert!(!state.clear_was_sent(0));
        assert!(!state.clear_was_sent(1));
        assert_eq!(state.next_clear_id(), 1);
        assert_eq!(state.next_clear_id(), 2);
        assert!(state.clear_was_sent(1));
        assert!(state.clear_was_sent(2));
        assert!(!state.clear_was_sent(3));
        assert!(!state.clear_was_sent(0));
    }
}
