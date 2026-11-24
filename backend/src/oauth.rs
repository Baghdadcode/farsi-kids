//! Inloggning med Google och Apple (OpenID Connect, kodflöde med PKCE på servern).
//!
//! Appen laddar inga skript från Google eller Apple. Webbläsaren skickas i stället till
//! leverantörens inloggningssida och tillbaka till `/api/v1/auth/oauth/{provider}/callback`,
//! där servern byter koden mot en ID-token, kontrollerar tokenens signatur, utfärdare,
//! mottagare, giltighetstid och nonce, och skapar en vanlig session.
//!
//! En leverantör är bara påslagen när dess miljövariabler är satta (se README).

use crate::error::ApiError;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const PROVIDERS: [&str; 2] = ["google", "apple"];

#[derive(Clone, Debug)]
pub enum ClientSecret {
    Static(String),
    /// Apple: klienthemligheten är en kortlivad JWT signerad med utvecklarnyckeln (ES256).
    AppleKey { team_id: String, key_id: String, private_key_pem: String },
}

#[derive(Clone, Debug)]
pub struct Provider {
    pub name: &'static str,
    pub client_id: String,
    pub client_secret: ClientSecret,
    pub auth_url: String,
    pub token_url: String,
    pub jwks_url: String,
    /// Godkända värden för `iss` i ID-token.
    pub issuers: Vec<String>,
    pub scope: &'static str,
    /// Apple skickar svaret som ett formulär (POST) när e-post efterfrågas.
    pub form_post: bool,
}

#[derive(Clone, Debug, Default)]
pub struct OAuthConfig {
    /// Appens publika adress, t.ex. `https://farsi.example.se` (utan avslutande /).
    pub public_url: String,
    pub google: Option<Provider>,
    pub apple: Option<Provider>,
}

impl OAuthConfig {
    /// Läser inställningarna från miljön. Saknas variabler för en leverantör är den avstängd.
    pub fn from_env() -> Self {
        let var = |k: &str| std::env::var(k).ok().filter(|v| !v.trim().is_empty());
        let public_url = var("PUBLIC_URL").unwrap_or_else(|| "http://localhost:8080".into()).trim_end_matches('/').to_string();
        let google = match (var("GOOGLE_CLIENT_ID"), var("GOOGLE_CLIENT_SECRET")) {
            (Some(id), Some(secret)) => Some(Provider::google(id, secret)),
            _ => None,
        };
        let apple = match (var("APPLE_CLIENT_ID"), var("APPLE_TEAM_ID"), var("APPLE_KEY_ID"), var("APPLE_PRIVATE_KEY")) {
            (Some(id), Some(team_id), Some(key_id), Some(pem)) => {
                // Nyckeln kan ges med "\n" i en enradig miljövariabel.
                Some(Provider::apple(id, team_id, key_id, pem.replace("\\n", "\n")))
            }
            _ => None,
        };
        OAuthConfig { public_url, google, apple }
    }

    pub fn provider(&self, name: &str) -> Option<&Provider> {
        match name {
            "google" => self.google.as_ref(),
            "apple" => self.apple.as_ref(),
            _ => None,
        }
    }

    pub fn redirect_uri(&self, provider: &str) -> String {
        format!("{}/api/v1/auth/oauth/{provider}/callback", self.public_url)
    }
}

impl Provider {
    pub fn google(client_id: String, client_secret: String) -> Self {
        Provider {
            name: "google",
            client_id,
            client_secret: ClientSecret::Static(client_secret),
            auth_url: "https://accounts.google.com/o/oauth2/v2/auth".into(),
            token_url: "https://oauth2.googleapis.com/token".into(),
            jwks_url: "https://www.googleapis.com/oauth2/v3/certs".into(),
            issuers: vec!["https://accounts.google.com".into(), "accounts.google.com".into()],
            scope: "openid email",
            form_post: false,
        }
    }

    pub fn apple(client_id: String, team_id: String, key_id: String, private_key_pem: String) -> Self {
        Provider {
            name: "apple",
            client_id,
            client_secret: ClientSecret::AppleKey { team_id, key_id, private_key_pem },
            auth_url: "https://appleid.apple.com/auth/authorize".into(),
            token_url: "https://appleid.apple.com/auth/token".into(),
            jwks_url: "https://appleid.apple.com/auth/keys".into(),
            issuers: vec!["https://appleid.apple.com".into()],
            scope: "email",
            form_post: true,
        }
    }

    /// Adressen som webbläsaren skickas till.
    pub fn authorize_url(&self, redirect_uri: &str, state: &str, nonce: &str, code_verifier: &str) -> String {
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));
        let mut params = vec![
            ("response_type", "code"),
            ("client_id", self.client_id.as_str()),
            ("redirect_uri", redirect_uri),
            ("scope", self.scope),
            ("state", state),
            ("nonce", nonce),
            ("code_challenge", challenge.as_str()),
            ("code_challenge_method", "S256"),
        ];
        if self.form_post {
            params.push(("response_mode", "form_post"));
        } else {
            params.push(("prompt", "select_account"));
        }
        let query: Vec<String> = params.iter().map(|(k, v)| format!("{k}={}", urlencode(v))).collect();
        format!("{}?{}", self.auth_url, query.join("&"))
    }

    fn secret(&self) -> Result<String, ApiError> {
        match &self.client_secret {
            ClientSecret::Static(s) => Ok(s.clone()),
            ClientSecret::AppleKey { team_id, key_id, private_key_pem } => {
                #[derive(Serialize)]
                struct Claims<'a> {
                    iss: &'a str,
                    iat: i64,
                    exp: i64,
                    aud: &'a str,
                    sub: &'a str,
                }
                let now = chrono::Utc::now().timestamp();
                let mut header = Header::new(Algorithm::ES256);
                header.kid = Some(key_id.clone());
                let key = EncodingKey::from_ec_pem(private_key_pem.as_bytes()).map_err(|_| oauth_error("Apple-nyckeln kunde inte läsas"))?;
                let claims = Claims { iss: team_id, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: &self.client_id };
                jsonwebtoken::encode(&header, &claims, &key).map_err(|_| oauth_error("Kunde inte signera Apple-hemligheten"))
            }
        }
    }

    /// Byter koden mot en ID-token och kontrollerar den. Returnerar användarens uppgifter.
    pub async fn exchange(&self, http: &reqwest::Client, code: &str, redirect_uri: &str, code_verifier: &str, nonce: &str) -> Result<Identity, ApiError> {
        #[derive(Deserialize)]
        struct TokenResponse {
            id_token: String,
        }
        let secret = self.secret()?;
        let form = [
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", redirect_uri),
            ("client_id", self.client_id.as_str()),
            ("client_secret", secret.as_str()),
            ("code_verifier", code_verifier),
        ];
        let res = http.post(&self.token_url).form(&form).send().await.map_err(|_| oauth_error("Kunde inte nå inloggningstjänsten"))?;
        if !res.status().is_success() {
            return Err(oauth_error("Inloggningstjänsten godkände inte koden"));
        }
        let token: TokenResponse = res.json().await.map_err(|_| oauth_error("Oväntat svar från inloggningstjänsten"))?;
        let jwks: JwkSet = http
            .get(&self.jwks_url)
            .send()
            .await
            .map_err(|_| oauth_error("Kunde inte hämta nycklar"))?
            .json()
            .await
            .map_err(|_| oauth_error("Oväntade nycklar"))?;
        self.verify_id_token(&token.id_token, &jwks, nonce)
    }

    /// Kontrollerar signatur, utfärdare, mottagare, giltighetstid och nonce.
    pub fn verify_id_token(&self, id_token: &str, jwks: &JwkSet, nonce: &str) -> Result<Identity, ApiError> {
        let header = jsonwebtoken::decode_header(id_token).map_err(|_| oauth_error("Ogiltig ID-token"))?;
        if !matches!(header.alg, Algorithm::RS256 | Algorithm::ES256) {
            return Err(oauth_error("Otillåten signaturalgoritm"));
        }
        let kid = header.kid.ok_or_else(|| oauth_error("ID-token saknar nyckel-id"))?;
        let jwk = jwks.find(&kid).ok_or_else(|| oauth_error("Okänd nyckel"))?;
        let key = DecodingKey::from_jwk(jwk).map_err(|_| oauth_error("Ogiltig nyckel"))?;
        let mut validation = Validation::new(header.alg);
        validation.set_audience(&[&self.client_id]);
        validation.set_issuer(&self.issuers);
        validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);
        let data = jsonwebtoken::decode::<IdClaims>(id_token, &key, &validation).map_err(|_| oauth_error("ID-token godkändes inte"))?;
        let c = data.claims;
        if c.nonce.as_deref() != Some(nonce) {
            return Err(oauth_error("Fel nonce i ID-token"));
        }
        Ok(Identity { subject: c.sub, email: c.email.map(|e| e.trim().to_lowercase()), email_verified: c.email_verified.map(|v| v.as_bool()).unwrap_or(false) })
    }
}

#[derive(Debug, Deserialize)]
struct IdClaims {
    sub: String,
    email: Option<String>,
    email_verified: Option<BoolOrString>,
    nonce: Option<String>,
}

/// Apple skickar ibland `"true"` som sträng.
#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum BoolOrString {
    Bool(bool),
    Str(String),
}

impl BoolOrString {
    fn as_bool(&self) -> bool {
        match self {
            BoolOrString::Bool(b) => *b,
            BoolOrString::Str(s) => s == "true",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Identity {
    pub subject: String,
    pub email: Option<String>,
    pub email_verified: bool,
}

pub fn random_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn oauth_error(msg: &str) -> ApiError {
    ApiError::new(axum::http::StatusCode::BAD_REQUEST, "oauth_failed", msg)
}

fn urlencode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn authorize_url_has_pkce_state_and_nonce() {
        let p = Provider::google("klient".into(), "hemlis".into());
        let url = p.authorize_url("https://app.example/api/v1/auth/oauth/google/callback", "s1", "n1", "verifierare");
        assert!(url.starts_with("https://accounts.google.com/o/oauth2/v2/auth?"));
        assert!(url.contains("client_id=klient"));
        assert!(url.contains("redirect_uri=https%3A%2F%2Fapp.example%2Fapi%2Fv1%2Fauth%2Foauth%2Fgoogle%2Fcallback"));
        assert!(url.contains("state=s1") && url.contains("nonce=n1"));
        assert!(url.contains("code_challenge_method=S256"));
        assert!(!url.contains("verifierare"), "bara hashen av verifieraren får skickas");
        assert!(!url.contains("hemlis"));
        let apple = Provider::apple("se.exempel".into(), "T".into(), "K".into(), String::new());
        assert!(apple.authorize_url("x", "s", "n", "v").contains("response_mode=form_post"));
    }

    #[test]
    fn providers_are_off_without_configuration() {
        let c = OAuthConfig::default();
        assert!(c.provider("google").is_none() && c.provider("apple").is_none() && c.provider("x").is_none());
    }
}
