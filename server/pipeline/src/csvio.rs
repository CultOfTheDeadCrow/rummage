//! Name-based CSV tables. Required columns are found by exact, case-sensitive
//! header name, so a reordered or extended dump still loads and a renamed
//! column fails with the file and column named (PIPE-01).
//!
//! Lines are never split by hand: the dumps use CRLF and quoted commas.

use std::fs::File;
use std::path::Path;
use std::str::FromStr;

use crate::error::PipelineError;

/// 1-based line of a record, with the header on line 1. The csv crate's own
/// `line()` is one too low on CRLF files (the real dumps), so count records
/// instead. This is exact unless a quoted field contains a line break.
fn line_of(position: &csv::Position) -> u64 {
    position.record() + 1
}

pub struct Table {
    file: &'static str,
    reader: csv::Reader<File>,
    columns: Vec<String>,
    idx: Vec<usize>,
}

pub struct Row<'a> {
    file: &'static str,
    columns: &'a [String],
    idx: &'a [usize],
    record: &'a csv::StringRecord,
}

impl Table {
    pub fn open(dir: &Path, file: &'static str, required: &[&str]) -> Result<Table, PipelineError> {
        let path = dir.join(file);
        let mut reader = csv::Reader::from_path(&path).map_err(|e| PipelineError::CannotRead {
            file: file.to_string(),
            reason: e.to_string(),
        })?;
        let headers = reader
            .headers()
            .map_err(|e| PipelineError::Csv {
                file: file.to_string(),
                line: 1,
                msg: e.to_string(),
            })?
            .clone();
        if headers.is_empty() {
            return Err(PipelineError::NoDataRows {
                file: file.to_string(),
            });
        }
        let mut idx = Vec::with_capacity(required.len());
        for column in required {
            match headers.iter().position(|h| h == *column) {
                Some(i) => idx.push(i),
                None => {
                    return Err(PipelineError::MissingColumn {
                        file: file.to_string(),
                        column: (*column).to_string(),
                        found: headers.iter().collect::<Vec<_>>().join(","),
                    });
                }
            }
        }
        Ok(Table {
            file,
            reader,
            columns: required.iter().map(|c| (*c).to_string()).collect(),
            idx,
        })
    }

    /// Calls `f` for every data row and returns how many there were. A file
    /// with a header but no data rows is an error, never an empty table.
    pub fn for_each_row(
        &mut self,
        mut f: impl FnMut(&Row) -> Result<(), PipelineError>,
    ) -> Result<usize, PipelineError> {
        let mut count = 0usize;
        for record in self.reader.records() {
            let record = record.map_err(|e| PipelineError::Csv {
                file: self.file.to_string(),
                line: e.position().map_or(0, line_of),
                msg: e.to_string(),
            })?;
            let row = Row {
                file: self.file,
                columns: &self.columns,
                idx: &self.idx,
                record: &record,
            };
            f(&row)?;
            count += 1;
        }
        if count == 0 {
            return Err(PipelineError::NoDataRows {
                file: self.file.to_string(),
            });
        }
        Ok(count)
    }
}

impl Row<'_> {
    /// The i-th required column, in the order given to `Table::open`.
    pub fn get(&self, i: usize) -> &str {
        self.record.get(self.idx[i]).unwrap_or("")
    }

    pub fn u32(&self, i: usize) -> Result<u32, PipelineError> {
        self.parse(i, "a whole number")
    }

    pub fn i32(&self, i: usize) -> Result<i32, PipelineError> {
        self.parse(i, "a whole number")
    }

    pub fn u64(&self, i: usize) -> Result<u64, PipelineError> {
        self.parse(i, "a whole number")
    }

    /// Accepts `True` / `False` in any letter case, nothing else.
    pub fn bool(&self, i: usize) -> Result<bool, PipelineError> {
        match self.get(i).to_ascii_lowercase().as_str() {
            "true" => Ok(true),
            "false" => Ok(false),
            _ => Err(self.bad_value(i, "True or False")),
        }
    }

    /// Exactly six hex digits (no `#`), returned upper-cased.
    pub fn hex6(&self, i: usize) -> Result<String, PipelineError> {
        let value = self.get(i);
        if value.len() == 6 && value.bytes().all(|b| b.is_ascii_hexdigit()) {
            Ok(value.to_ascii_uppercase())
        } else {
            Err(self.bad_value(i, "six hex digits"))
        }
    }

    fn parse<T: FromStr>(&self, i: usize, expected: &str) -> Result<T, PipelineError> {
        self.get(i)
            .parse::<T>()
            .map_err(|_| self.bad_value(i, expected))
    }

    fn bad_value(&self, i: usize, expected: &str) -> PipelineError {
        PipelineError::BadValue {
            file: self.file.to_string(),
            line: self.record.position().map_or(0, line_of),
            column: self.columns[i].clone(),
            value: self.get(i).to_string(),
            expected: expected.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &str = "part_categories.csv";

    fn table_with(
        content: &str,
        required: &[&str],
    ) -> (tempfile::TempDir, Result<Table, PipelineError>) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join(FILE), content).unwrap();
        let table = Table::open(dir.path(), FILE, required);
        (dir, table)
    }

    #[test]
    fn missing_file_is_named() {
        let dir = tempfile::tempdir().unwrap();
        let err = Table::open(dir.path(), FILE, &["id"]).err().unwrap();
        assert!(matches!(err, PipelineError::CannotRead { .. }));
        assert!(
            err.to_string()
                .starts_with("part_categories.csv: cannot read")
        );
    }

    #[test]
    fn empty_file_is_named() {
        let (_dir, table) = table_with("", &["id", "name"]);
        let err = table
            .and_then(|mut t| t.for_each_row(|_| Ok(())))
            .unwrap_err();
        assert!(matches!(err, PipelineError::NoDataRows { .. }), "{err}");
        assert!(err.to_string().contains(FILE));
    }

    #[test]
    fn header_only_file_is_rejected() {
        let (_dir, table) = table_with("id,name\r\n", &["id", "name"]);
        let err = table.unwrap().for_each_row(|_| Ok(())).unwrap_err();
        assert!(matches!(err, PipelineError::NoDataRows { .. }));
        assert_eq!(err.to_string(), "part_categories.csv: no data rows");
    }

    #[test]
    fn near_match_header_is_rejected() {
        let (_dir, table) = table_with("id,Name\r\n1,Bricks\r\n", &["id", "name"]);
        let err = table.err().unwrap();
        assert_eq!(
            err.to_string(),
            "part_categories.csv: missing column `name` (found: id,Name)"
        );
    }

    #[test]
    fn extra_columns_are_ignored() {
        let (_dir, table) = table_with("name,extra,id\r\nBricks,x,11\r\n", &["id", "name"]);
        let mut seen = Vec::new();
        let n = table
            .unwrap()
            .for_each_row(|row| {
                seen.push((row.u32(0)?, row.get(1).to_string()));
                Ok(())
            })
            .unwrap();
        assert_eq!(n, 1);
        assert_eq!(seen, vec![(11, "Bricks".to_string())]);
    }

    #[test]
    fn bad_integer_is_named() {
        let (_dir, table) =
            table_with("id,name\r\n1,Baseplates\r\nabc,Bricks\r\n", &["id", "name"]);
        let err = table
            .unwrap()
            .for_each_row(|row| row.u32(0).map(|_| ()))
            .unwrap_err();
        assert_eq!(
            err.to_string(),
            "part_categories.csv line 3: column `id` is `abc`, expected a whole number"
        );
    }

    #[test]
    fn bool_accepts_true_false_only() {
        let (_dir, table) = table_with(
            "flag\r\nTrue\r\nFalse\r\ntrue\r\nFALSE\r\nyes\r\n",
            &["flag"],
        );
        let mut seen = Vec::new();
        let err = table
            .unwrap()
            .for_each_row(|row| {
                seen.push(row.bool(0)?);
                Ok(())
            })
            .unwrap_err();
        assert_eq!(seen, vec![true, false, true, false]);
        assert_eq!(
            err.to_string(),
            "part_categories.csv line 6: column `flag` is `yes`, expected True or False"
        );
    }

    #[test]
    fn crlf_and_quoted_commas_parse() {
        let (_dir, table) = table_with(
            "id,name\r\n4,\"Duplo, Quatro and Primo\"\r\n5,Bricks Special\r\n",
            &["id", "name"],
        );
        let mut names = Vec::new();
        table
            .unwrap()
            .for_each_row(|row| {
                names.push(row.get(1).to_string());
                Ok(())
            })
            .unwrap();
        assert_eq!(names, vec!["Duplo, Quatro and Primo", "Bricks Special"]);
    }
}
