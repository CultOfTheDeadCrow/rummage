//! `pipeline fetch`: downloads the nine Rebrickable dumps and unpacks them.
//!
//! This module belongs to the binary only (`mod fetch;` in main.rs), so the
//! library and `pipeline build` never touch the network and every library test
//! runs offline.
//!
//! Only the nine fixed file URLs on the Rebrickable CDN are ever requested,
//! over HTTPS, with redirects off. Web pages on rebrickable.com are never
//! requested: scraping them is against the terms.

use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use rummage_pipeline::cli::FetchOptions;
use rummage_pipeline::clock;
use rummage_pipeline::swap;

const ONE_DAY: Duration = Duration::from_secs(24 * 3600);

pub const CDN_BASE: &str = "https://cdn.rebrickable.com/media/downloads/";

pub const FILES: [&str; 9] = [
    "sets",
    "inventories",
    "inventory_parts",
    "inventory_minifigs",
    "inventory_sets",
    "parts",
    "part_categories",
    "colors",
    "elements",
];

#[derive(Debug, thiserror::Error)]
pub enum FetchError {
    #[error("{file}.csv.gz: download failed ({msg})")]
    Http { file: String, msg: String },
    #[error("{file}.csv.gz: not a complete gzip file ({msg})")]
    Gzip { file: String, msg: String },
    #[error("{path}: {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
    #[error("{0}")]
    Swap(String),
}

impl FetchError {
    fn io(path: &Path, source: std::io::Error) -> Self {
        FetchError::Io {
            path: path.display().to_string(),
            source,
        }
    }
}

#[derive(Debug)]
pub struct FetchReport {
    pub lines: Vec<String>,
    /// True when the once-a-day guard skipped the download. Asserted in tests.
    #[allow(dead_code)]
    pub skipped: bool,
}

/// `swap::Recognizer` for the dumps folder: only the nine `.csv` files and
/// `DATA_VERSION`, all regular files. A folder holding anything else is not
/// replaced, so `fetch --dir <wrong folder>` cannot delete it.
fn is_dump_folder(dir: &Path) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let known = name == "DATA_VERSION"
            || name
                .strip_suffix(".csv")
                .is_some_and(|stem| FILES.contains(&stem));
        let is_file = entry.file_type().is_ok_and(|t| t.is_file());
        if !(known && is_file) {
            return Err(name);
        }
    }
    Ok(())
}

/// Downloads all nine dumps into a sibling temp folder and swaps it in as
/// `opts.dir` only when every file and DATA_VERSION are complete. Any failure
/// earlier drops the temp folder and leaves the old dumps untouched.
pub fn run(opts: &FetchOptions) -> Result<FetchReport, FetchError> {
    if !should_download(opts.force, SystemTime::now(), &opts.dir) {
        return Ok(FetchReport {
            lines: vec![format!(
                "fetch: all {} files in {} are less than 24 hours old; skipping download (use --force to download again)",
                FILES.len(),
                opts.dir.display()
            )],
            skipped: true,
        });
    }
    let (tmp, warnings) =
        swap::begin(&opts.dir, is_dump_folder).map_err(|e| FetchError::Swap(e.to_string()))?;
    let mut lines: Vec<String> = warnings
        .into_iter()
        .map(|w| format!("fetch: {w}"))
        .collect();

    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(600)))
        .https_only(true)
        .max_redirects(0)
        .build()
        .into();

    let mut last_modified: Vec<String> = Vec::new();
    for name in FILES {
        let url = format!("{CDN_BASE}{name}.csv.gz");
        let response = agent.get(&url).call().map_err(|e| FetchError::Http {
            file: name.to_string(),
            msg: e.to_string(),
        })?;
        if let Some(value) = response
            .headers()
            .get("last-modified")
            .and_then(|v| v.to_str().ok())
        {
            last_modified.push(value.to_string());
        }
        // The body is streamed through a reader. `read_to_vec` and
        // `read_to_string` stop at 10 MB, and inventory_parts.csv.gz is 14 MB.
        let reader = response.into_body().into_reader();
        let bytes = gunzip_to_file(reader, &tmp.path().join(format!("{name}.csv")), name)?;
        lines.push(format!("fetch: {name}.csv {bytes} bytes"));
    }

    let version = newest_version(&last_modified, clock::now_unix());
    let version_path: PathBuf = tmp.path().join("DATA_VERSION");
    fs::write(&version_path, format!("{version}\n"))
        .map_err(|e| FetchError::io(&version_path, e))?;

    swap::commit(tmp, &opts.dir).map_err(|e| FetchError::Swap(e.to_string()))?;
    lines.push(format!(
        "fetch: wrote {} files to {}; data version {version}",
        FILES.len(),
        opts.dir.display()
    ));
    Ok(FetchReport {
        lines,
        skipped: false,
    })
}

/// Unpacks a gzip stream into `path` without holding it in memory. A decoder
/// error, which includes the CRC check at the end of the stream, is `Gzip`.
pub fn gunzip_to_file(reader: impl Read, path: &Path, file: &str) -> Result<u64, FetchError> {
    let mut decoder = flate2::read::GzDecoder::new(reader);
    let out = File::create(path).map_err(|e| FetchError::io(path, e))?;
    let mut out = BufWriter::new(out);
    let mut buf = vec![0u8; 64 * 1024];
    let mut total: u64 = 0;
    loop {
        let n = decoder.read(&mut buf).map_err(|e| FetchError::Gzip {
            file: file.to_string(),
            msg: e.to_string(),
        })?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n])
            .map_err(|e| FetchError::io(path, e))?;
        total += n as u64;
    }
    out.flush().map_err(|e| FetchError::io(path, e))?;
    Ok(total)
}

/// The newest `Last-Modified` date as YYYY-MM-DD; today's UTC date when no
/// header gave a usable date.
pub fn newest_version(last_modified: &[String], now_unix: i64) -> String {
    last_modified
        .iter()
        .filter_map(|s| http_date_to_ymd(s))
        .max()
        .unwrap_or_else(|| clock::utc_date(now_unix))
}

/// Downloads are allowed at most once a day (Rebrickable: "You may automate
/// downloading these archives at most once a day"). True when all nine files
/// and DATA_VERSION are present and every file is less than 24 hours old.
pub fn should_skip(now: SystemTime, dir: &Path) -> bool {
    let files: Vec<Option<SystemTime>> = FILES
        .iter()
        .map(|name| {
            fs::metadata(dir.join(format!("{name}.csv")))
                .and_then(|m| m.modified())
                .ok()
        })
        .collect();
    fresh_enough(&files, dir.join("DATA_VERSION").is_file(), now)
}

/// `(exists, mtime)` decision behind `should_skip`, split out so tests can use
/// fixed times. A modification time in the future counts as fresh.
fn fresh_enough(files: &[Option<SystemTime>], version_present: bool, now: SystemTime) -> bool {
    version_present
        && files.len() == FILES.len()
        && files.iter().all(|mtime| match mtime {
            None => false,
            Some(t) => now.duration_since(*t).is_ok_and(|age| age < ONE_DAY) || *t > now,
        })
}

/// `--force` never consults the guard.
fn should_download(force: bool, now: SystemTime, dir: &Path) -> bool {
    force || !should_skip(now, dir)
}

const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

fn days_in_month(year: u32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        _ if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        _ => 28,
    }
}

/// Parses the IMF-fixdate form `Fri, 27 Nov 2026 17:38:22 GMT` into
/// `2026-11-27`. Anything else is `None`.
pub fn http_date_to_ymd(s: &str) -> Option<String> {
    let parts: Vec<&str> = s.split_whitespace().collect();
    let [weekday, day, month, year, time, zone] = parts.as_slice() else {
        return None;
    };
    if !weekday.ends_with(',') || *zone != "GMT" {
        return None;
    }
    let digits = |t: &str, len: usize| t.len() == len && t.bytes().all(|b| b.is_ascii_digit());
    if !digits(day, 2) || !digits(year, 4) {
        return None;
    }
    let day: u32 = day.parse().ok()?;
    let year: u32 = year.parse().ok()?;
    let month = MONTHS.iter().position(|m| m == month)? as u32 + 1;
    if day == 0 || day > days_in_month(year, month) {
        return None;
    }
    let clock: Vec<&str> = time.split(':').collect();
    let [h, m, sec] = clock.as_slice() else {
        return None;
    };
    if !digits(h, 2) || !digits(m, 2) || !digits(sec, 2) {
        return None;
    }
    if h.parse::<u32>().ok()? > 23 || m.parse::<u32>().ok()? > 59 || sec.parse::<u32>().ok()? > 60 {
        return None;
    }
    Some(format!("{year:04}-{month:02}-{day:02}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> SystemTime {
        SystemTime::UNIX_EPOCH + Duration::from_secs(1_795_824_000 + 12 * 3600)
    }

    fn gz(bytes: &[u8]) -> Vec<u8> {
        let mut enc = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        enc.write_all(bytes).unwrap();
        enc.finish().unwrap()
    }

    fn populated_dir(age: Duration) -> tempfile::TempDir {
        let tmp = tempfile::tempdir().unwrap();
        for name in FILES {
            let f = File::create(tmp.path().join(format!("{name}.csv"))).unwrap();
            f.set_modified(now() - age).unwrap();
        }
        fs::write(tmp.path().join("DATA_VERSION"), "2026-11-28\n").unwrap();
        tmp
    }

    #[test]
    fn skips_when_all_files_are_fresh() {
        let fresh = vec![Some(now() - Duration::from_secs(3600)); 9];
        assert!(fresh_enough(&fresh, true, now()));
    }

    #[test]
    fn does_not_skip_when_a_file_is_missing() {
        let mut files = vec![Some(now() - Duration::from_secs(3600)); 9];
        files[4] = None;
        assert!(!fresh_enough(&files, true, now()));
    }

    #[test]
    fn does_not_skip_when_a_file_is_25_hours_old() {
        let mut files = vec![Some(now() - Duration::from_secs(3600)); 9];
        files[0] = Some(now() - Duration::from_secs(25 * 3600));
        assert!(!fresh_enough(&files, true, now()));
    }

    #[test]
    fn does_not_skip_without_data_version() {
        let files = vec![Some(now() - Duration::from_secs(3600)); 9];
        assert!(!fresh_enough(&files, false, now()));
    }

    #[test]
    fn should_skip_reads_the_real_folder() {
        let tmp = populated_dir(Duration::from_secs(3600));
        assert!(should_skip(now(), tmp.path()));
        let stale = populated_dir(ONE_DAY + Duration::from_secs(3600));
        assert!(!should_skip(now(), stale.path()));
        fs::remove_file(tmp.path().join("DATA_VERSION")).unwrap();
        assert!(!should_skip(now(), tmp.path()));
        assert!(!should_skip(now(), &tmp.path().join("nope")));
    }

    #[test]
    fn force_never_consults_the_guard() {
        let tmp = populated_dir(Duration::from_secs(60));
        assert!(!should_download(false, now(), tmp.path()));
        assert!(should_download(true, now(), tmp.path()));
        assert!(should_download(false, now(), &tmp.path().join("nope")));
    }

    #[test]
    fn http_dates() {
        assert_eq!(
            http_date_to_ymd("Fri, 27 Nov 2026 17:38:22 GMT").as_deref(),
            Some("2026-11-27")
        );
        assert_eq!(
            http_date_to_ymd("Mon, 01 Mar 2027 00:00:00 GMT").as_deref(),
            Some("2027-03-01")
        );
        assert_eq!(http_date_to_ymd("yesterday"), None);
        assert_eq!(http_date_to_ymd("Fri, 32 Nov 2026 17:38:22 GMT"), None);
        assert_eq!(http_date_to_ymd("Fri, 31 Nov 2026 17:38:22 GMT"), None);
        assert_eq!(http_date_to_ymd("Fri, 27 Nov 2026 25:38:22 GMT"), None);
        assert_eq!(http_date_to_ymd("Fri, 27 Nov 2026 17:38:22 PST"), None);
    }

    #[test]
    fn newest_version_picks_the_latest_date() {
        let dates = vec![
            "Fri, 27 Nov 2026 17:38:22 GMT".to_string(),
            "Sat, 28 Nov 2026 01:00:00 GMT".to_string(),
        ];
        assert_eq!(newest_version(&dates, 0), "2026-11-28");
    }

    #[test]
    fn newest_version_falls_back_to_today() {
        assert_eq!(newest_version(&[], 1_795_834_862), "2026-11-28");
        assert_eq!(
            newest_version(&["garbage".to_string()], 1_795_834_862),
            "2026-11-28"
        );
    }

    #[test]
    fn gunzip_writes_the_original_bytes() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("x.csv");
        let original = b"a,b\r\n1,2\r\n".repeat(1000);
        let n = gunzip_to_file(&gz(&original)[..], &path, "x").unwrap();
        assert_eq!(n, original.len() as u64);
        assert_eq!(fs::read(&path).unwrap(), original);
    }

    #[test]
    fn gunzip_of_a_cut_stream_is_a_gzip_error() {
        let tmp = tempfile::tempdir().unwrap();
        let packed = gz(&b"a,b\r\n1,2\r\n".repeat(5000));
        let cut = &packed[..packed.len() / 2];
        let err = gunzip_to_file(cut, &tmp.path().join("x.csv"), "x").unwrap_err();
        assert!(
            matches!(err, FetchError::Gzip { ref file, .. } if file == "x"),
            "{err}"
        );
    }

    #[test]
    fn dump_folder_recogniser_accepts_only_dumps() {
        let tmp = populated_dir(Duration::from_secs(60));
        assert_eq!(is_dump_folder(tmp.path()), Ok(()));
        fs::write(tmp.path().join("notes.txt"), "mine").unwrap();
        assert_eq!(is_dump_folder(tmp.path()), Err("notes.txt".to_string()));
        fs::remove_file(tmp.path().join("notes.txt")).unwrap();
        fs::create_dir(tmp.path().join("parts.csv.d")).unwrap();
        assert!(is_dump_folder(tmp.path()).is_err());
    }

    #[test]
    fn fetch_refuses_a_folder_of_other_files() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("projects");
        fs::create_dir_all(dir.join("app")).unwrap();
        fs::write(dir.join("readme.md"), "mine").unwrap();
        let err = run(&FetchOptions {
            dir: dir.clone(),
            force: true,
        })
        .unwrap_err();
        assert!(
            matches!(err, FetchError::Swap(ref m) if m.contains("refusing to replace")),
            "{err}"
        );
        assert!(dir.join("readme.md").is_file() && dir.join("app").is_dir());
    }
}
