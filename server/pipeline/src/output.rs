//! Minified JSON writers. Struct field order is the JSON key order.

use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::Path;

use serde::Serialize;

use crate::error::PipelineError;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryOut {
    pub id: u32,
    pub name: String,
    pub sort_order: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FamilyOut {
    pub id: String,
    pub name: String,
    pub swatch_hex: String,
    pub sort_order: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaOut {
    pub data_version: String,
    pub generated_at: String,
}

struct CountingWriter<W: Write> {
    inner: W,
    bytes: u64,
}

impl<W: Write> Write for CountingWriter<W> {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let n = self.inner.write(buf)?;
        self.bytes += n as u64;
        Ok(n)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.inner.flush()
    }
}

/// Writes `value` as minified JSON (no trailing newline) to `root/rel`,
/// creating parent directories, and returns the number of bytes written.
pub fn write_json<T: Serialize>(root: &Path, rel: &str, value: &T) -> Result<u64, PipelineError> {
    let path = root.join(rel);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| PipelineError::io(parent, e))?;
    }
    let file = File::create(&path).map_err(|e| PipelineError::io(&path, e))?;
    let mut writer = CountingWriter {
        inner: BufWriter::new(file),
        bytes: 0,
    };
    serde_json::to_writer(&mut writer, value)
        .map_err(|e| PipelineError::io(&path, io::Error::other(e)))?;
    writer.flush().map_err(|e| PipelineError::io(&path, e))?;
    Ok(writer.bytes)
}
