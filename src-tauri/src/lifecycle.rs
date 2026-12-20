//! Application lifecycle hooks and window-event logging.

use tauri::{App, Manager, Runtime, Window, WindowEvent};

use crate::logging;

/// Classified window events that are recorded in the app log.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WindowEventKind {
    CloseRequested,
    Destroyed,
    Focused(bool),
    Resized { width: u32, height: u32 },
}

impl WindowEventKind {
    /// Event name written to the log.
    pub fn event(self) -> &'static str {
        match self {
            Self::CloseRequested => "window.close_requested",
            Self::Destroyed => "window.destroyed",
            Self::Focused(_) => "window.focused",
            Self::Resized { .. } => "window.resized",
        }
    }

    /// Log level appropriate for the event.
    pub fn level(self) -> &'static str {
        match self {
            Self::CloseRequested | Self::Destroyed => "info",
            Self::Focused(_) | Self::Resized { .. } => "debug",
        }
    }

    /// Builds a content-free message describing the event.
    pub fn message(self, window_label: &str) -> String {
        let label = sanitize_label(window_label);
        match self {
            Self::CloseRequested | Self::Destroyed => format!("window={label}"),
            Self::Focused(focused) => format!("window={label} focused={focused}"),
            Self::Resized { width, height } => {
                format!("window={label} width={width} height={height}")
            }
        }
    }
}

/// Classifies a Tauri window event into a loggable kind.
pub fn classify_window_event(event: &WindowEvent) -> Option<WindowEventKind> {
    match event {
        WindowEvent::CloseRequested { .. } => Some(WindowEventKind::CloseRequested),
        WindowEvent::Destroyed => Some(WindowEventKind::Destroyed),
        WindowEvent::Focused(focused) => Some(WindowEventKind::Focused(*focused)),
        WindowEvent::Resized(size) => Some(WindowEventKind::Resized {
            width: size.width,
            height: size.height,
        }),
        _ => None,
    }
}

/// Logs `app.ready` once the main window has been created during setup.
pub fn on_setup<R: Runtime>(app: &mut App<R>) -> Result<(), Box<dyn std::error::Error>> {
    let window_count = app.webview_windows().len();
    logging::log_event(
        "info",
        "app.ready",
        &format!("main window ready; windows={window_count}"),
    );
    Ok(())
}

/// Logs lifecycle-relevant window events without panicking.
pub fn on_window_event<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    let Some(kind) = classify_window_event(event) else {
        return;
    };
    let message = kind.message(window.label());
    logging::log_event(kind.level(), kind.event(), &message);
}

fn sanitize_label(label: &str) -> String {
    let redacted = logging::redact(label);
    let filtered: String = redacted
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-') {
                ch
            } else {
                '_'
            }
        })
        .take(32)
        .collect();
    if filtered.is_empty() {
        "window".to_string()
    } else {
        filtered
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_names_and_levels() {
        let close = WindowEventKind::CloseRequested;
        assert_eq!(close.event(), "window.close_requested");
        assert_eq!(close.level(), "info");
        let destroyed = WindowEventKind::Destroyed;
        assert_eq!(destroyed.event(), "window.destroyed");
        assert_eq!(destroyed.level(), "info");
        let focused = WindowEventKind::Focused(true);
        assert_eq!(focused.event(), "window.focused");
        assert_eq!(focused.level(), "debug");
        let resized = WindowEventKind::Resized {
            width: 1200,
            height: 820,
        };
        assert_eq!(resized.event(), "window.resized");
        assert_eq!(resized.level(), "debug");
    }

    #[test]
    fn event_messages_are_content_free() {
        assert_eq!(
            WindowEventKind::CloseRequested.message("main"),
            "window=main"
        );
        let destroyed = WindowEventKind::Destroyed.message("main");
        assert_eq!(destroyed, "window=main");
        assert_eq!(
            WindowEventKind::Focused(true).message("main"),
            "window=main focused=true"
        );
        assert_eq!(
            WindowEventKind::Focused(false).message("main"),
            "window=main focused=false"
        );
        let resized = WindowEventKind::Resized {
            width: 640,
            height: 560,
        };
        let resized_message = resized.message("main");
        assert_eq!(resized_message, "window=main width=640 height=560");
    }

    #[test]
    fn labels_are_sanitized_and_redacted() {
        let control = WindowEventKind::Destroyed.message("main\nwindow\t1");
        assert_eq!(control, "window=main_window_1");
        assert_eq!(WindowEventKind::Destroyed.message(""), "window=window");
        let secret = WindowEventKind::Destroyed.message("sk-secret123456");
        assert!(!secret.contains("sk-secret"));
        assert!(!secret.contains("123456"));
    }

    #[test]
    fn classifies_tauri_window_events() {
        assert_eq!(
            classify_window_event(&WindowEvent::Destroyed),
            Some(WindowEventKind::Destroyed)
        );
        assert_eq!(
            classify_window_event(&WindowEvent::Focused(true)),
            Some(WindowEventKind::Focused(true))
        );
        assert_eq!(
            classify_window_event(&WindowEvent::Focused(false)),
            Some(WindowEventKind::Focused(false))
        );
        let resized = WindowEvent::Resized(tauri::PhysicalSize::new(800, 600));
        let resized_kind = WindowEventKind::Resized {
            width: 800,
            height: 600,
        };
        assert_eq!(classify_window_event(&resized), Some(resized_kind));
        let moved = WindowEvent::Moved(tauri::PhysicalPosition::new(10, 20));
        assert_eq!(classify_window_event(&moved), None);
    }
}
