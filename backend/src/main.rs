use farsi_backend::{content::Content, oauth::OAuthConfig, router, ApiDoc, AppState};
use sqlx::postgres::PgPoolOptions;
use std::path::PathBuf;
use tower_http::trace::TraceLayer;
use utoipa::OpenApi;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if std::env::args().any(|a| a == "--openapi") {
        println!("{}", serde_json::to_string_pretty(&ApiDoc::openapi())?);
        return Ok(());
    }

    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,tower_http=info".into()))
        .init();

    let content_dir = PathBuf::from(std::env::var("CONTENT_DIR").unwrap_or_else(|_| "../content".into()));
    let content = Content::load(&content_dir)?;
    tracing::info!(backlog = content.review_backlog(), "innehåll laddat; objekt som väntar på granskning");

    let database_url = std::env::var("DATABASE_URL").map_err(|_| "DATABASE_URL saknas")?;
    let pool = PgPoolOptions::new().max_connections(10).connect(&database_url).await?;
    sqlx::migrate!("./migrations").run(&pool).await?;

    // Rensa utgångna sessioner vid start (minimal data).
    sqlx::query("DELETE FROM sessions WHERE expires_at < now()").execute(&pool).await?;

    sqlx::query("DELETE FROM oauth_states WHERE expires_at < now()").execute(&pool).await?;

    let oauth = OAuthConfig::from_env();
    tracing::info!(google = oauth.google.is_some(), apple = oauth.apple.is_some(), public_url = %oauth.public_url, "inloggningssätt");
    let state = AppState::new(pool, content, oauth);
    let app = router(state).layer(TraceLayer::new_for_http());

    let addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:8000".into());
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    tracing::info!(%addr, "lyssnar");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
