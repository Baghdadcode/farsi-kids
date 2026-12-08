//! Inloggning med Google eller Apple. Se `crate::oauth` för själva protokollet.
//!
//! 1. Appen skickar webbläsaren till `/api/v1/auth/oauth/{provider}/start`.
//! 2. Servern sparar state, nonce och PKCE-verifierare (bara hash av state) och skickar
//!    vidare till leverantören.
//! 3. Leverantören skickar tillbaka till `/callback`. Servern kontrollerar allt, skapar en
//!    session och skickar webbläsaren till `/account#token=…` (fragmentet når aldrig servern
//!    och skickas inte vidare i Referer).

use crate::auth;
use crate::error::{ApiError, ApiResult};
use crate::oauth::{random_token, Identity};
use crate::routes::account::{check_age, clean_nickname, create_session};
use crate::{AppState, CONSENT_VERSION};
use axum::extract::{Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::{Form, Json};
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

#[derive(Debug, Serialize, ToSchema)]
pub struct AuthProviders {
    pub google: bool,
    pub apple: bool,
}

/// Vilka inloggningssätt som är påslagna på den här servern.
#[utoipa::path(get, path = "/api/v1/auth/providers", tag = "auth", responses((status = 200, body = AuthProviders)))]
pub async fn providers(State(state): State<AppState>) -> Json<AuthProviders> {
    Json(AuthProviders { google: state.oauth.google.is_some(), apple: state.oauth.apple.is_some() })
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct StartParams {
    /// `true` när användaren har godkänt villkoren (krävs för att skapa ett nytt konto).
    #[serde(default)]
    pub consent: bool,
    /// Hjälpspråk för ett nytt konto: `sv` eller `en`.
    pub lang: Option<String>,
    /// Åldersgrupp för ett nytt konto: `under10`, `10-12` eller `13plus` (standard).
    pub age: Option<String>,
    /// Vårdnadshavarens samtycke (krävs för ett nytt konto under 13 år).
    #[serde(default)]
    pub guardian: bool,
    /// Vad appen ska kalla personen (nytt konto).
    pub name: Option<String>,
}

/// Börja logga in med Google eller Apple: skickar webbläsaren vidare (303) till leverantören.
#[utoipa::path(get, path = "/api/v1/auth/oauth/{provider}/start", tag = "auth",
    params(("provider" = String, Path, description = "`google` eller `apple`"), StartParams),
    responses((status = 303, description = "Vidare till leverantörens inloggning"), (status = 404, body = crate::error::ErrorBody)))]
pub async fn start(State(state): State<AppState>, Path(provider): Path<String>, Query(params): Query<StartParams>) -> ApiResult<Response> {
    let p = state.oauth.provider(&provider).ok_or_else(ApiError::not_found)?;
    let help_language = match params.lang.as_deref() {
        Some("en") => "en",
        _ => "sv",
    };
    let age_group = params.age.as_deref().unwrap_or("13plus");
    let nickname = clean_nickname(params.name.as_deref().unwrap_or(""))?;
    if params.consent {
        check_age(age_group, params.guardian)?;
    }
    let (state_token, nonce, verifier) = (random_token(), random_token(), random_token());
    sqlx::query("DELETE FROM oauth_states WHERE expires_at < now()").execute(&state.pool).await?;
    sqlx::query(
        "INSERT INTO oauth_states (state_hash, provider, nonce, code_verifier, consent, help_language, nickname, age_group, guardian_consent, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + interval '10 minutes')",
    )
    .bind(auth::hash_token(&state_token))
    .bind(p.name)
    .bind(&nonce)
    .bind(&verifier)
    .bind(params.consent)
    .bind(help_language)
    .bind(&nickname)
    .bind(age_group)
    .bind(params.guardian)
    .execute(&state.pool)
    .await?;
    let url = p.authorize_url(&state.oauth.redirect_uri(p.name), &state_token, &nonce, &verifier);
    Ok(see_other(&url))
}

#[derive(Debug, Deserialize, IntoParams, ToSchema)]
pub struct CallbackParams {
    pub code: Option<String>,
    pub state: Option<String>,
    /// Sätts av leverantören om användaren avbröt.
    pub error: Option<String>,
}

/// Tillbaka från Google (GET). Skickar vidare till appen med `#token=…` eller `#oauth_error=…`.
#[utoipa::path(get, path = "/api/v1/auth/oauth/{provider}/callback", tag = "auth",
    params(("provider" = String, Path, description = "`google` eller `apple`"), CallbackParams),
    responses((status = 303, description = "Vidare till appen")))]
pub async fn callback_get(State(state): State<AppState>, Path(provider): Path<String>, Query(params): Query<CallbackParams>) -> Response {
    finish(&state, &provider, params).await
}

/// Tillbaka från Apple (formulär med POST).
#[utoipa::path(post, path = "/api/v1/auth/oauth/{provider}/callback", tag = "auth",
    params(("provider" = String, Path, description = "`google` eller `apple`")),
    request_body(content = CallbackParams, content_type = "application/x-www-form-urlencoded"),
    responses((status = 303, description = "Vidare till appen")))]
pub async fn callback_post(State(state): State<AppState>, Path(provider): Path<String>, Form(params): Form<CallbackParams>) -> Response {
    finish(&state, &provider, params).await
}

/// Felkoder som appen visar: `cancelled`, `expired`, `failed`, `needs_consent`, `no_email`.
async fn finish(state: &AppState, provider: &str, params: CallbackParams) -> Response {
    let app = format!("{}/account", state.oauth.public_url);
    match sign_in(state, provider, params).await {
        Ok(token) => see_other(&format!("{app}#token={token}")),
        Err(code) => see_other(&format!("{app}#oauth_error={code}")),
    }
}

async fn sign_in(state: &AppState, provider: &str, params: CallbackParams) -> Result<String, &'static str> {
    let p = state.oauth.provider(provider).ok_or("failed")?;
    if params.error.is_some() {
        return Err("cancelled");
    }
    let (Some(code), Some(state_token)) = (params.code, params.state) else { return Err("cancelled") };
    let db = |e: sqlx::Error| {
        tracing::error!(error = %e, "databasfel vid inloggning");
        "failed"
    };
    let row: Option<(String, String, bool, String, String, String, bool)> = sqlx::query_as(
        "DELETE FROM oauth_states WHERE state_hash = $1 AND provider = $2 AND expires_at > now()
         RETURNING nonce, code_verifier, consent, help_language, nickname, age_group, guardian_consent",
    )
    .bind(auth::hash_token(&state_token))
    .bind(p.name)
    .fetch_optional(&state.pool)
    .await
    .map_err(db)?;
    let (nonce, verifier, consent, help_language, nickname, age_group, guardian) = row.ok_or("expired")?;
    let new_account = NewAccount { consent, help_language, nickname, age_group, guardian };
    let identity = p
        .exchange(&state.http, &code, &state.oauth.redirect_uri(p.name), &verifier, &nonce)
        .await
        .map_err(|e| {
            tracing::warn!(provider = p.name, error = %e.message, "inloggning hos leverantören misslyckades");
            "failed"
        })?;
    let account_id = find_or_create(state, p.name, &identity, &new_account).await?;
    create_session(state, account_id).await.map_err(|_| "failed")
}

/// Det som valdes på registreringssidan innan webbläsaren gick till Google/Apple.
struct NewAccount {
    consent: bool,
    help_language: String,
    nickname: String,
    age_group: String,
    guardian: bool,
}

/// Hittar kontot för identiteten. Ett befintligt konto med samma (bekräftade) e-post kopplas
/// ihop. Ett nytt konto skapas bara om användaren har godkänt villkoren (och, under 13 år,
/// en vårdnadshavare har samtyckt).
async fn find_or_create(state: &AppState, provider: &str, id: &Identity, new: &NewAccount) -> Result<Uuid, &'static str> {
    let db = |e: sqlx::Error| {
        tracing::error!(error = %e, "databasfel vid inloggning");
        "failed"
    };
    let existing: Option<(Uuid,)> = sqlx::query_as("SELECT account_id FROM identities WHERE provider = $1 AND subject = $2")
        .bind(provider)
        .bind(&id.subject)
        .fetch_optional(&state.pool)
        .await
        .map_err(db)?;
    if let Some((account_id,)) = existing {
        return Ok(account_id);
    }
    let email = id.email.as_deref().filter(|e| auth::validate_email(e)).ok_or("no_email")?;
    let by_email: Option<(Uuid,)> = sqlx::query_as("SELECT id FROM accounts WHERE lower(email) = $1")
        .bind(email)
        .fetch_optional(&state.pool)
        .await
        .map_err(db)?;
    let mut tx = state.pool.begin().await.map_err(db)?;
    let account_id = match by_email {
        // Samma e-post som ett befintligt konto: koppla bara ihop om leverantören har bekräftat adressen.
        Some((account_id,)) if id.email_verified => account_id,
        Some(_) => return Err("failed"),
        None if !new.consent || check_age(&new.age_group, new.guardian).is_err() => return Err("needs_consent"),
        None => {
            let account_id = Uuid::new_v4();
            sqlx::query(
                "INSERT INTO accounts (id, email, password_hash, nickname, age_group, guardian_consent_at, help_language, terms_version, terms_accepted_at)
                 VALUES ($1, $2, NULL, $3, $4, CASE WHEN $4 = '13plus' THEN NULL ELSE now() END, $5, $6, now())",
            )
            .bind(account_id)
            .bind(email)
            .bind(&new.nickname)
            .bind(&new.age_group)
            .bind(&new.help_language)
            .bind(CONSENT_VERSION)
            .execute(&mut *tx)
            .await
            .map_err(db)?;
            account_id
        }
    };
    sqlx::query("INSERT INTO identities (provider, subject, account_id) VALUES ($1, $2, $3)")
        .bind(provider)
        .bind(&id.subject)
        .bind(account_id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    Ok(account_id)
}

fn see_other(location: &str) -> Response {
    (StatusCode::SEE_OTHER, [(header::LOCATION, location.to_string()), (header::CACHE_CONTROL, "no-store".to_string())]).into_response()
}
