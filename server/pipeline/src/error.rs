//! One error type for the whole pipeline. Every message names the file and the
//! column, colour or problem, so a failed nightly run says what to fix.

use std::path::Path;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum PipelineError {
    #[error("{file}: cannot read ({reason})")]
    CannotRead { file: String, reason: String },
    #[error("{file} line {line}: {msg}")]
    Csv {
        file: String,
        line: u64,
        msg: String,
    },
    #[error("{file}: missing column `{column}` (found: {found})")]
    MissingColumn {
        file: String,
        column: String,
        found: String,
    },
    #[error("{file}: no data rows")]
    NoDataRows { file: String },
    #[error("{file} line {line}: column `{column}` is `{value}`, expected {expected}")]
    BadValue {
        file: String,
        line: u64,
        column: String,
        value: String,
        expected: String,
    },
    #[error("{file}: duplicate key {key}")]
    DuplicateKey { file: String, key: String },
    #[error("{file}: {msg}")]
    BadDataFile { file: String, msg: String },
    #[error(
        "no data version: pass --data-version YYYY-MM-DD or put a DATA_VERSION file in the input folder"
    )]
    MissingDataVersion,
    #[error("bad data version `{value}`: expected a date written YYYY-MM-DD")]
    BadDataVersion { value: String },
    #[error("{path}: {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
}

impl PipelineError {
    pub fn io(path: &Path, source: std::io::Error) -> Self {
        PipelineError::Io {
            path: path.display().to_string(),
            source,
        }
    }
}
