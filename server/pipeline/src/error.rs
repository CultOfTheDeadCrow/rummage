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
    #[error(
        "color_families.toml: {count} colour(s) from colors.csv not mapped to any family: {list}"
    )]
    UnmappedColours { count: usize, list: String },
    #[error(
        "color_families.toml: colour {id} \"{name}\" is listed in two families: `{first}` and `{second}`"
    )]
    ColourInTwoFamilies {
        id: i32,
        name: String,
        first: String,
        second: String,
    },
    #[error(
        "color_families.toml: colour {id} \"{name}\" is transparent (is_trans = True) but is listed in family `{family}`; transparent colours belong to Transparent only"
    )]
    TransInWrongFamily {
        id: i32,
        name: String,
        family: String,
    },
    #[error("{file}: {msg}")]
    BadDataFile { file: String, msg: String },
    #[error(
        "no data version: pass --data-version YYYY-MM-DD or put a DATA_VERSION file in the input folder"
    )]
    MissingDataVersion,
    #[error("bad data version `{value}`: expected a date written YYYY-MM-DD")]
    BadDataVersion { value: String },
    #[error("set {set}: part `{part_num}` is not in parts.csv")]
    UnknownPart { set: String, part_num: String },
    #[error("set {set}: colour {color_id} is not in colors.csv")]
    UnknownColour { set: String, color_id: i32 },
    #[error(
        "parts.csv: part `{part_num}` has category {category_id}, which is not in part_categories.csv"
    )]
    UnknownCategory { part_num: String, category_id: u32 },
    #[error("set {set}: its inventory refers to `{missing}`, which has no inventory")]
    DanglingInventory { set: String, missing: String },
    #[error(
        "{skipped} sets were skipped because the dump is inconsistent for them, more than the allowed {max} (--max-skipped); nothing was written"
    )]
    TooManySkipped { skipped: usize, max: usize },
    #[error("set {set}: inventory cycle ({path})")]
    InventoryCycle { set: String, path: String },
    #[error("set {set}: a part quantity is too large (overflows 32 bits)")]
    QuantityOverflow { set: String },
    #[error(
        "unexpected image URL `{url}`: only https://cdn.rebrickable.com/media/ images are rewritten"
    )]
    UnexpectedImageHost { url: String },
    #[error(
        "set number `{set}` cannot be a file name: use 1-64 letters, digits, `.` or `-`, starting with a letter or digit"
    )]
    InvalidSetNum { set: String },
    #[error(
        "set numbers `{first}` and `{second}` differ only in letter case and would share a file name"
    )]
    SetNumCaseCollision { first: String, second: String },
    #[error(
        "{path}: refusing to replace this folder: it is not empty and `{entry}` is not something this tool writes; empty it or choose another folder"
    )]
    ForeignTarget { path: String, entry: String },
    #[error(
        "input `{input}` and output `{output}` overlap: the output folder is replaced on every run, so it must be a separate folder that is neither the input nor inside or around it"
    )]
    OverlappingPaths { input: String, output: String },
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
