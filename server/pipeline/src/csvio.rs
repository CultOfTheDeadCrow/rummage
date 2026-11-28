//! Name-based CSV tables. Required columns are found by exact, case-sensitive
//! header name, so a reordered or extended dump still loads and a renamed
//! column fails with the file and column named (PIPE-01).
//!
//! Lines are never split by hand: the dumps use CRLF and quoted commas.

use std::fs::File;
use std::path::Path;
use std::str::FromStr;

use crate::error::PipelineError;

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
                line: e.position().map_or(0, csv::Position::line),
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

    fn parse<T: FromStr>(&self, i: usize, expected: &str) -> Result<T, PipelineError> {
        self.get(i)
            .parse::<T>()
            .map_err(|_| self.bad_value(i, expected))
    }

    fn bad_value(&self, i: usize, expected: &str) -> PipelineError {
        PipelineError::BadValue {
            file: self.file.to_string(),
            line: self.record.position().map_or(0, csv::Position::line),
            column: self.columns[i].clone(),
            value: self.get(i).to_string(),
            expected: expected.to_string(),
        }
    }
}
