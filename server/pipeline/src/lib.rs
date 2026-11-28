//! Rummage data pipeline: Rebrickable CSV dumps in, static JSON out.
//!
//! `build` is the one entry point. Its order is fixed: validate every input,
//! resolve the data version and timestamp, and only then touch the output.

pub mod categories;
pub mod cli;
pub mod clock;
pub mod csvio;
pub mod error;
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

/// The data version: `--data-version`, else the `DATA_VERSION` file in the input folder.
pub fn resolve_data_version(opts: &BuildOptions) -> Result<String, PipelineError> {
    opts.data_version
        .clone()
        .ok_or(PipelineError::MissingDataVersion)
}

pub fn build(opts: &BuildOptions) -> Result<BuildReport, PipelineError> {
    // (a) Load and validate every input.
    let cats = categories::load_categories(&opts.input)?;
    let order = match &opts.data_dir {
        Some(dir) => {
            let path = dir.join(categories::ORDER_FILE);
            let text = std::fs::read_to_string(&path).map_err(|e| PipelineError::CannotRead {
                file: path.display().to_string(),
                reason: e.to_string(),
            })?;
            categories::CategoryOrder::parse(&text)?
        }
        None => categories::CategoryOrder::parse(categories::DEFAULT_CATEGORY_ORDER)?,
    };
    let (sorted, mut warnings) = categories::assign_sort_order(&cats, &order);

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
    let mut bytes_written = output::write_json(tmp.path(), "categories.json", &category_out)?;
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
        files_written: 2,
        bytes_written,
        warnings,
    })
}
