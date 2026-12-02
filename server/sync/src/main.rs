//! The sync service binary: config from the environment, one SQLite file, Axum on
//! `SYNC_BIND`, graceful shutdown on SIGTERM so a redeploy does not cut a transaction.

use std::net::SocketAddr;
use std::process::ExitCode;

use rummage_sync::api::{AppState, router};
use rummage_sync::config::Config;
use rummage_sync::limits::spawn_housekeeping;
use rummage_sync::store::Store;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> ExitCode {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            tracing::error!("{message}");
            ExitCode::FAILURE
        }
    }
}

async fn run() -> Result<(), String> {
    let cfg = Config::from_env()?;
    if let Some(dir) = cfg.db_path.parent() {
        std::fs::create_dir_all(dir)
            .map_err(|e| format!("cannot create the data directory: {e}"))?;
    }
    let conn = Store::open(&cfg.db_path).map_err(|e| format!("cannot open the database: {e}"))?;
    let bind = cfg.bind;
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
