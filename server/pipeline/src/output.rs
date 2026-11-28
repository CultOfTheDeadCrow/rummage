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
/// The top-level entries a build writes.
const OUTPUT_ENTRIES: [&str; 4] = ["categories.json", "families.json", "meta.json", "sets"];

/// `swap::Recognizer` for the build output: every top-level entry is a file or
/// folder `build` writes, and `sets/` holds only `.json` files. Entries are
/// read without following symlinks, so a link is never accepted.
pub fn recognize_output(dir: &Path) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let kind = entry.file_type().map_err(|e| format!("{name}: {e}"))?;
        let ok = match name.as_str() {
            "sets" => kind.is_dir() && sets_folder_is_ours(&entry.path()),
            n if OUTPUT_ENTRIES.contains(&n) => kind.is_file(),
            _ => false,
        };
        if !ok {
            return Err(name);
        }
    }
    Ok(())
}

fn sets_folder_is_ours(dir: &Path) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().all(|e| {
        e.file_type().is_ok_and(|t| t.is_file())
            && e.file_name().to_string_lossy().ends_with(".json")
    })
}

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recogniser_accepts_a_build_tree() {
        let tmp = tempfile::tempdir().unwrap();
        for f in ["categories.json", "families.json", "meta.json"] {
            fs::write(tmp.path().join(f), "[]").unwrap();
        }
        fs::create_dir(tmp.path().join("sets")).unwrap();
        fs::write(tmp.path().join("sets/index.json"), "[]").unwrap();
        fs::write(tmp.path().join("sets/10-1.json"), "{}").unwrap();
        assert_eq!(recognize_output(tmp.path()), Ok(()));
    }

    #[test]
    fn recogniser_names_the_first_foreign_entry() {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(tmp.path().join("meta.json"), "{}").unwrap();
        fs::write(tmp.path().join("parts.csv"), "x").unwrap();
        assert_eq!(recognize_output(tmp.path()), Err("parts.csv".to_string()));
    }

    #[test]
    fn recogniser_rejects_foreign_files_inside_sets() {
        let tmp = tempfile::tempdir().unwrap();
        fs::create_dir(tmp.path().join("sets")).unwrap();
        fs::write(tmp.path().join("sets/photo.png"), "x").unwrap();
        assert_eq!(recognize_output(tmp.path()), Err("sets".to_string()));
    }

    #[test]
    fn recogniser_rejects_a_file_named_like_an_output_folder() {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(tmp.path().join("sets"), "x").unwrap();
        assert_eq!(recognize_output(tmp.path()), Err("sets".to_string()));
    }
}
