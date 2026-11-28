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

/// One part or spare row of a set file. Key order is the field order. The
/// nullable fields always appear, as `null`, so the shape never varies.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetPart {
    pub part_num: String,
    pub name: String,
    pub color_id: i32,
    pub color_name: String,
    pub color_hex: String,
    pub is_trans: bool,
    pub family_id: String,
    pub category_id: u32,
    pub element_id: Option<String>,
    /// Null until the size parser exists (plan 01-05, D-10).
    pub size_key: Option<f64>,
    pub quantity: u32,
    pub img_url: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetFile {
    pub set_num: String,
    pub name: String,
    pub year: i32,
    pub img_url: Option<String>,
    pub data_version: String,
    pub parts: Vec<SetPart>,
    pub spares: Vec<SetPart>,
}

/// One entry of `sets/index.json` (D-07: one file; D-08: no extra search fields).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexEntry {
    pub set_num: String,
    pub name: String,
    pub year: i32,
    pub num_parts: u32,
    pub img_url: Option<String>,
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
