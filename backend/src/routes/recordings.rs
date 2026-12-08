//! Släktläge: släktingar spelar in ord på den som lär sigs enhet. Ljudet lagras i
//! databasen och raderas tillsammans med kontot.

use crate::auth::AuthAccount;
use crate::error::{ApiError, ApiResult};
use crate::AppState;
use axum::body::Bytes;
use axum::extract::{Multipart, Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

pub const MAX_AUDIO_BYTES: usize = 2 * 1024 * 1024;
const ALLOWED_MIME: [&str; 6] = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac"];

#[derive(Debug, Serialize, ToSchema, sqlx::FromRow)]
pub struct Recording {
    pub id: Uuid,
    pub language_code: String,
    /// Innehålls-id, t.ex. `word:maman`, eller null för ett eget ord.
    pub item_id: Option<String>,
    /// Eget ord (persisk text) när item_id saknas.
    pub custom_text: Option<String>,
    pub translit: Option<String>,
    /// Vem som talar, t.ex. "Khale Mina".
    pub speaker_label: String,
    pub mime_type: String,
    pub created_at: DateTime<Utc>,
}

/// Formulärfält för uppladdning (multipart/form-data).
#[allow(dead_code)]
#[derive(ToSchema)]
pub struct RecordingUpload {
    pub speaker_label: String,
    pub item_id: Option<String>,
    pub custom_text: Option<String>,
    pub translit: Option<String>,
    #[schema(value_type = String, format = Binary)]
    pub audio: Vec<u8>,
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct ListQuery {
    pub item_id: Option<String>,
}

const COLS: &str = "id, language_code, item_id, custom_text, translit, speaker_label, mime_type, created_at";

/// Normaliserar `audio/webm;codecs=opus` -> `audio/webm` och kontrollerar mot tillåtna typer.
pub fn normalize_mime(raw: &str) -> Option<&'static str> {
    let base = raw.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    let base = if base == "audio/x-wav" || base == "audio/wave" { "audio/wav".to_string() } else { base };
    ALLOWED_MIME.iter().copied().find(|m| *m == base)
}

fn clean_opt(v: Option<String>, max: usize, field: &str) -> ApiResult<Option<String>> {
    match v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        Some(s) if s.chars().count() > max => Err(ApiError::bad_request(format!("{field} är för långt"))),
        other => Ok(other),
    }
}

/// Lista inspelningar (valfritt filtrerat på item_id).
#[utoipa::path(get, path = "/api/v1/recordings", tag = "family", security(("bearer" = [])), params(ListQuery),
    responses((status = 200, body = [Recording])))]
pub async fn list(State(state): State<AppState>, auth: AuthAccount, Query(q): Query<ListQuery>) -> ApiResult<Json<Vec<Recording>>> {
    let rows = sqlx::query_as::<_, Recording>(&format!(
        "SELECT {COLS} FROM recordings WHERE account_id = $1 AND ($2::text IS NULL OR item_id = $2) ORDER BY created_at DESC"
    ))
    .bind(auth.account_id)
    .bind(q.item_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(rows))
}

/// Ladda upp en inspelning.
#[utoipa::path(post, path = "/api/v1/recordings", tag = "family", security(("bearer" = [])),
    request_body(content = RecordingUpload, content_type = "multipart/form-data"),
    responses((status = 201, body = Recording), (status = 400, body = crate::error::ErrorBody)))]
pub async fn upload(State(state): State<AppState>, auth: AuthAccount, mut multipart: Multipart) -> ApiResult<(StatusCode, Json<Recording>)> {
    let (mut speaker, mut item_id, mut custom_text, mut translit) = (None, None, None, None);
    let mut audio: Option<(String, Bytes)> = None;
    while let Some(field) = multipart.next_field().await.map_err(|_| ApiError::bad_request("Ogiltigt formulär"))? {
        let name = field.name().unwrap_or("").to_string();
        if name == "audio" {
            let ct = field.content_type().unwrap_or("").to_string();
            let data = field.bytes().await.map_err(|_| ApiError::bad_request("Ljudfilen är för stor eller trasig"))?;
            audio = Some((ct, data));
        } else {
            let text = field.text().await.map_err(|_| ApiError::bad_request("Ogiltigt fält"))?;
            match name.as_str() {
                "speaker_label" => speaker = Some(text),
                "item_id" => item_id = Some(text),
                "custom_text" => custom_text = Some(text),
                "translit" => translit = Some(text),
                _ => {}
            }
        }
    }
    let speaker = clean_opt(speaker, 40, "speaker_label")?.ok_or_else(|| ApiError::bad_request("speaker_label krävs"))?;
    let item_id = clean_opt(item_id, 100, "item_id")?;
    let custom_text = clean_opt(custom_text, 200, "custom_text")?;
    let translit = clean_opt(translit, 200, "translit")?;
    let language = "fa-IR";
    match (&item_id, &custom_text) {
        (Some(i), _) if !(i.starts_with("word:") || i.starts_with("letter:")) || !state.content.is_known_item(language, i) => {
            return Err(ApiError::bad_request("Okänt item_id"));
        }
        (None, None) => return Err(ApiError::bad_request("Ange item_id eller custom_text")),
        _ => {}
    }
    let (ct, data) = audio.ok_or_else(|| ApiError::bad_request("audio krävs"))?;
    let mime = normalize_mime(&ct).ok_or_else(|| ApiError::bad_request("Ljudformatet stöds inte"))?;
    if data.is_empty() || data.len() > MAX_AUDIO_BYTES {
        return Err(ApiError::bad_request("Ljudfilen måste vara 1 byte–2 MB"));
    }
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO recordings (id, account_id, language_code, item_id, custom_text, translit, speaker_label, mime_type, audio) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)")
        .bind(id).bind(auth.account_id).bind(language).bind(item_id).bind(custom_text).bind(translit).bind(speaker).bind(mime).bind(data.to_vec())
        .execute(&state.pool).await?;
    let rec = sqlx::query_as::<_, Recording>(&format!("SELECT {COLS} FROM recordings WHERE id = $1"))
        .bind(id).fetch_one(&state.pool).await?;
    Ok((StatusCode::CREATED, Json(rec)))
}

/// Hämta ljudet för en inspelning.
#[utoipa::path(get, path = "/api/v1/recordings/{id}/audio", tag = "family", security(("bearer" = [])), params(("id" = Uuid, Path)),
    responses((status = 200, content_type = "audio/*", body = Vec<u8>), (status = 404, body = crate::error::ErrorBody)))]
pub async fn audio(State(state): State<AppState>, auth: AuthAccount, Path(id): Path<Uuid>) -> ApiResult<Response> {
    let row: Option<(String, Vec<u8>)> = sqlx::query_as("SELECT mime_type, audio FROM recordings WHERE id = $1 AND account_id = $2")
        .bind(id).bind(auth.account_id).fetch_optional(&state.pool).await?;
    let (mime, bytes) = row.ok_or_else(ApiError::not_found)?;
    Ok(([(header::CONTENT_TYPE, mime), (header::CACHE_CONTROL, "private, max-age=86400".to_string())], bytes).into_response())
}

/// Radera en inspelning.
#[utoipa::path(delete, path = "/api/v1/recordings/{id}", tag = "family", security(("bearer" = [])), params(("id" = Uuid, Path)),
    responses((status = 204), (status = 404, body = crate::error::ErrorBody)))]
pub async fn delete(State(state): State<AppState>, auth: AuthAccount, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    let res = sqlx::query("DELETE FROM recordings WHERE id = $1 AND account_id = $2").bind(id).bind(auth.account_id).execute(&state.pool).await?;
    if res.rows_affected() == 0 { Err(ApiError::not_found()) } else { Ok(StatusCode::NO_CONTENT) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mime_normalization() {
        assert_eq!(normalize_mime("audio/webm;codecs=opus"), Some("audio/webm"));
        assert_eq!(normalize_mime("Audio/MP4"), Some("audio/mp4"));
        assert_eq!(normalize_mime("audio/x-wav"), Some("audio/wav"));
        assert_eq!(normalize_mime("video/mp4"), None);
        assert_eq!(normalize_mime(""), None);
    }

    #[test]
    fn optional_fields_are_trimmed_and_limited() {
        assert_eq!(clean_opt(Some("  ".into()), 5, "x").unwrap(), None);
        assert_eq!(clean_opt(Some(" ab ".into()), 5, "x").unwrap(), Some("ab".into()));
        assert!(clean_opt(Some("abcdef".into()), 5, "x").is_err());
    }
}
