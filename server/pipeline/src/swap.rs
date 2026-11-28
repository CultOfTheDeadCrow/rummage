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
    let mut warnings = Vec::new();

    // An interrupted swap can leave the last good output only as `.old`. Put it
    // back before anything else, and never delete `.old` while the target is missing.
    let old = old_path(target)?;
    if old.exists() {
        if target.exists() {
            fs::remove_dir_all(&old).map_err(|e| PipelineError::io(&old, e))?;
        } else {
            fs::rename(&old, target).map_err(|e| PipelineError::io(&old, e))?;
            warnings.push("recovered previous output from an interrupted run".to_string());
        }
    }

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

#[cfg(test)]
mod tests {
    use super::*;

    fn names_in(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    fn target_in(tmp: &tempfile::TempDir) -> PathBuf {
        tmp.path().join("out").join("v1")
    }

    #[test]
    fn commit_into_missing_target() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let (out, warnings) = begin(&target).unwrap();
        assert!(warnings.is_empty());
        fs::write(out.path().join("a.txt"), "new").unwrap();
        commit(out, &target).unwrap();
        assert_eq!(fs::read_to_string(target.join("a.txt")).unwrap(), "new");
        assert_eq!(names_in(target.parent().unwrap()), vec!["v1"]);
    }

    #[test]
    fn commit_replaces_existing_target() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("old.txt"), "old").unwrap();
        let (out, _) = begin(&target).unwrap();
        fs::write(out.path().join("new.txt"), "new").unwrap();
        commit(out, &target).unwrap();
        assert_eq!(names_in(&target), vec!["new.txt"]);
        assert_eq!(names_in(target.parent().unwrap()), vec!["v1"]);
    }

    #[test]
    fn rollback_restores_target_when_rename_in_fails() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("keep.txt"), "original").unwrap();
        let (out, _) = begin(&target).unwrap();
        fs::remove_dir_all(out.path()).unwrap();
        assert!(commit(out, &target).is_err());
        assert_eq!(
            fs::read_to_string(target.join("keep.txt")).unwrap(),
            "original"
        );
        assert_eq!(names_in(target.parent().unwrap()), vec!["v1"]);
    }

    #[test]
    fn begin_recovers_old_when_target_missing() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let old = target.parent().unwrap().join(".v1.old");
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("keep.txt"), "last good").unwrap();
        let (_out, warnings) = begin(&target).unwrap();
        assert_eq!(
            warnings,
            vec!["recovered previous output from an interrupted run".to_string()]
        );
        assert_eq!(
            fs::read_to_string(target.join("keep.txt")).unwrap(),
            "last good"
        );
        assert!(!old.exists());
    }

    #[test]
    fn begin_removes_old_when_target_present() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let old = target.parent().unwrap().join(".v1.old");
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("keep.txt"), "current").unwrap();
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("stale.txt"), "stale").unwrap();
        let (_out, warnings) = begin(&target).unwrap();
        assert!(warnings.is_empty());
        assert!(!old.exists());
        assert_eq!(
            fs::read_to_string(target.join("keep.txt")).unwrap(),
            "current"
        );
    }

    #[test]
    fn begin_removes_stale_tmp_dirs() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let parent = target.parent().unwrap();
        let stale = parent.join(".v1.tmp-123");
        fs::create_dir_all(stale.join("inner")).unwrap();
        let (out, _) = begin(&target).unwrap();
        assert!(!stale.exists());
        let expected = format!(".v1.tmp-{}", std::process::id());
        assert_eq!(out.path().file_name().unwrap().to_string_lossy(), expected);
    }

    #[test]
    fn temp_dir_removed_on_drop() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let (out, _) = begin(&target).unwrap();
        let path = out.path().to_path_buf();
        assert!(path.is_dir());
        drop(out);
        assert!(!path.exists());
    }
}
