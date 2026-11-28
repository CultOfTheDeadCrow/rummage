//! Atomic output swap (PIPE-08).
//!
//! `rename(2)` of a directory over a non-empty directory fails, so the new tree
//! is built in a sibling temp directory `.<name>.tmp-<pid>` (same filesystem as
//! the target, never under /tmp), the old target is renamed aside to
//! `.<name>.old`, the temp directory is renamed in, and `.old` is removed.
//!
//! The output path is briefly absent between the two renames. Its readers are
//! image builds, not live servers. There is no lock: two builds into the same
//! output directory at once are not supported.

use std::fs;
use std::path::{Path, PathBuf};

use crate::error::PipelineError;

pub struct TempOutput {
    path: PathBuf,
    committed: bool,
}

impl TempOutput {
    pub fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TempOutput {
    fn drop(&mut self) {
        if !self.committed {
            let _ = fs::remove_dir_all(&self.path);
        }
    }
}

fn parent_of(target: &Path) -> &Path {
    match target.parent() {
        Some(p) if !p.as_os_str().is_empty() => p,
        _ => Path::new("."),
    }
}

fn name_of(target: &Path) -> Result<String, PipelineError> {
    target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| {
            PipelineError::io(
                target,
                std::io::Error::new(std::io::ErrorKind::InvalidInput, "no directory name"),
            )
        })
}

fn old_path(target: &Path) -> Result<PathBuf, PipelineError> {
    Ok(parent_of(target).join(format!(".{}.old", name_of(target)?)))
}

/// Prepares a fresh temp directory next to `target`. Nothing under `target` is touched.
/// Returns any warnings to show the user.
pub fn begin(target: &Path) -> Result<(TempOutput, Vec<String>), PipelineError> {
    let name = name_of(target)?;
    let parent = parent_of(target);
    fs::create_dir_all(parent).map_err(|e| PipelineError::io(parent, e))?;
    if target.exists() && !target.is_dir() {
        return Err(PipelineError::io(
            target,
            std::io::Error::new(
                std::io::ErrorKind::AlreadyExists,
                "output path exists and is not a directory",
            ),
        ));
    }
    let warnings = Vec::new();

    let stale_prefix = format!(".{name}.tmp-");
    let entries = fs::read_dir(parent).map_err(|e| PipelineError::io(parent, e))?;
    for entry in entries.flatten() {
        if entry
            .file_name()
            .to_string_lossy()
            .starts_with(&stale_prefix)
        {
            let _ = fs::remove_dir_all(entry.path());
        }
    }

    let path = parent.join(format!("{stale_prefix}{}", std::process::id()));
    fs::create_dir(&path).map_err(|e| PipelineError::io(&path, e))?;
    Ok((
        TempOutput {
            path,
            committed: false,
        },
        warnings,
    ))
}

/// Swaps the finished temp directory in as `target`. On failure the previous
/// target is put back and the temp directory is removed.
pub fn commit(mut tmp: TempOutput, target: &Path) -> Result<(), PipelineError> {
    let old = old_path(target)?;
    let had_target = target.exists();
    if had_target {
        let _ = fs::remove_dir_all(&old);
        fs::rename(target, &old).map_err(|e| PipelineError::io(target, e))?;
    }
    if let Err(e) = fs::rename(&tmp.path, target) {
        if had_target {
            let _ = fs::rename(&old, target);
        }
        return Err(PipelineError::io(target, e));
    }
    tmp.committed = true;
    if had_target {
        let _ = fs::remove_dir_all(&old);
    }
    Ok(())
}
