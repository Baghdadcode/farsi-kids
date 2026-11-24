//! Inloggning finns bara för kontoinnehavare (13+), med lösenord eller Google/Apple. Barn har ingen egen inloggning; barnläget
//! körs på den vuxnes enhet med den vuxnes session.

use crate::error::ApiError;
use crate::AppState;
use argon2::password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use sha2::{Digest, Sha256};
use uuid::Uuid;

pub const SESSION_DAYS: i64 = 30;
pub const MIN_PASSWORD_LEN: usize = 10;

/// Vuxen-PIN: 4–8 siffror. Används för konton utan lösenord (Google/Apple).
pub fn validate_pin(pin: &str) -> bool {
    (4..=8).contains(&pin.len()) && pin.bytes().all(|b| b.is_ascii_digit())
}

pub fn hash_password(password: &str) -> Result<String, ApiError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|_| ApiError::bad_request("Kunde inte hasha lösenordet"))
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|parsed| Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok())
        .unwrap_or(false)
}

/// Returnerar (token som ges till klienten, hash som sparas i databasen).
pub fn new_session_token() -> (String, Vec<u8>) {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let token = URL_SAFE_NO_PAD.encode(bytes);
    let hash = hash_token(&token);
    (token, hash)
}

pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

pub fn validate_email(email: &str) -> bool {
    let email = email.trim();
    let Some((local, domain)) = email.split_once('@') else { return false };
    !local.is_empty() && domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.')
        && email.len() <= 254 && !email.contains(char::is_whitespace)
}

/// Inloggad förälder (från `Authorization: Bearer <token>`).
#[derive(Debug, Clone, Copy)]
pub struct AuthParent {
    pub parent_id: Uuid,
    /// Sessionen skapades för mindre än 15 minuter sedan (användaren har nyss loggat in).
    pub fresh: bool,
}

impl FromRequestParts<AppState> for AuthParent {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let header = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(ApiError::unauthorized)?;
        let token = header.strip_prefix("Bearer ").ok_or_else(ApiError::unauthorized)?;
        let row: Option<(Uuid, bool)> = sqlx::query_as(
            "SELECT parent_id, created_at > now() - interval '15 minutes' FROM sessions WHERE token_hash = $1 AND expires_at > now()",
        )
        .bind(hash_token(token))
        .fetch_optional(&state.pool)
        .await?;
        row.map(|(parent_id, fresh)| AuthParent { parent_id, fresh }).ok_or_else(ApiError::unauthorized)
    }
}

pub fn bearer_token(parts_headers: &axum::http::HeaderMap) -> Option<String> {
    parts_headers
        .get(axum::http::header::AUTHORIZATION)?
        .to_str()
        .ok()?
        .strip_prefix("Bearer ")
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_roundtrip() {
        let h = hash_password("korrekt-hast-batteri").unwrap();
        assert!(h.starts_with("$argon2"));
        assert!(verify_password("korrekt-hast-batteri", &h));
        assert!(!verify_password("fel", &h));
        assert!(!verify_password("x", "inte-en-hash"));
    }

    #[test]
    fn tokens_are_unique_and_only_hash_is_stored() {
        let (t1, h1) = new_session_token();
        let (t2, _) = new_session_token();
        assert_ne!(t1, t2);
        assert_eq!(h1, hash_token(&t1));
        assert_eq!(h1.len(), 32);
        assert!(t1.len() >= 43);
    }

    #[test]
    fn pin_validation() {
        assert!(validate_pin("1234") && validate_pin("12345678"));
        assert!(!validate_pin("123") && !validate_pin("123456789") && !validate_pin("12a4") && !validate_pin("١٢٣٤"));
    }

    #[test]
    fn email_validation() {
        assert!(validate_email("forälder@exempel.se"));
        assert!(!validate_email("ingen-snabel-a"));
        assert!(!validate_email("a@b"));
        assert!(!validate_email("a b@c.se"));
    }
}
