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
//!
//! `commit` deletes the folder it replaces, so it only replaces a target that
//! is absent, empty, or recognised by the caller's [`Recognizer`] as holding
//! nothing but files this tool writes. Anything else is refused, so a wrong
//! `--output` or `--dir` cannot wipe a folder of someone's other files.

use std::fs;
use std::path::{Component, Path, PathBuf};

use crate::error::PipelineError;

/// Decides whether a non-empty folder holds only files this tool writes.
/// `Err` carries the name of the first entry that does not belong.
pub type Recognizer = fn(&Path) -> Result<(), String>;

pub struct TempOutput {
    path: PathBuf,
    committed: bool,
    recognize: Recognizer,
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

/// Absolute path with symlinks resolved. The part that does not exist yet (an
/// output folder not created so far) is appended after the longest existing
/// ancestor, with `.` and `..` applied, so two spellings of one folder compare equal.
pub fn resolve(path: &Path) -> std::io::Result<PathBuf> {
    let abs = std::path::absolute(path)?;
    let comps: Vec<Component> = abs.components().collect();
    for split in (1..=comps.len()).rev() {
        let prefix: PathBuf = comps[..split].iter().collect();
        if let Ok(mut base) = fs::canonicalize(&prefix) {
            for c in &comps[split..] {
                match c {
                    Component::ParentDir => {
                        base.pop();
                    }
                    Component::CurDir => {}
                    other => base.push(other.as_os_str()),
                }
            }
            return Ok(base);
        }
    }
    Ok(abs)
}

/// Fails when `input` and `output` are the same folder or one is inside the
/// other, after resolving symlinks and `..`. The output is deleted and replaced
/// on every run, so it must never be, or contain, the input.
///
/// The output's swap siblings count as the output too: `begin` removes `.{name}.old`
/// when the target exists and clears stale `.{name}.tmp-*` folders, and `commit`
/// removes `.old` again, so an input that is (or lies inside) one of them would be
/// deleted before or after it is read (the CR-01 residual in STATE.md).
pub fn ensure_disjoint(input: &Path, output: &Path) -> Result<(), PipelineError> {
    let a = resolve(input).map_err(|e| PipelineError::io(input, e))?;
    let b = resolve(output).map_err(|e| PipelineError::io(output, e))?;
    if a == b || a.starts_with(&b) || b.starts_with(&a) || inside_swap_sibling(&a, &b) {
        return Err(PipelineError::OverlappingPaths {
            input: input.display().to_string(),
            output: output.display().to_string(),
        });
    }
    Ok(())
}

/// True when `input` equals or lies inside a folder `begin` or `commit` deletes next to
/// `output`: `.{name}.old` or `.{name}.tmp-*` in the output's parent. Both paths are resolved.
fn inside_swap_sibling(input: &Path, output: &Path) -> bool {
    let (Some(parent), Some(name)) = (output.parent(), output.file_name()) else {
        return false;
    };
    let name = name.to_string_lossy();
    let old_name = format!(".{name}.old");
    let tmp_prefix = format!(".{name}.tmp-");
    let Ok(rest) = input.strip_prefix(parent) else {
        return false;
    };
    match rest.components().next() {
        Some(Component::Normal(first)) => {
            let first = first.to_string_lossy();
            first == old_name.as_str() || first.starts_with(&tmp_prefix)
        }
        _ => false,
    }
}

/// Refuses a target that is not absent, empty or recognised.
fn ensure_replaceable(target: &Path, recognize: Recognizer) -> Result<(), PipelineError> {
    if !target.exists() {
        return Ok(());
    }
    let mut entries = fs::read_dir(target).map_err(|e| PipelineError::io(target, e))?;
    if entries.next().is_none() {
        return Ok(());
    }
    recognize(target).map_err(|entry| PipelineError::ForeignTarget {
        path: target.display().to_string(),
        entry,
    })
}

/// Prepares a fresh temp directory next to `target`. Nothing under `target` is
/// touched, and a `target` that `recognize` does not accept is refused here, before
/// any work is done. Returns any warnings to show the user.
pub fn begin(
    target: &Path,
    recognize: Recognizer,
) -> Result<(TempOutput, Vec<String>), PipelineError> {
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

    ensure_replaceable(target, recognize)?;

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
            recognize,
        },
        warnings,
    ))
}

/// Swaps the finished temp directory in as `target`. On failure the previous
/// target is put back and the temp directory is removed.
pub fn commit(mut tmp: TempOutput, target: &Path) -> Result<(), PipelineError> {
    let old = old_path(target)?;
    // Checked again here: the target may have changed since `begin`.
    ensure_replaceable(target, tmp.recognize)?;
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

    /// Recognises folders holding only `*.txt` files, standing in for a real recogniser.
    fn only_txt(dir: &Path) -> Result<(), String> {
        for e in fs::read_dir(dir).map_err(|e| e.to_string())? {
            let name = e.map_err(|e| e.to_string())?.file_name();
            let name = name.to_string_lossy().into_owned();
            if !name.ends_with(".txt") {
                return Err(name);
            }
        }
        Ok(())
    }

    fn target_in(tmp: &tempfile::TempDir) -> PathBuf {
        tmp.path().join("out").join("v1")
    }

    #[test]
    fn commit_into_missing_target() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let (out, warnings) = begin(&target, only_txt).unwrap();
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
        let (out, _) = begin(&target, only_txt).unwrap();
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
        let (out, _) = begin(&target, only_txt).unwrap();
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
        let (_out, warnings) = begin(&target, only_txt).unwrap();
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
        let (_out, warnings) = begin(&target, only_txt).unwrap();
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
        let (out, _) = begin(&target, only_txt).unwrap();
        assert!(!stale.exists());
        let expected = format!(".v1.tmp-{}", std::process::id());
        assert_eq!(out.path().file_name().unwrap().to_string_lossy(), expected);
    }

    #[test]
    fn temp_dir_removed_on_drop() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let (out, _) = begin(&target, only_txt).unwrap();
        let path = out.path().to_path_buf();
        assert!(path.is_dir());
        drop(out);
        assert!(!path.exists());
    }

    #[test]
    fn begin_refuses_a_non_empty_folder_it_does_not_recognise() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("precious.csv"), "do not delete").unwrap();
        fs::write(target.join("a.txt"), "ours").unwrap();
        let err = match begin(&target, only_txt) {
            Err(e) => e,
            Ok(_) => panic!("must refuse"),
        };
        assert!(
            matches!(&err, PipelineError::ForeignTarget { entry, .. } if entry == "precious.csv"),
            "{err}"
        );
        assert_eq!(
            names_in(&target),
            vec!["a.txt", "precious.csv"],
            "the target is untouched"
        );
        assert_eq!(names_in(target.parent().unwrap()), vec!["v1"]);
    }

    #[test]
    fn commit_refuses_when_the_target_changed_after_begin() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        let (out, _) = begin(&target, only_txt).unwrap();
        fs::write(out.path().join("new.txt"), "new").unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("precious.csv"), "do not delete").unwrap();
        assert!(matches!(
            commit(out, &target),
            Err(PipelineError::ForeignTarget { .. })
        ));
        assert_eq!(names_in(&target), vec!["precious.csv"]);
        assert_eq!(names_in(target.parent().unwrap()), vec!["v1"]);
    }

    #[test]
    fn an_empty_target_is_replaced() {
        let tmp = tempfile::tempdir().unwrap();
        let target = target_in(&tmp);
        fs::create_dir_all(&target).unwrap();
        let (out, _) = begin(&target, only_txt).unwrap();
        fs::write(out.path().join("new.txt"), "new").unwrap();
        commit(out, &target).unwrap();
        assert_eq!(names_in(&target), vec!["new.txt"]);
    }

    #[test]
    fn disjoint_paths_pass_and_equal_or_nested_ones_fail() {
        let tmp = tempfile::tempdir().unwrap();
        let work = tmp.path().join("work");
        fs::create_dir_all(work.join("sub")).unwrap();
        let other = tmp.path().join("out").join("v1");
        assert!(ensure_disjoint(&work, &other).is_ok());
        assert!(ensure_disjoint(&work, &work).is_err());
        assert!(ensure_disjoint(&work, &work.join("out")).is_err());
        assert!(ensure_disjoint(&work.join("sub"), &work).is_err());
        // Another spelling of the same folder.
        let dotted = work.join("sub").join("..");
        assert!(ensure_disjoint(&work, &dotted).is_err());
        // A not-yet-existing output nested under the input, spelled with `..`.
        let sneaky = work.join("new").join("..").join("sub").join("x");
        assert!(ensure_disjoint(&work, &sneaky).is_err());
        // A sibling whose name only starts with the same letters is not nested.
        assert!(ensure_disjoint(&work, &tmp.path().join("work2")).is_ok());
    }

    #[test]
    fn the_outputs_old_and_temp_siblings_are_refused_as_input() {
        let tmp = tempfile::tempdir().unwrap();
        let work = tmp.path().join("work");
        fs::create_dir_all(&work).unwrap();
        let output = work.join("v1");
        // `begin` deletes `.v1.old` and stale `.v1.tmp-*` folders, so none may be the input.
        let old = work.join(".v1.old");
        fs::create_dir_all(old.join("sub")).unwrap();
        assert!(ensure_disjoint(&old, &output).is_err());
        assert!(ensure_disjoint(&old.join("sub"), &output).is_err());
        assert!(ensure_disjoint(&work.join(".v1.tmp-123"), &output).is_err());
        // Names that only look similar are not swap siblings.
        assert!(ensure_disjoint(&work.join("v1-dumps"), &output).is_ok());
        assert!(ensure_disjoint(&work.join(".v1.older"), &output).is_ok());
        assert!(ensure_disjoint(&work.join(".v1.tmp"), &output).is_ok());
    }

    #[cfg(unix)]
    #[test]
    fn a_symlink_to_the_input_counts_as_the_input() {
        let tmp = tempfile::tempdir().unwrap();
        let work = tmp.path().join("work");
        fs::create_dir_all(&work).unwrap();
        let link = tmp.path().join("link");
        std::os::unix::fs::symlink(&work, &link).unwrap();
        assert!(ensure_disjoint(&work, &link).is_err());
        assert!(ensure_disjoint(&work, &link.join("out")).is_err());
    }
}
