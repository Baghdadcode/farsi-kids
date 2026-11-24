use crate::auth::{self, AuthParent, MIN_PASSWORD_LEN, SESSION_DAYS};
use crate::error::{ApiError, ApiResult};
use crate::{AppState, CONSENT_VERSION};
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::Json;
use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Deserialize, ToSchema)]
pub struct RegisterRequest {
    pub email: String,
    /// Minst 10 tecken.
    pub password: String,
    /// Kontoinnehavaren måste godkänna villkor och integritetspolicy.
    pub accept_terms: bool,
    /// Måste vara `true`: jag är 13 år eller äldre (yngre barn får en profil
    /// i en vuxens konto i stället för ett eget konto).
    pub age_confirmed: bool,
    /// Hjälpspråk i gränssnittet: `sv` eller `en`.
    #[serde(default = "default_help_language")]
    pub help_language: String,
}

fn default_help_language() -> String {
    "sv".into()
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct PasswordRequest {
    /// Lösenordet eller vuxen-PIN:en.
    pub password: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct PinRequest {
    /// Ny PIN: 4–8 siffror.
    pub pin: String,
    /// Nuvarande lösenord eller PIN. Behövs inte för första PIN:en direkt efter inloggning.
    pub current: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateAccountRequest {
    pub help_language: Option<String>,
}

#[derive(Debug, Serialize, ToSchema, sqlx::FromRow)]
pub struct Parent {
    pub id: Uuid,
    pub email: String,
    pub help_language: String,
    pub terms_version: String,
    pub terms_accepted_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    /// Kontot har ett lösenord (annars loggar man in med Google/Apple).
    pub has_password: bool,
    /// Kontot har en vuxen-PIN.
    pub has_pin: bool,
    /// Kopplade inloggningar: `google`, `apple`.
    pub providers: Vec<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct SessionResponse {
    /// Skickas som `Authorization: Bearer <token>`.
    pub token: String,
    pub parent: Parent,
}

const PARENT_COLS: &str = "id, email, help_language, terms_version, terms_accepted_at, created_at,
    password_hash IS NOT NULL AS has_password, pin_hash IS NOT NULL AS has_pin,
    ARRAY(SELECT provider FROM identities i WHERE i.parent_id = parents.id ORDER BY provider) AS providers";

pub(crate) async fn create_session(state: &AppState, parent_id: Uuid) -> ApiResult<String> {
    let (token, hash) = auth::new_session_token();
    sqlx::query("INSERT INTO sessions (token_hash, parent_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))")
        .bind(hash)
        .bind(parent_id)
        .bind(SESSION_DAYS as i32)
        .execute(&state.pool)
        .await?;
    Ok(token)
}

pub(crate) async fn load_parent(state: &AppState, id: Uuid) -> ApiResult<Parent> {
    sqlx::query_as::<_, Parent>(&format!("SELECT {PARENT_COLS} FROM parents WHERE id = $1"))
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(ApiError::unauthorized)
}

fn check_help_language(l: &str) -> ApiResult<()> {
    if matches!(l, "sv" | "en") { Ok(()) } else { Err(ApiError::bad_request("help_language måste vara sv eller en")) }
}

/// Skapa konto (13 år eller äldre).
#[utoipa::path(post, path = "/api/v1/auth/register", tag = "auth", request_body = RegisterRequest,
    responses((status = 201, body = SessionResponse), (status = 400, body = crate::error::ErrorBody), (status = 409, body = crate::error::ErrorBody)))]
pub async fn register(State(state): State<AppState>, Json(req): Json<RegisterRequest>) -> ApiResult<(StatusCode, Json<SessionResponse>)> {
    if !req.accept_terms {
        return Err(ApiError::bad_request("Villkoren måste godkännas"));
    }
    if !req.age_confirmed {
        return Err(ApiError::bad_request("Du måste vara 13 år eller äldre för att skapa ett konto"));
    }
    let email = req.email.trim().to_lowercase();
    if !auth::validate_email(&email) {
        return Err(ApiError::bad_request("Ogiltig e-postadress"));
    }
    if req.password.chars().count() < MIN_PASSWORD_LEN {
        return Err(ApiError::bad_request(format!("Lösenordet måste ha minst {MIN_PASSWORD_LEN} tecken")));
    }
    check_help_language(&req.help_language)?;
    let hash = auth::hash_password(&req.password)?;
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO parents (id, email, password_hash, help_language, terms_version, terms_accepted_at) VALUES ($1, $2, $3, $4, $5, now())")
        .bind(id)
        .bind(&email)
        .bind(hash)
        .bind(&req.help_language)
        .bind(CONSENT_VERSION)
        .execute(&state.pool)
        .await
        .map_err(|e| match ApiError::from(e) {
            err if err.code == "conflict" => ApiError::conflict("Det finns redan ett konto med den e-postadressen"),
            err => err,
        })?;
    let token = create_session(&state, id).await?;
    Ok((StatusCode::CREATED, Json(SessionResponse { token, parent: load_parent(&state, id).await? })))
}

/// Logga in.
#[utoipa::path(post, path = "/api/v1/auth/login", tag = "auth", request_body = LoginRequest,
    responses((status = 200, body = SessionResponse), (status = 401, body = crate::error::ErrorBody)))]
pub async fn login(State(state): State<AppState>, Json(req): Json<LoginRequest>) -> ApiResult<Json<SessionResponse>> {
    let row: Option<(Uuid, Option<String>)> = sqlx::query_as("SELECT id, password_hash FROM parents WHERE lower(email) = lower($1)")
        .bind(req.email.trim())
        .fetch_optional(&state.pool)
        .await?;
    let id = match row {
        Some((id, Some(hash))) if auth::verify_password(&req.password, &hash) => id,
        _ => {
            return Err(ApiError::new(StatusCode::UNAUTHORIZED, "bad_credentials", "Fel e-post eller lösenord"));
        }
    };
    let token = create_session(&state, id).await?;
    Ok(Json(SessionResponse { token, parent: load_parent(&state, id).await? }))
}

/// Logga ut (tar bort sessionen).
#[utoipa::path(post, path = "/api/v1/auth/logout", tag = "auth", security(("bearer" = [])), responses((status = 204)))]
pub async fn logout(State(state): State<AppState>, _auth: AuthParent, headers: HeaderMap) -> ApiResult<StatusCode> {
    if let Some(token) = auth::bearer_token(&headers) {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1").bind(auth::hash_token(&token)).execute(&state.pool).await?;
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Vuxenspärr: bekräfta lösenordet eller PIN:en innan vuxenvyn öppnas från barnläget.
/// Efter 5 fel i rad låses spärren i 5 minuter (svar 429).
#[utoipa::path(post, path = "/api/v1/auth/verify", tag = "auth", security(("bearer" = [])), request_body = PasswordRequest,
    responses((status = 204), (status = 401, body = crate::error::ErrorBody), (status = 429, body = crate::error::ErrorBody)))]
pub async fn verify(State(state): State<AppState>, auth: AuthParent, Json(req): Json<PasswordRequest>) -> ApiResult<StatusCode> {
    check_password(&state, auth.parent_id, &req.password).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn check_password(state: &AppState, parent_id: Uuid, secret: &str) -> ApiResult<()> {
    let (password_hash, pin_hash, locked): (Option<String>, Option<String>, bool) = sqlx::query_as(
        "SELECT password_hash, pin_hash, coalesce(gate_locked_until > now(), false) FROM parents WHERE id = $1",
    )
    .bind(parent_id)
    .fetch_one(&state.pool)
    .await?;
    if locked {
        return Err(ApiError::new(StatusCode::TOO_MANY_REQUESTS, "locked", "För många försök. Vänta några minuter."));
    }
    let ok = [password_hash, pin_hash].iter().flatten().any(|hash| auth::verify_password(secret, hash));
    if ok {
        sqlx::query("UPDATE parents SET gate_failures = 0, gate_locked_until = NULL WHERE id = $1").bind(parent_id).execute(&state.pool).await?;
        Ok(())
    } else {
        sqlx::query(
            "UPDATE parents SET gate_failures = CASE WHEN gate_failures >= 4 THEN 0 ELSE gate_failures + 1 END,
                gate_locked_until = CASE WHEN gate_failures >= 4 THEN now() + interval '5 minutes' ELSE gate_locked_until END
             WHERE id = $1",
        )
        .bind(parent_id)
        .execute(&state.pool)
        .await?;
        Err(ApiError::new(StatusCode::UNAUTHORIZED, "bad_credentials", "Fel lösenord eller PIN"))
    }
}

/// Välj eller byt vuxen-PIN (4–8 siffror). Den första PIN:en kan väljas utan att ange
/// något annat direkt efter inloggning; annars krävs nuvarande lösenord eller PIN.
#[utoipa::path(put, path = "/api/v1/account/pin", tag = "account", security(("bearer" = [])), request_body = PinRequest,
    responses((status = 200, body = Parent), (status = 400, body = crate::error::ErrorBody), (status = 401, body = crate::error::ErrorBody)))]
pub async fn set_pin(State(state): State<AppState>, auth: AuthParent, Json(req): Json<PinRequest>) -> ApiResult<Json<Parent>> {
    if !auth::validate_pin(&req.pin) {
        return Err(ApiError::bad_request("PIN:en ska vara 4–8 siffror"));
    }
    let (has_secret,): (bool,) = sqlx::query_as("SELECT password_hash IS NOT NULL OR pin_hash IS NOT NULL FROM parents WHERE id = $1")
        .bind(auth.parent_id)
        .fetch_one(&state.pool)
        .await?;
    match &req.current {
        Some(current) => check_password(&state, auth.parent_id, current).await?,
        None if !has_secret && auth.fresh => {}
        None => return Err(ApiError::new(StatusCode::UNAUTHORIZED, "bad_credentials", "Ange nuvarande lösenord eller PIN")),
    }
    sqlx::query("UPDATE parents SET pin_hash = $1 WHERE id = $2")
        .bind(auth::hash_password(&req.pin)?)
        .bind(auth.parent_id)
        .execute(&state.pool)
        .await?;
    Ok(Json(load_parent(&state, auth.parent_id).await?))
}

/// Hämta kontot.
#[utoipa::path(get, path = "/api/v1/account", tag = "account", security(("bearer" = [])), responses((status = 200, body = Parent)))]
pub async fn get_account(State(state): State<AppState>, auth: AuthParent) -> ApiResult<Json<Parent>> {
    Ok(Json(load_parent(&state, auth.parent_id).await?))
}

/// Ändra inställningar.
#[utoipa::path(patch, path = "/api/v1/account", tag = "account", security(("bearer" = [])), request_body = UpdateAccountRequest,
    responses((status = 200, body = Parent)))]
pub async fn update_account(State(state): State<AppState>, auth: AuthParent, Json(req): Json<UpdateAccountRequest>) -> ApiResult<Json<Parent>> {
    if let Some(l) = &req.help_language {
        check_help_language(l)?;
        sqlx::query("UPDATE parents SET help_language = $1 WHERE id = $2").bind(l).bind(auth.parent_id).execute(&state.pool).await?;
    }
    Ok(Json(load_parent(&state, auth.parent_id).await?))
}

/// Radera kontot och ALL data (barnprofiler, framsteg, inspelningar, sessioner). Kan inte ångras.
/// Kräver lösenordet eller PIN:en.
#[utoipa::path(delete, path = "/api/v1/account", tag = "account", security(("bearer" = [])), request_body = PasswordRequest,
    responses((status = 204), (status = 401, body = crate::error::ErrorBody)))]
pub async fn delete_account(State(state): State<AppState>, auth: AuthParent, Json(req): Json<PasswordRequest>) -> ApiResult<StatusCode> {
    check_password(&state, auth.parent_id, &req.password).await?;
    // ON DELETE CASCADE tar bort sessioner, barn, framsteg och inspelningar.
    sqlx::query("DELETE FROM parents WHERE id = $1").bind(auth.parent_id).execute(&state.pool).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Serialize, ToSchema, sqlx::FromRow)]
pub struct ExportEvent {
    pub child_id: Uuid,
    pub kind: String,
    pub item_id: String,
    pub score: Option<i16>,
    pub local_date: NaiveDate,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ExportRecording {
    pub id: Uuid,
    pub item_id: Option<String>,
    pub custom_text: Option<String>,
    pub translit: Option<String>,
    pub speaker_label: String,
    pub mime_type: String,
    /// Ljudet som base64.
    pub audio_base64: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AccountExport {
    pub exported_at: DateTime<Utc>,
    pub parent: Parent,
    pub children: Vec<crate::routes::children::Child>,
    pub progress_events: Vec<ExportEvent>,
    pub recordings: Vec<ExportRecording>,
}

/// Dataportabilitet (GDPR art. 20): all lagrad data som JSON.
#[utoipa::path(get, path = "/api/v1/account/export", tag = "account", security(("bearer" = [])), responses((status = 200, body = AccountExport)))]
pub async fn export_account(State(state): State<AppState>, auth: AuthParent) -> ApiResult<Json<AccountExport>> {
    let parent = load_parent(&state, auth.parent_id).await?;
    let children = crate::routes::children::list_for_parent(&state, auth.parent_id).await?;
    let progress_events = sqlx::query_as::<_, ExportEvent>(
        "SELECT e.child_id, e.kind, e.item_id, e.score, e.local_date, e.created_at FROM progress_events e
         JOIN children c ON c.id = e.child_id WHERE c.parent_id = $1 ORDER BY e.id",
    )
    .bind(auth.parent_id)
    .fetch_all(&state.pool)
    .await?;
    #[allow(clippy::type_complexity)]
    let rows: Vec<(Uuid, Option<String>, Option<String>, Option<String>, String, String, Vec<u8>, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, item_id, custom_text, translit, speaker_label, mime_type, audio, created_at FROM recordings WHERE parent_id = $1 ORDER BY created_at",
    )
    .bind(auth.parent_id)
    .fetch_all(&state.pool)
    .await?;
    let recordings = rows
        .into_iter()
        .map(|(id, item_id, custom_text, translit, speaker_label, mime_type, audio, created_at)| ExportRecording {
            id, item_id, custom_text, translit, speaker_label, mime_type, audio_base64: STANDARD.encode(audio), created_at,
        })
        .collect();
    Ok(Json(AccountExport { exported_at: Utc::now(), parent, children, progress_events, recordings }))
}
