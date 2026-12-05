//! The sync service binary: config from the environment, one SQLite file, Axum on
//! `SYNC_BIND`, graceful shutdown on SIGTERM so a redeploy does not cut a transaction.
//!
//! `rummage-sync backup` and `rummage-sync cleanup` run one housekeeping job against the
//! configured paths and exit (for an operator inside the container); no argument serves.

use std::net::SocketAddr;
use std::process::ExitCode;

use rummage_sync::api::{AppState, router};
use rummage_sync::config::Config;
use rummage_sync::jobs::{BACKUP_KEEP, run_backup, run_cleanup, spawn_jobs};
use rummage_sync::limits::spawn_housekeeping;
use rummage_sync::store::Store;
use time::OffsetDateTime;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> ExitCode {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.as_slice() {
        [] => run().await,
        [cmd] if cmd == "backup" => backup_once(),
        [cmd] if cmd == "cleanup" => cleanup_once(),
        _ => Err("usage: rummage-sync [backup | cleanup]".to_string()),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            tracing::error!("{message}");
            ExitCode::FAILURE
        }
    }
}

/// `rummage-sync backup`: write today's snapshot, print its path.
fn backup_once() -> Result<(), String> {
    let cfg = Config::from_env()?;
    if !cfg.db_path.exists() {
        return Err(format!("no database at {}", cfg.db_path.display()));
    }
    let today = OffsetDateTime::now_utc().date();
    let path = run_backup(&cfg.db_path, &cfg.backup_dir, today, BACKUP_KEEP)
        .map_err(|e| format!("backup failed: {e}"))?;
    println!("{}", path.display());
    Ok(())
}

/// `rummage-sync cleanup`: delete the documents unused for 18 months, print how many.
fn cleanup_once() -> Result<(), String> {
    let cfg = Config::from_env()?;
    let conn = Store::open(&cfg.db_path).map_err(|e| format!("cannot open the database: {e}"))?;
    let deleted = run_cleanup(&conn, OffsetDateTime::now_utc())
        .map_err(|e| format!("cleanup failed: {e}"))?;
    println!("{deleted}");
    Ok(())
}

async fn run() -> Result<(), String> {
    let cfg = Config::from_env()?;
    if cfg.invite_code.is_none() {
        tracing::warn!(
            "SYNC_INVITE_CODE is not set: new sync keys are refused, existing keys keep syncing"
        );
    }
    if let Some(dir) = cfg.db_path.parent() {
        std::fs::create_dir_all(dir)
            .map_err(|e| format!("cannot create the data directory: {e}"))?;
    }
    let conn = Store::open(&cfg.db_path).map_err(|e| format!("cannot open the database: {e}"))?;
    let bind = cfg.bind;
    spawn_jobs(&cfg);
    let state = AppState::new(conn, cfg);
    spawn_housekeeping(state.limiters.clone());
    let app = router(state);

    let listener = tokio::net::TcpListener::bind(bind)
        .await
        .map_err(|e| format!("cannot listen on {bind}: {e}"))?;
    tracing::info!(%bind, "rummage-sync listening");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
    .map_err(|e| format!("server error: {e}"))
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut sig) => {
                sig.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
}
