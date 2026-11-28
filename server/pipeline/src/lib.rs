//! Rummage data pipeline: Rebrickable CSV dumps in, static JSON out.
//!
//! `build` is the one entry point. Its order is fixed: validate every input,
//! resolve the data version and timestamp, and only then touch the output.

pub mod categories;
pub mod cli;
pub mod clock;
pub mod csvio;
pub mod error;
pub mod families;
pub mod output;
pub mod swap;

use std::fmt;
use std::path::PathBuf;

pub use error::PipelineError;

#[derive(Debug, Default)]
pub struct BuildOptions {
    pub input: PathBuf,
    pub output: PathBuf,
    /// Folder holding `category_order.toml` to use instead of the built-in one.
    pub data_dir: Option<PathBuf>,
    pub data_version: Option<String>,
    /// RFC 3339 UTC timestamp for `meta.json`; the clock is read only when absent.
    pub generated_at: Option<String>,
}

#[derive(Debug)]
pub struct BuildReport {
    pub files_written: usize,
    pub bytes_written: u64,
    pub warnings: Vec<String>,
}

impl fmt::Display for BuildReport {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "wrote {} files ({} bytes)",
            self.files_written, self.bytes_written
        )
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

pub fn build(opts: &BuildOptions) -> Result<BuildReport, PipelineError> {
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

    // (b) Data version.
    let data_version = resolve_data_version(opts)?;

    // (c) Timestamp.
    let generated_at = match &opts.generated_at {
        Some(t) => t.clone(),
        None => clock::rfc3339_utc(clock::now_unix()),
    };

    // (d) From here on the output is being written; the temp dir is removed on any error.
    let (tmp, begin_warnings) = swap::begin(&opts.output)?;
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
            data_version,
            generated_at,
        },
    )?;

    // (f) Swap in.
    swap::commit(tmp, &opts.output)?;
    Ok(BuildReport {
        files_written: 3,
        bytes_written,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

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
