use crate::auth::{self, AuthAccount, MIN_PASSWORD_LEN, SESSION_DAYS};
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
    /// Personen måste godkänna villkor och integritetspolicy.
    pub accept_terms: bool,
    /// `under10`, `10-12` eller `13plus`. Styr svårighetsgraden; under 13 krävs `guardian_consent`.
    pub age_group: String,
    /// Måste vara `true` när `age_group` är under 13: en vårdnadshavare samtycker till att
    /// barnet har ett konto (GDPR art. 8). Ignoreras för `13plus`.
    #[serde(default)]
    pub guardian_consent: bool,
    /// Vad appen ska kalla personen (smeknamn går bra), 0–30 tecken.
    #[serde(default)]
    pub nickname: String,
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
pub struct DeleteAccountRequest {
    /// Kontots lösenord. Konton utan lösenord (Google/Apple) behöver i stället ha loggat in
    /// för mindre än 15 minuter sedan.
    pub password: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateAccountRequest {
    pub help_language: Option<String>,
    pub nickname: Option<String>,
    pub age_group: Option<String>,
    /// Krävs om `age_group` ändras till under 13 och kontot saknar samtycke.
    #[serde(default)]
    pub guardian_consent: bool,
}

/// Ett konto = en person som lär sig.
#[derive(Debug, Serialize, ToSchema, sqlx::FromRow)]
pub struct Account {
    pub id: Uuid,
    pub email: String,
    /// Vad appen kallar personen (kan vara tomt).
    pub nickname: String,
    /// `under10`, `10-12` eller `13plus`.
    pub age_group: String,
    /// Språket som lärs, t.ex. `fa-IR`.
    pub language_code: String,
    pub help_language: String,
    pub terms_version: String,
    pub terms_accepted_at: DateTime<Utc>,
    /// När en vårdnadshavare samtyckte (bara för konton under 13 år).
    pub guardian_consent_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    /// Kontot har ett lösenord (annars loggar man in med Google/Apple).
    pub has_password: bool,
    /// Kopplade inloggningar: `google`, `apple`.
    pub providers: Vec<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct SessionResponse {
    /// Skickas som `Authorization: Bearer <token>`.
    pub token: String,
    pub account: Account,
}

const ACCOUNT_COLS: &str = "id, email, nickname, age_group, language_code, help_language, terms_version, terms_accepted_at,
    guardian_consent_at, created_at, password_hash IS NOT NULL AS has_password,
    ARRAY(SELECT provider FROM identities i WHERE i.account_id = accounts.id ORDER BY provider) AS providers";

pub const AGE_GROUPS: [&str; 3] = ["under10", "10-12", "13plus"];

/// Kontrollerar åldersgruppen. Under 13 år krävs vårdnadshavarens samtycke.
pub(crate) fn check_age(age_group: &str, guardian_consent: bool) -> ApiResult<()> {
    if !AGE_GROUPS.contains(&age_group) {
        return Err(ApiError::bad_request("age_group måste vara under10, 10-12 eller 13plus"));
    }
    if age_group != "13plus" && !guardian_consent {
        return Err(ApiError::bad_request("Under 13 år krävs samtycke från en vårdnadshavare"));
    }
    Ok(())
}

pub(crate) fn clean_nickname(n: &str) -> ApiResult<String> {
    let n = n.trim();
    if n.chars().count() > 30 {
        return Err(ApiError::bad_request("Namnet får vara högst 30 tecken"));
    }
    Ok(n.to_string())
}

pub(crate) async fn create_session(state: &AppState, account_id: Uuid) -> ApiResult<String> {
    let (token, hash) = auth::new_session_token();
    sqlx::query("INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))")
        .bind(hash)
        .bind(account_id)
        .bind(SESSION_DAYS as i32)
        .execute(&state.pool)
        .await?;
    Ok(token)
}

pub(crate) async fn load_account(state: &AppState, id: Uuid) -> ApiResult<Account> {
    sqlx::query_as::<_, Account>(&format!("SELECT {ACCOUNT_COLS} FROM accounts WHERE id = $1"))
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(ApiError::unauthorized)
}

fn check_help_language(l: &str) -> ApiResult<()> {
    if matches!(l, "sv" | "en") { Ok(()) } else { Err(ApiError::bad_request("help_language måste vara sv eller en")) }
}

/// Skapa konto. Under 13 år krävs vårdnadshavarens samtycke.
#[utoipa::path(post, path = "/api/v1/auth/register", tag = "auth", request_body = RegisterRequest,
    responses((status = 201, body = SessionResponse), (status = 400, body = crate::error::ErrorBody), (status = 409, body = crate::error::ErrorBody)))]
pub async fn register(State(state): State<AppState>, Json(req): Json<RegisterRequest>) -> ApiResult<(StatusCode, Json<SessionResponse>)> {
    if !req.accept_terms {
        return Err(ApiError::bad_request("Villkoren måste godkännas"));
    }
    check_age(&req.age_group, req.guardian_consent)?;
    let nickname = clean_nickname(&req.nickname)?;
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
    sqlx::query(
        "INSERT INTO accounts (id, email, password_hash, nickname, age_group, guardian_consent_at, help_language, terms_version, terms_accepted_at)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = '13plus' THEN NULL ELSE now() END, $6, $7, now())",
    )
        .bind(id)
        .bind(&email)
        .bind(hash)
        .bind(&nickname)
        .bind(&req.age_group)
        .bind(&req.help_language)
        .bind(CONSENT_VERSION)
        .execute(&state.pool)
        .await
        .map_err(|e| match ApiError::from(e) {
            err if err.code == "conflict" => ApiError::conflict("Det finns redan ett konto med den e-postadressen"),
            err => err,
        })?;
    let token = create_session(&state, id).await?;
    Ok((StatusCode::CREATED, Json(SessionResponse { token, account: load_account(&state, id).await? })))
}

/// Logga in.
#[utoipa::path(post, path = "/api/v1/auth/login", tag = "auth", request_body = LoginRequest,
    responses((status = 200, body = SessionResponse), (status = 401, body = crate::error::ErrorBody)))]
pub async fn login(State(state): State<AppState>, Json(req): Json<LoginRequest>) -> ApiResult<Json<SessionResponse>> {
    let row: Option<(Uuid, Option<String>)> = sqlx::query_as("SELECT id, password_hash FROM accounts WHERE lower(email) = lower($1)")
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
    Ok(Json(SessionResponse { token, account: load_account(&state, id).await? }))
}

/// Logga ut (tar bort sessionen).
#[utoipa::path(post, path = "/api/v1/auth/logout", tag = "auth", security(("bearer" = [])), responses((status = 204)))]
pub async fn logout(State(state): State<AppState>, _auth: AuthAccount, headers: HeaderMap) -> ApiResult<StatusCode> {
    if let Some(token) = auth::bearer_token(&headers) {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1").bind(auth::hash_token(&token)).execute(&state.pool).await?;
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Hämta kontot.
#[utoipa::path(get, path = "/api/v1/account", tag = "account", security(("bearer" = [])), responses((status = 200, body = Account)))]
pub async fn get_account(State(state): State<AppState>, auth: AuthAccount) -> ApiResult<Json<Account>> {
    Ok(Json(load_account(&state, auth.account_id).await?))
}

/// Ändra inställningar: språk, namn och åldersgrupp.
#[utoipa::path(patch, path = "/api/v1/account", tag = "account", security(("bearer" = [])), request_body = UpdateAccountRequest,
    responses((status = 200, body = Account), (status = 400, body = crate::error::ErrorBody)))]
pub async fn update_account(State(state): State<AppState>, auth: AuthAccount, Json(req): Json<UpdateAccountRequest>) -> ApiResult<Json<Account>> {
    let current = load_account(&state, auth.account_id).await?;
    if let Some(l) = &req.help_language {
        check_help_language(l)?;
    }
    let nickname = req.nickname.as_deref().map(clean_nickname).transpose()?;
    if let Some(a) = &req.age_group {
        // Samtycke som redan lämnats räcker; annars måste det lämnas nu.
        check_age(a, req.guardian_consent || current.guardian_consent_at.is_some())?;
    }
    sqlx::query(
        "UPDATE accounts SET help_language = coalesce($1, help_language), nickname = coalesce($2, nickname),
            age_group = coalesce($3, age_group),
            guardian_consent_at = CASE WHEN coalesce($3, age_group) = '13plus' THEN guardian_consent_at ELSE coalesce(guardian_consent_at, now()) END
         WHERE id = $4",
    )
    .bind(&req.help_language)
    .bind(nickname)
    .bind(&req.age_group)
    .bind(auth.account_id)
    .execute(&state.pool)
    .await?;
    Ok(Json(load_account(&state, auth.account_id).await?))
}

/// Radera kontot och ALL data (framsteg, inspelningar, sessioner). Kan inte ångras.
/// Kräver lösenordet, eller för konton utan lösenord en inloggning de senaste 15 minuterna.
#[utoipa::path(delete, path = "/api/v1/account", tag = "account", security(("bearer" = [])), request_body = DeleteAccountRequest,
    responses((status = 204), (status = 401, body = crate::error::ErrorBody)))]
pub async fn delete_account(State(state): State<AppState>, auth: AuthAccount, Json(req): Json<DeleteAccountRequest>) -> ApiResult<StatusCode> {
    let (hash,): (Option<String>,) = sqlx::query_as("SELECT password_hash FROM accounts WHERE id = $1")
        .bind(auth.account_id)
        .fetch_one(&state.pool)
        .await?;
    match hash {
        Some(hash) if !req.password.as_deref().is_some_and(|p| auth::verify_password(p, &hash)) => {
            return Err(ApiError::new(StatusCode::UNAUTHORIZED, "bad_credentials", "Fel lösenord"));
        }
        None if !auth.fresh => {
            return Err(ApiError::new(StatusCode::UNAUTHORIZED, "reauth", "Logga in igen för att radera kontot"));
        }
        _ => {}
    }
    // ON DELETE CASCADE tar bort sessioner, framsteg, inspelningar och kopplade inloggningar.
    sqlx::query("DELETE FROM accounts WHERE id = $1").bind(auth.account_id).execute(&state.pool).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Serialize, ToSchema, sqlx::FromRow)]
pub struct ExportEvent {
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
    pub account: Account,
    pub progress_events: Vec<ExportEvent>,
    pub recordings: Vec<ExportRecording>,
}

/// Dataportabilitet (GDPR art. 20): all lagrad data som JSON.
#[utoipa::path(get, path = "/api/v1/account/export", tag = "account", security(("bearer" = [])), responses((status = 200, body = AccountExport)))]
pub async fn export_account(State(state): State<AppState>, auth: AuthAccount) -> ApiResult<Json<AccountExport>> {
    let account = load_account(&state, auth.account_id).await?;
    let progress_events = sqlx::query_as::<_, ExportEvent>(
        "SELECT kind, item_id, score, local_date, created_at FROM progress_events WHERE account_id = $1 ORDER BY id",
    )
    .bind(auth.account_id)
    .fetch_all(&state.pool)
    .await?;
    #[allow(clippy::type_complexity)]
    let rows: Vec<(Uuid, Option<String>, Option<String>, Option<String>, String, String, Vec<u8>, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, item_id, custom_text, translit, speaker_label, mime_type, audio, created_at FROM recordings WHERE account_id = $1 ORDER BY created_at",
    )
    .bind(auth.account_id)
    .fetch_all(&state.pool)
    .await?;
    let recordings = rows
        .into_iter()
        .map(|(id, item_id, custom_text, translit, speaker_label, mime_type, audio, created_at)| ExportRecording {
            id, item_id, custom_text, translit, speaker_label, mime_type, audio_base64: STANDARD.encode(audio), created_at,
        })
        .collect();
    Ok(Json(AccountExport { exported_at: Utc::now(), account, progress_events, recordings }))
}
