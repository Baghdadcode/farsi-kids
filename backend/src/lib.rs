pub mod auth;
pub mod content;
pub mod domain;
pub mod error;
pub mod oauth;
pub mod routes;

use axum::extract::DefaultBodyLimit;
use axum::routing::{delete, get, patch, post, put};
use axum::{Json, Router};
use sqlx::PgPool;
use std::sync::Arc;
use utoipa::openapi::security::{HttpAuthScheme, HttpBuilder, SecurityScheme};
use utoipa::{Modify, OpenApi};

/// Version av villkor/samtyckestext som föräldern godkänner.
pub const CONSENT_VERSION: &str = "2026-11-v1";

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub content: Arc<content::Content>,
    /// Inloggning med Google/Apple (avstängd om inget är inställt).
    pub oauth: Arc<oauth::OAuthConfig>,
    /// HTTP-klient för anrop till Google/Apple.
    pub http: reqwest::Client,
}

impl AppState {
    pub fn new(pool: PgPool, content: content::Content, oauth: oauth::OAuthConfig) -> Self {
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .expect("HTTP-klient");
        AppState { pool, content: Arc::new(content), oauth: Arc::new(oauth), http }
    }
}

struct BearerAuth;
impl Modify for BearerAuth {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        let components = openapi.components.get_or_insert_with(Default::default);
        components.add_security_scheme("bearer", SecurityScheme::Http(HttpBuilder::new().scheme(HttpAuthScheme::Bearer).build()));
    }
}

#[derive(OpenApi)]
#[openapi(
    info(title = "Farsi för barn – API", version = "0.1.0",
        description = "REST/JSON-API för en app som lär barn (6–15 år) att läsa och skriva persiska. Vuxna (13+) har konton, med lösenord eller Google/Apple; barn har profiler utan inloggning."),
    paths(
        health,
        routes::account::register, routes::account::login, routes::account::logout, routes::account::verify,
        routes::oauth::providers, routes::oauth::start, routes::oauth::callback_get, routes::oauth::callback_post,
        routes::account::get_account, routes::account::update_account, routes::account::delete_account, routes::account::export_account, routes::account::set_pin,
        routes::children::list, routes::children::create, routes::children::update, routes::children::delete,
        routes::children::record_event, routes::children::summary,
        routes::recordings::list, routes::recordings::upload, routes::recordings::audio, routes::recordings::delete,
        routes::content::languages, routes::content::ui, routes::content::alphabet, routes::content::words, routes::content::sentences, routes::content::stories, routes::content::path, routes::content::audio,
    ),
    modifiers(&BearerAuth),
    tags(
        (name = "auth", description = "Inloggning (lösenord, Google, Apple)"),
        (name = "account", description = "Konto, export och radering (GDPR)"),
        (name = "children", description = "Barnprofiler"),
        (name = "progress", description = "Framsteg, serier och belöningar"),
        (name = "family", description = "Släktläge: inspelningar"),
        (name = "content", description = "Läromedel (från /content)"),
    )
)]
pub struct ApiDoc;

#[derive(serde::Serialize, utoipa::ToSchema)]
pub struct Health {
    pub status: &'static str,
    pub content_review_backlog: usize,
}

/// Hälsokontroll.
#[utoipa::path(get, path = "/api/health", tag = "content", responses((status = 200, body = Health)))]
pub async fn health(axum::extract::State(state): axum::extract::State<AppState>) -> Json<Health> {
    Json(Health { status: "ok", content_review_backlog: state.content.review_backlog() })
}

pub fn router(state: AppState) -> Router {
    use routes::{account, children, content, oauth, recordings};
    let api = Router::new()
        .route("/auth/register", post(account::register))
        .route("/auth/login", post(account::login))
        .route("/auth/logout", post(account::logout))
        .route("/auth/verify", post(account::verify))
        .route("/auth/providers", get(oauth::providers))
        .route("/auth/oauth/{provider}/start", get(oauth::start))
        .route("/auth/oauth/{provider}/callback", get(oauth::callback_get).post(oauth::callback_post))
        .route("/account/pin", put(account::set_pin))
        .route("/account", get(account::get_account).patch(account::update_account).delete(account::delete_account))
        .route("/account/export", get(account::export_account))
        .route("/children", get(children::list).post(children::create))
        .route("/children/{id}", patch(children::update).delete(children::delete))
        .route("/children/{id}/events", post(children::record_event))
        .route("/children/{id}/summary", get(children::summary))
        .route("/recordings", get(recordings::list).post(recordings::upload))
        .route("/recordings/{id}", delete(recordings::delete))
        .route("/recordings/{id}/audio", get(recordings::audio))
        .route("/content/languages", get(content::languages))
        .route("/content/ui", get(content::ui))
        .route("/content/{lang}/alphabet", get(content::alphabet))
        .route("/content/{lang}/words", get(content::words))
        .route("/content/{lang}/sentences", get(content::sentences))
        .route("/content/{lang}/stories", get(content::stories))
        .route("/content/{lang}/path", get(content::path))
        .route("/content/{lang}/audio/{file}", get(content::audio));

    Router::new()
        .nest("/api/v1", api)
        .route("/api/health", get(health))
        .route("/api/openapi.json", get(|| async { Json(ApiDoc::openapi()) }))
        .layer(DefaultBodyLimit::max(recordings_body_limit()))
        .with_state(state)
}

fn recordings_body_limit() -> usize {
    routes::recordings::MAX_AUDIO_BYTES + 64 * 1024
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn openapi_spec_lists_all_main_endpoints() {
        let spec = serde_json::to_value(ApiDoc::openapi()).unwrap();
        let paths = spec["paths"].as_object().unwrap();
        for p in [
            "/api/v1/auth/register",
            "/api/v1/children/{id}/summary",
            "/api/v1/recordings",
            "/api/v1/content/{lang}/alphabet",
            "/api/v1/account/export",
        ] {
            assert!(paths.contains_key(p), "saknar {p}");
        }
        assert!(spec["components"]["securitySchemes"]["bearer"].is_object());
    }

    #[test]
    fn committed_openapi_file_is_up_to_date() {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../docs/openapi.json");
        let current = serde_json::to_value(ApiDoc::openapi()).unwrap();
        let committed: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap_or_default()).unwrap_or_default();
        assert_eq!(committed, current, "docs/openapi.json är inaktuell: kör `cargo run -- --openapi > ../docs/openapi.json`");
    }
}
