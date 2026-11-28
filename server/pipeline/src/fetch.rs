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

/// Most bytes one dump may unpack to. The biggest, inventory_parts, is about
/// 135 MB. The cap stops a hostile or broken response from filling the disk.
pub const MAX_UNPACKED: u64 = 1 << 30;

/// Per dump: the header columns `build` reads and a floor on the unpacked size.
/// The floors are roughly a tenth of the real sizes (2026-11), so a truncated
/// or near-empty download is refused while normal growth never trips them.
const DUMP_CHECKS: [(&str, &[&str], u64); 9] = [
    ("sets", &["set_num", "name", "year", "img_url"], 250_000),
    ("inventories", &["id", "version", "set_num"], 80_000),
    (
        "inventory_parts",
        &[
            "inventory_id",
            "part_num",
            "color_id",
            "quantity",
            "is_spare",
            "img_url",
        ],
        10_000_000,
    ),
    (
        "inventory_minifigs",
        &["inventory_id", "fig_num", "quantity"],
        40_000,
    ),
    (
        "inventory_sets",
        &["inventory_id", "set_num", "quantity"],
        8_000,
    ),
    ("parts", &["part_num", "name", "part_cat_id"], 500_000),
    ("part_categories", &["id", "name"], 500),
    ("colors", &["id", "name", "rgb", "is_trans"], 4_000),
    ("elements", &["element_id", "part_num", "color_id"], 250_000),
];

#[derive(Debug, thiserror::Error)]
pub enum FetchError {
    #[error("{file}.csv.gz: download failed ({msg})")]
    Http { file: String, msg: String },
    #[error("{file}.csv.gz: not a complete gzip file ({msg})")]
    Gzip { file: String, msg: String },
    #[error("{file}.csv.gz: unpacks to more than {limit} bytes; refusing to write it")]
    TooLarge { file: String, limit: u64 },
    #[error(
        "{file}.csv.gz: the download does not look like the real dump ({msg}); the existing dumps were kept"
    )]
    Implausible { file: String, msg: String },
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
        let path = tmp.path().join(format!("{name}.csv"));
        let bytes = gunzip_to_file(reader, &path, name, MAX_UNPACKED)?;
        check_dump(&path, name, bytes)?;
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
/// More than `limit` unpacked bytes is `TooLarge`.
pub fn gunzip_to_file(
    reader: impl Read,
    path: &Path,
    file: &str,
    limit: u64,
) -> Result<u64, FetchError> {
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
        total += n as u64;
        if total > limit {
            return Err(FetchError::TooLarge {
                file: file.to_string(),
                limit,
            });
        }
        out.write_all(&buf[..n])
            .map_err(|e| FetchError::io(path, e))?;
    }
    out.flush().map_err(|e| FetchError::io(path, e))?;
    Ok(total)
}

/// A complete gzip stream can still hold nothing useful, such as zero bytes or an
/// error page. Requires the unpacked file to be at least the floor for its dump,
/// to carry every column `build` reads, and to have a data row.
fn check_dump(path: &Path, file: &str, bytes: u64) -> Result<(), FetchError> {
    let bad = |msg: String| FetchError::Implausible {
        file: file.to_string(),
        msg,
    };
    let Some((_, columns, floor)) = DUMP_CHECKS.iter().find(|(name, _, _)| *name == file) else {
        return Err(bad("no checks defined for this file".to_string()));
    };
    if bytes == 0 {
        return Err(bad("it unpacks to an empty file".to_string()));
    }
    if bytes < *floor {
        return Err(bad(format!(
            "it unpacks to only {bytes} bytes; at least {floor} are expected"
        )));
    }
    let mut reader = csv::Reader::from_path(path).map_err(|e| bad(e.to_string()))?;
    let headers = reader.headers().map_err(|e| bad(e.to_string()))?.clone();
    for column in *columns {
        if !headers.iter().any(|h| h == *column) {
            return Err(bad(format!("the header has no `{column}` column")));
        }
    }
    match reader.records().next() {
        Some(Ok(_)) => Ok(()),
        Some(Err(e)) => Err(bad(e.to_string())),
        None => Err(bad("it has a header but no data rows".to_string())),
    }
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
/// and DATA_VERSION are present and every file is non-empty and less than 24
/// hours old.
pub fn should_skip(now: SystemTime, dir: &Path) -> bool {
    let files: Vec<Option<SystemTime>> = FILES
        .iter()
        .map(|name| {
            // An empty file is never fresh: it is what a bad download leaves behind.
            fs::metadata(dir.join(format!("{name}.csv")))
                .ok()
                .filter(|m| m.len() > 0)
                .and_then(|m| m.modified().ok())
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
            let mut f = File::create(tmp.path().join(format!("{name}.csv"))).unwrap();
            f.write_all(b"id\r\n1\r\n").unwrap();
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
        let n = gunzip_to_file(&gz(&original)[..], &path, "x", MAX_UNPACKED).unwrap();
        assert_eq!(n, original.len() as u64);
        assert_eq!(fs::read(&path).unwrap(), original);
    }

    #[test]
    fn gunzip_of_a_cut_stream_is_a_gzip_error() {
        let tmp = tempfile::tempdir().unwrap();
        let packed = gz(&b"a,b\r\n1,2\r\n".repeat(5000));
        let cut = &packed[..packed.len() / 2];
        let err = gunzip_to_file(cut, &tmp.path().join("x.csv"), "x", MAX_UNPACKED).unwrap_err();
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

    #[test]
    fn an_empty_file_is_never_fresh() {
        let tmp = populated_dir(Duration::from_secs(60));
        assert!(should_skip(now(), tmp.path()));
        File::create(tmp.path().join("parts.csv")).unwrap();
        assert!(!should_skip(now(), tmp.path()));
    }

    #[test]
    fn dump_checks_cover_every_file_in_order() {
        let names: Vec<&str> = DUMP_CHECKS.iter().map(|(n, _, _)| *n).collect();
        assert_eq!(names, FILES);
    }

    #[test]
    fn gunzip_of_an_empty_stream_is_ok_zero_but_check_dump_refuses_it() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("parts.csv");
        let n = gunzip_to_file(&gz(b"")[..], &path, "parts", MAX_UNPACKED).unwrap();
        assert_eq!(n, 0);
        let err = check_dump(&path, "parts", n).unwrap_err();
        assert!(
            matches!(err, FetchError::Implausible { ref msg, .. } if msg.contains("empty")),
            "{err}"
        );
    }

    #[test]
    fn check_dump_refuses_small_headerless_and_rowless_files() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("part_categories.csv");
        let floor = 500usize;
        let check = |text: &str| {
            fs::write(&path, text).unwrap();
            check_dump(&path, "part_categories", text.len() as u64)
        };
        let message = |r: Result<(), FetchError>| match r.unwrap_err() {
            FetchError::Implausible { msg, .. } => msg,
            other => panic!("{other}"),
        };

        assert!(message(check("id,name\r\n1,Baseplates\r\n")).contains("only"));

        let pad = "x".repeat(floor);
        let html = format!("<html><body>{pad}</body></html>\r\n<p>x</p>");
        assert!(message(check(&html)).contains("no `id` column"));

        let header_only = format!("id,name,{pad}\r\n");
        assert!(message(check(&header_only)).contains("no data rows"));

        let rows = format!("id,name\r\n1,{pad}\r\n");
        assert!(check(&rows).is_ok());
    }

    #[test]
    fn gunzip_stops_at_the_size_cap() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("x.csv");
        let big = vec![b'a'; 1_000_000];
        let err = gunzip_to_file(&gz(&big)[..], &path, "x", 100_000).unwrap_err();
        assert!(
            matches!(err, FetchError::TooLarge { ref file, limit } if file == "x" && limit == 100_000),
            "{err}"
        );
        assert!(fs::metadata(&path).unwrap().len() <= 100_000);
        // Exactly at the cap is allowed.
        assert_eq!(
            gunzip_to_file(&gz(&big[..100_000])[..], &path, "x", 100_000).unwrap(),
            100_000
        );
    }
}
