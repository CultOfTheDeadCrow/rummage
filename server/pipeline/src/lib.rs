//! Rummage data pipeline: Rebrickable CSV dumps in, static JSON out.
//!
//! `build` is the one entry point. Its order is fixed: validate every input,
//! resolve the data version and timestamp, and only then touch the output.

pub mod assemble;
pub mod categories;
pub mod cli;
pub mod clock;
pub mod csvio;
pub mod error;
pub mod families;
pub mod imgurl;
pub mod inventory;
pub mod output;
pub mod sizekey;
pub mod swap;
pub mod tables;

use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::path::PathBuf;

pub use error::PipelineError;

/// How many sets one build may skip (an unknown part or colour, or a dangling inventory) before it
/// fails instead of publishing. A mid-regeneration dump costs a handful of sets once; a skip count
/// beyond this means the dump is broken, not mixed. Two root causes can take a parent set along with
/// each sub-set, so the budget is a few times the number of defects seen live (2026-11-30: 2).
/// Override with `--max-skipped`.
pub const DEFAULT_MAX_SKIPPED: usize = 50;

#[derive(Debug, Default)]
pub struct BuildOptions {
    pub input: PathBuf,
    pub output: PathBuf,
    /// Folder holding `category_order.toml` to use instead of the built-in one.
    pub data_dir: Option<PathBuf>,
    pub data_version: Option<String>,
    /// RFC 3339 UTC timestamp for `meta.json`; the clock is read only when absent.
    pub generated_at: Option<String>,
    /// Most sets a build may skip; `None` means [`DEFAULT_MAX_SKIPPED`].
    pub max_skipped: Option<usize>,
}

#[derive(Debug)]
pub struct BuildReport {
    pub files_written: usize,
    pub bytes_written: u64,
    pub warnings: Vec<String>,
    pub listed_sets: usize,
    /// Sets left out because the dump was inconsistent for them (each has a warning).
    pub skipped_sets: usize,
    pub index_bytes: u64,
    /// The biggest set file: set number and size in bytes.
    pub largest_set: Option<(String, u64)>,
}

impl fmt::Display for BuildReport {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "wrote {} files ({} bytes); listed sets: {}; skipped sets: {}; sets/index.json: {} bytes",
            self.files_written,
            self.bytes_written,
            self.listed_sets,
            self.skipped_sets,
            self.index_bytes
        )?;
        match &self.largest_set {
            Some((set, bytes)) => write!(f, "; largest set file: {set} ({bytes} bytes)"),
            None => write!(f, "; largest set file: none"),
        }
    }
}

/// The data version: `--data-version`, else the `DATA_VERSION` file in the input
/// folder. Either way it must be a `YYYY-MM-DD` date.
pub fn resolve_data_version(opts: &BuildOptions) -> Result<String, PipelineError> {
    let value = match &opts.data_version {
        Some(v) => v.clone(),
        None => match std::fs::read_to_string(opts.input.join("DATA_VERSION")) {
            Ok(text) => text.trim().to_string(),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Err(PipelineError::MissingDataVersion);
            }
            Err(e) => return Err(PipelineError::io(&opts.input.join("DATA_VERSION"), e)),
        },
    };
    if is_valid_date(&value) {
        Ok(value)
    } else {
        Err(PipelineError::BadDataVersion { value })
    }
}

/// Ten characters, `YYYY-MM-DD`, month 01-12, day 01-31.
fn is_valid_date(value: &str) -> bool {
    let b = value.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let digits = |r: std::ops::Range<usize>| b[r].iter().all(u8::is_ascii_digit);
    if !(digits(0..4) && digits(5..7) && digits(8..10)) {
        return false;
    }
    let month: u32 = value[5..7].parse().unwrap_or(0);
    let day: u32 = value[8..10].parse().unwrap_or(0);
    (1..=12).contains(&month) && (1..=31).contains(&day)
}

/// A hand-maintained data file: the one in `--data-dir` when given, else the built-in text.
fn data_file(opts: &BuildOptions, name: &str, built_in: &str) -> Result<String, PipelineError> {
    match &opts.data_dir {
        Some(dir) => {
            let path = dir.join(name);
            std::fs::read_to_string(&path).map_err(|e| PipelineError::CannotRead {
                file: path.display().to_string(),
                reason: e.to_string(),
            })
        }
        None => Ok(built_in.to_string()),
    }
}

/// Set numbers become file names, so each listed one must be 1-64 ASCII letters,
/// digits, `.` or `-`, starting with a letter or digit (T-01-07). Two numbers
/// that differ only in letter case would share a file on a case-insensitive
/// disk and fail the run.
pub fn validate_set_numbers<'a>(
    set_nums: impl IntoIterator<Item = &'a str>,
) -> Result<(), PipelineError> {
    let mut seen: BTreeMap<String, &'a str> = BTreeMap::new();
    for set_num in set_nums {
        let b = set_num.as_bytes();
        let valid = (1..=64).contains(&b.len())
            && b[0].is_ascii_alphanumeric()
            && b.iter()
                .all(|c| c.is_ascii_alphanumeric() || *c == b'.' || *c == b'-');
        if !valid {
            return Err(PipelineError::InvalidSetNum {
                set: set_num.to_string(),
            });
        }
        if let Some(first) = seen.insert(set_num.to_ascii_lowercase(), set_num) {
            return Err(PipelineError::SetNumCaseCollision {
                first: first.to_string(),
                second: set_num.to_string(),
            });
        }
    }
    Ok(())
}

pub fn build(opts: &BuildOptions) -> Result<BuildReport, PipelineError> {
    // The output folder is deleted and replaced at the end, so it must not be
    // the input or overlap it. Checked first, before anything is read.
    swap::ensure_disjoint(&opts.input, &opts.output)?;

    // (a) Load and validate every input.
    let cats = categories::load_categories(&opts.input)?;
    let order = categories::CategoryOrder::parse(&data_file(
        opts,
        categories::ORDER_FILE,
        categories::DEFAULT_CATEGORY_ORDER,
    )?)?;
    let (sorted, mut warnings) = categories::assign_sort_order(&cats, &order);

    let colors = families::load_colors(&opts.input)?;
    let family_map = families::FamilyMap::from_toml_str(&data_file(
        opts,
        families::FAMILIES_FILE,
        families::DEFAULT_COLOR_FAMILIES,
    )?)?;
    warnings.extend(family_map.validate(&colors)?);

    let (tables, table_warnings) = tables::load_tables(&opts.input)?;
    warnings.extend(table_warnings);
    let category_ids: BTreeSet<u32> = cats.iter().map(|(id, _)| *id).collect();

    // Which sets are listed (D-05) and whether their numbers are safe file names
    // (T-01-07). Expanding here also surfaces cycles and dangling references
    // before anything is written.
    let listed = inventory::listed(&tables)?;
    validate_set_numbers(listed.iter().map(|i| tables.sets[*i].set_num.as_str()))?;

    // (b) Data version.
    let data_version = resolve_data_version(opts)?;

    // (c) Timestamp.
    let generated_at = match &opts.generated_at {
        Some(t) => t.clone(),
        None => clock::rfc3339_utc(clock::now_unix()),
    };

    // (d) From here on the output is being written; the temp dir is removed on any error.
    let (tmp, begin_warnings) = swap::begin(&opts.output, output::recognize_output)?;
    warnings.extend(begin_warnings);

    // (e) Write the files.
    let category_out: Vec<output::CategoryOut> = sorted
        .into_iter()
        .map(|c| output::CategoryOut {
            id: c.id,
            name: c.name,
            sort_order: c.sort_order,
        })
        .collect();
    let family_out: Vec<output::FamilyOut> = family_map
        .families()
        .iter()
        .map(|f| output::FamilyOut {
            id: f.id.clone(),
            name: f.name.clone(),
            swatch_hex: f.swatch_hex.clone(),
            sort_order: f.sort_order,
        })
        .collect();
    let mut bytes_written = output::write_json(tmp.path(), "categories.json", &category_out)?;
    bytes_written += output::write_json(tmp.path(), "families.json", &family_out)?;
    bytes_written += output::write_json(
        tmp.path(),
        "meta.json",
        &output::MetaOut {
            data_version: data_version.clone(),
            generated_at,
        },
    )?;

    // Set files, one at a time: each is written as soon as it is built, so the
    // memory in use does not grow with the number of sets.
    let lookup = assemble::Lookup {
        colors: &colors,
        families: &family_map,
        tables: &tables,
        categories: &category_ids,
        data_version: &data_version,
    };
    let mut files_written = 3usize;
    let mut index: Vec<output::IndexEntry> = Vec::new();
    let mut skipped_sets = 0usize;
    let mut largest_set: Option<(String, u64)> = None;
    for i in &listed {
        let set = &tables.sets[*i];
        // Rebrickable rewrites its nine dump files one at a time, so a fetch made
        // while they are being regenerated can mix two generations: an inventory
        // then names a part, colour or sub-inventory the other files do not have
        // (seen live on 2026-11-30: set 75945-1 / part 51591, then
        // Build-a-Mini-2022 / fig-018331). Skip only that set for tonight: it
        // returns once the files agree again, and the nightly's sanity floor still
        // stops a dump that is broken at scale.
        let assembled = inventory::expand(&tables, &set.set_num).and_then(|exp| {
            Ok((
                exp.parts_total(),
                assemble::assemble_set(set, &exp, &lookup)?,
            ))
        });
        let (num_parts, file) = match assembled {
            Ok(built) => built,
            Err(
                err @ (PipelineError::UnknownPart { .. }
                | PipelineError::UnknownColour { .. }
                | PipelineError::DanglingInventory { .. }),
            ) => {
                warnings.push(format!("skipped: {err}"));
                skipped_sets += 1;
                continue;
            }
            Err(err) => return Err(err),
        };
        let bytes = output::write_json(tmp.path(), &format!("sets/{}.json", set.set_num), &file)?;
        bytes_written += bytes;
        files_written += 1;
        if largest_set.as_ref().is_none_or(|(_, most)| bytes > *most) {
            largest_set = Some((set.set_num.clone(), bytes));
        }
        index.push(output::IndexEntry {
            set_num: file.set_num,
            name: file.name,
            year: file.year,
            num_parts: u32::try_from(num_parts).map_err(|_| PipelineError::QuantityOverflow {
                set: set.set_num.clone(),
            })?,
            img_url: file.img_url,
        });
    }
    // Checked before anything is swapped in, so a broken dump leaves the previous output alone.
    let max_skipped = opts.max_skipped.unwrap_or(DEFAULT_MAX_SKIPPED);
    if skipped_sets > max_skipped {
        return Err(PipelineError::TooManySkipped {
            skipped: skipped_sets,
            max: max_skipped,
        });
    }
    index.sort_by(|a, b| (Reverse(a.year), &a.set_num).cmp(&(Reverse(b.year), &b.set_num)));
    let index_bytes = output::write_json(tmp.path(), "sets/index.json", &index)?;
    bytes_written += index_bytes;
    files_written += 1;

    // (f) Swap in.
    swap::commit(tmp, &opts.output)?;
    Ok(BuildReport {
        files_written,
        bytes_written,
        warnings,
        listed_sets: index.len(),
        skipped_sets,
        index_bytes,
        largest_set,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn real_and_odd_set_numbers_are_valid() {
        for ok in [
            "113-2-DBASE-1",
            "1224.1-1",
            "BIONICLEMcD-1.2",
            "4535-1",
            "0",
        ] {
            assert!(validate_set_numbers([ok]).is_ok(), "{ok}");
        }
        let longest = "a".repeat(64);
        assert!(validate_set_numbers([longest.as_str()]).is_ok());
    }

    #[test]
    fn unsafe_set_numbers_are_rejected() {
        let too_long = "a".repeat(65);
        for bad in [
            "../x",
            "a/b",
            "a\\b",
            ".hidden",
            "-1",
            "",
            "a b",
            "a\0b",
            "caf\u{e9}-1",
            too_long.as_str(),
        ] {
            assert!(
                matches!(
                    validate_set_numbers([bad]),
                    Err(PipelineError::InvalidSetNum { .. })
                ),
                "{bad:?}"
            );
        }
    }

    #[test]
    fn numbers_that_differ_only_in_case_collide_and_both_are_named() {
        let err = validate_set_numbers(["abc-1", "ABC-1"]).unwrap_err();
        assert!(
            matches!(err, PipelineError::SetNumCaseCollision { .. }),
            "{err}"
        );
        let text = err.to_string();
        assert!(text.contains("abc-1") && text.contains("ABC-1"), "{text}");
    }

    #[test]
    fn distinct_numbers_do_not_collide() {
        assert!(validate_set_numbers(["abc-1", "abc-2", "ABD-1"]).is_ok());
    }

    fn opts(flag: Option<&str>, file: Option<&str>) -> (tempfile::TempDir, BuildOptions) {
        let dir = tempfile::tempdir().unwrap();
        if let Some(text) = file {
            std::fs::write(dir.path().join("DATA_VERSION"), text).unwrap();
        }
        let opts = BuildOptions {
            input: dir.path().to_path_buf(),
            data_version: flag.map(str::to_string),
            ..BuildOptions::default()
        };
        (dir, opts)
    }

    #[test]
    fn file_is_used_when_no_flag() {
        let (_dir, o) = opts(None, Some("2026-11-27\n"));
        assert_eq!(resolve_data_version(&o).unwrap(), "2026-11-27");
    }

    #[test]
    fn flag_wins_over_file() {
        let (_dir, o) = opts(Some("2026-11-28"), Some("2026-11-27\n"));
        assert_eq!(resolve_data_version(&o).unwrap(), "2026-11-28");
    }

    #[test]
    fn neither_flag_nor_file_is_an_error() {
        let (_dir, o) = opts(None, None);
        assert!(matches!(
            resolve_data_version(&o),
            Err(PipelineError::MissingDataVersion)
        ));
    }

    #[test]
    fn malformed_dates_are_rejected() {
        for bad in [
            "2026-13-01",
            "latest",
            "2026-1-1",
            "2026-11-32",
            "2026-00-10",
            "2026-11-00",
            "2026/11/28",
            "",
        ] {
            let (_dir, o) = opts(Some(bad), None);
            assert!(
                matches!(
                    resolve_data_version(&o),
                    Err(PipelineError::BadDataVersion { .. })
                ),
                "{bad:?} should be rejected"
            );
        }
    }

    #[test]
    fn malformed_date_in_file_is_rejected() {
        let (_dir, o) = opts(None, Some("latest\n"));
        assert!(matches!(
            resolve_data_version(&o),
            Err(PipelineError::BadDataVersion { .. })
        ));
    }
}
