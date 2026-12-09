//! The one error type that commands hand back to the window.
//!
//! The window only ever receives the message text, exactly as before, so nothing on the
//! frontend has to change. The kind decides how the error is logged.

use serde::{Serialize, Serializer};
use std::fmt;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    /// The caller asked for something that does not make sense.
    Invalid,
    /// Reading or writing a file or folder failed.
    Io,
    /// The user backed out of a dialog. Not a failure, so it is not logged.
    Cancelled,
    /// Anything else that went wrong while doing the job.
    Failed,
}

#[derive(Debug)]
pub struct AppError {
    kind: Kind,
    message: String,
}

impl AppError {
    fn new(kind: Kind, message: impl Into<String>) -> Self {
        AppError { kind, message: message.into() }
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new(Kind::Invalid, message)
    }

    pub fn io(message: impl Into<String>) -> Self {
        Self::new(Kind::Io, message)
    }

    pub fn failed(message: impl Into<String>) -> Self {
        Self::new(Kind::Failed, message)
    }

    /// The frontend looks for the word "cancelled", so keep it.
    pub fn cancelled() -> Self {
        Self::new(Kind::Cancelled, "cancelled")
    }

    /// Writes the error to the log (a bad request as a warning, a real failure as an
    /// error, a cancel not at all) and hands it back, so it can sit in a `map_err`.
    pub fn logged(self, command: &str) -> Self {
        match self.kind {
            Kind::Cancelled => {}
            Kind::Invalid => crate::applog::warn(command, &self.message),
            Kind::Io | Kind::Failed => crate::applog::error(command, &self.message),
        }
        self
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for AppError {}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.message)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_receives_just_the_message() {
        let err = AppError::io("cannot read notes: access denied");
        assert_eq!(serde_json::to_string(&err).unwrap(), "\"cannot read notes: access denied\"");
        assert_eq!(err.to_string(), "cannot read notes: access denied");
    }

    #[test]
    fn a_cancel_keeps_the_word_the_frontend_checks_for() {
        let err = AppError::cancelled();
        assert_eq!(err.kind, Kind::Cancelled);
        assert!(err.to_string().contains("cancelled"));
    }

    #[test]
    fn logging_hands_the_same_error_back() {
        let err = AppError::invalid("Unknown action: x").logged("test");
        assert_eq!(err.kind, Kind::Invalid);
        assert_eq!(err.to_string(), "Unknown action: x");
    }
}
