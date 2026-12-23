//! Tilmaç HTTP server entrypoint (Axum on Tokio, listening on 0.0.0.0:$PORT,
//! defaulting to port 80 for Vercel Container Runtime with graceful SIGTERM drain).

use std::env;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Instant;

use tilmac::sqlite_lexicon::SqliteLexicon;
use tilmac::web::{AppState, build_router};

#[tokio::main]
async fn main() {
    let boot = Instant::now();
    let db = Arc::new(SqliteLexicon::open_default().unwrap_or_else(|err| {
        eprintln!("Failed to open SQLite lexicon: {err}");
        std::process::exit(1);
    }));

    let stats = db.stats();
    let state = AppState::new(db.clone());
    let app = build_router(state);

    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(80);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .unwrap_or_else(|err| {
            eprintln!("Failed to bind {addr}: {err}");
            std::process::exit(1);
        });

    eprintln!(
        "tilmac ready on http://{addr} in {:.1}ms (version={}, pairs={}, headwords={})",
        boot.elapsed().as_secs_f64() * 1000.0,
        stats.version,
        stats.pairs_count,
        stats.headwords_count,
    );

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("axum serve");
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}
