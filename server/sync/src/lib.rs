//! The Rummage sync service: one JSON progress document per anonymous key, merged
//! per set by last write wins. The binary (`main.rs`) and the in-process tests both
//! build the same `router`.

pub mod accesslog;
pub mod api;
pub mod config;
pub mod doc;
pub mod error;
pub mod jobs;
pub mod keyauth;
pub mod limits;
pub mod merge;
pub mod store;

pub use api::{AppState, router};
