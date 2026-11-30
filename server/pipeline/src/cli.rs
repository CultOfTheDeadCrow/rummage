//! Hand-rolled argument parsing: one subcommand with a few flags does not
//! justify a CLI framework.

use std::path::PathBuf;

use crate::BuildOptions;

pub const USAGE: &str = "\
Usage:
  pipeline build --input <dir> --output <dir> [--data-dir <dir>] [--data-version <YYYY-MM-DD>]
                 [--max-skipped <N>]
  pipeline fetch --dir <dir> [--force]
  pipeline --help

build  reads the Rebrickable CSV files in <input> and writes the static JSON
       into <output>, swapping it in atomically.

The data version (the date of the dumps) comes from --data-version, else from a
DATA_VERSION file in <input> holding a YYYY-MM-DD date. With neither, the build
fails before writing anything.

A set whose inventory the dump cannot resolve (an unknown part or colour, a
missing sub-inventory) is skipped with a warning. More than --max-skipped such
sets (default 50) fails the build before anything is swapped in.

fetch  downloads the nine Rebrickable dumps into <dir> (unpacked, with a
       DATA_VERSION file), swapping them in only when all are complete. It skips
       the download when every file is less than 24 hours old; --force
       downloads again.
";

/// Options for `pipeline fetch`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FetchOptions {
    pub dir: PathBuf,
    pub force: bool,
}

#[derive(Debug)]
pub enum Command {
    Build(BuildOptions),
    Fetch(FetchOptions),
    Help,
}

fn usage_error(problem: &str) -> String {
    format!("{problem}\n\n{USAGE}")
}

pub fn parse<I: IntoIterator<Item = String>>(args: I) -> Result<Command, String> {
    let mut args = args.into_iter();
    match args.next().as_deref() {
        None => Err(usage_error("no command given")),
        Some("-h" | "--help") => Ok(Command::Help),
        Some("build") => parse_build(args),
        Some("fetch") => parse_fetch(args),
        Some(other) => Err(usage_error(&format!("unknown command `{other}`"))),
    }
}

fn parse_build(mut args: impl Iterator<Item = String>) -> Result<Command, String> {
    let mut opts = BuildOptions::default();
    let mut have_input = false;
    let mut have_output = false;
    while let Some(flag) = args.next() {
        if flag == "-h" || flag == "--help" {
            return Ok(Command::Help);
        }
        let known = matches!(
            flag.as_str(),
            "--input" | "--output" | "--data-dir" | "--data-version" | "--max-skipped"
        );
        if !known {
            return Err(usage_error(&format!("unknown flag `{flag}`")));
        }
        let value = args
            .next()
            .ok_or_else(|| usage_error(&format!("flag `{flag}` needs a value")))?;
        match flag.as_str() {
            "--input" => {
                opts.input = PathBuf::from(value);
                have_input = true;
            }
            "--output" => {
                opts.output = PathBuf::from(value);
                have_output = true;
            }
            "--data-dir" => opts.data_dir = Some(PathBuf::from(value)),
            "--max-skipped" => {
                opts.max_skipped = Some(
                    value
                        .parse()
                        .map_err(|_| usage_error("flag `--max-skipped` needs a whole number"))?,
                );
            }
            _ => opts.data_version = Some(value),
        }
    }
    if !have_input {
        return Err(usage_error("missing required flag `--input`"));
    }
    if !have_output {
        return Err(usage_error("missing required flag `--output`"));
    }
    Ok(Command::Build(opts))
}

fn parse_fetch(args: impl Iterator<Item = String>) -> Result<Command, String> {
    let mut args = args;
    let mut dir = None;
    let mut force = false;
    while let Some(flag) = args.next() {
        match flag.as_str() {
            "-h" | "--help" => return Ok(Command::Help),
            "--force" => force = true,
            "--dir" => {
                let value = args
                    .next()
                    .ok_or_else(|| usage_error("flag `--dir` needs a value"))?;
                dir = Some(PathBuf::from(value));
            }
            other => return Err(usage_error(&format!("unknown flag `{other}`"))),
        }
    }
    let dir = dir.ok_or_else(|| usage_error("missing required flag `--dir`"))?;
    Ok(Command::Fetch(FetchOptions { dir, force }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(line: &str) -> Vec<String> {
        line.split_whitespace().map(str::to_string).collect()
    }

    #[test]
    fn full_build_line() {
        let cmd = parse(args(
            "build --input in --output out --data-dir d --data-version 2026-11-28 --max-skipped 3",
        ))
        .unwrap();
        let Command::Build(o) = cmd else {
            panic!("expected build")
        };
        assert_eq!(o.input, PathBuf::from("in"));
        assert_eq!(o.output, PathBuf::from("out"));
        assert_eq!(o.data_dir, Some(PathBuf::from("d")));
        assert_eq!(o.data_version.as_deref(), Some("2026-11-28"));
        assert_eq!(o.max_skipped, Some(3));
    }

    #[test]
    fn max_skipped_must_be_a_number() {
        let err = parse(args("build --input in --output out --max-skipped lots")).unwrap_err();
        assert!(err.contains("--max-skipped"));
    }

    #[test]
    fn missing_output_is_a_usage_error() {
        let err = parse(args("build --input in")).unwrap_err();
        assert!(err.contains("--output"));
        assert!(err.contains("Usage:"));
    }

    #[test]
    fn unknown_flag_is_a_usage_error() {
        let err = parse(args("build --input in --output out --bogus 1")).unwrap_err();
        assert!(err.contains("--bogus"));
    }

    #[test]
    fn flag_without_value_is_a_usage_error() {
        assert!(parse(args("build --input in --output")).is_err());
    }

    #[test]
    fn help() {
        assert!(matches!(parse(args("--help")), Ok(Command::Help)));
        assert!(matches!(parse(args("-h")), Ok(Command::Help)));
    }

    #[test]
    fn parses_fetch() {
        let Command::Fetch(o) = parse(args("fetch --dir dumps")).unwrap() else {
            panic!("expected fetch")
        };
        assert_eq!(o.dir, PathBuf::from("dumps"));
        assert!(!o.force);
    }

    #[test]
    fn parses_fetch_force() {
        let Command::Fetch(o) = parse(args("fetch --force --dir dumps")).unwrap() else {
            panic!("expected fetch")
        };
        assert!(o.force);
    }

    #[test]
    fn fetch_requires_dir() {
        let err = parse(args("fetch --force")).unwrap_err();
        assert!(err.contains("--dir"));
        assert!(err.contains("Usage:"));
    }
}
