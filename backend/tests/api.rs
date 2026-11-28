//! Integrationstester mot en riktig PostgreSQL.
//! Kräver `TEST_DATABASE_URL` (eller `DATABASE_URL`). Utan databas hoppas testerna över
//! med ett meddelande, om inte `REQUIRE_DB_TESTS=1` är satt (då misslyckas de).

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use farsi_backend::{content::Content, oauth::OAuthConfig, router, AppState};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use std::path::Path;
use tower::ServiceExt;

async fn setup() -> Option<(axum::Router, sqlx::PgPool)> {
    setup_with(OAuthConfig::default()).await
}

async fn setup_with(oauth: OAuthConfig) -> Option<(axum::Router, sqlx::PgPool)> {
    let url = std::env::var("TEST_DATABASE_URL").or_else(|_| std::env::var("DATABASE_URL"));
    let Ok(url) = url else {
        if std::env::var("REQUIRE_DB_TESTS").as_deref() == Ok("1") {
            panic!("REQUIRE_DB_TESTS=1 men TEST_DATABASE_URL saknas");
        }
        eprintln!("HOPPAR ÖVER databastest: TEST_DATABASE_URL saknas");
        return None;
    };
    let pool = PgPoolOptions::new().max_connections(5).connect(&url).await.expect("kan inte ansluta till databasen");
    sqlx::migrate!("./migrations").run(&pool).await.expect("migrering");
    let content = Content::load(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../content")).unwrap();
    let mut state = AppState::new(pool.clone(), content, oauth);
    // Testerna pratar bara med en låtsasleverantör på 127.0.0.1.
    state.http = reqwest::Client::builder().no_proxy().build().unwrap();
    Some((router(state), pool))
}

async fn call(app: &axum::Router, method: Method, uri: &str, token: Option<&str>, body: Option<Value>) -> (StatusCode, Value) {
    let mut req = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        req = req.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    let req = match body {
        Some(b) => req.header(header::CONTENT_TYPE, "application/json").body(Body::from(b.to_string())).unwrap(),
        None => req.body(Body::empty()).unwrap(),
    };
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, value)
}

fn unique_email() -> String {
    format!("test-{}@exempel.se", uuid::Uuid::new_v4())
}

async fn register(app: &axum::Router) -> (String, String) {
    let email = unique_email();
    let (s, v) = call(app, Method::POST, "/api/v1/auth/register", None,
        Some(json!({"email": email, "password": "ett-langt-losenord", "accept_terms": true, "age_confirmed": true}))).await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
    (v["token"].as_str().unwrap().to_string(), email)
}

fn today() -> String {
    chrono::Utc::now().date_naive().to_string()
}

#[tokio::test]
async fn registration_requires_terms_and_valid_input() {
    let Some((app, _)) = setup().await else { return };
    let (s, _) = call(&app, Method::POST, "/api/v1/auth/register", None,
        Some(json!({"email": unique_email(), "password": "ett-langt-losenord", "accept_terms": false, "age_confirmed": true}))).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);
    let (s, _) = call(&app, Method::POST, "/api/v1/auth/register", None,
        Some(json!({"email": unique_email(), "password": "kort", "accept_terms": true, "age_confirmed": true}))).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);

    // Den som skapar ett konto måste vara 13 år eller äldre.
    let (s, _) = call(&app, Method::POST, "/api/v1/auth/register", None,
        Some(json!({"email": unique_email(), "password": "ett-langt-losenord", "accept_terms": true, "age_confirmed": false}))).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);

    let (_, email) = register(&app).await;
    let (s, _) = call(&app, Method::POST, "/api/v1/auth/register", None,
        Some(json!({"email": email.to_uppercase(), "password": "ett-langt-losenord", "accept_terms": true, "age_confirmed": true}))).await;
    assert_eq!(s, StatusCode::CONFLICT);

    let (s, _) = call(&app, Method::POST, "/api/v1/auth/login", None, Some(json!({"email": email, "password": "fel-losenord!"}))).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);
    let (s, v) = call(&app, Method::POST, "/api/v1/auth/login", None, Some(json!({"email": email, "password": "ett-langt-losenord"}))).await;
    assert_eq!(s, StatusCode::OK);
    assert!(v["token"].is_string());
}

#[tokio::test]
async fn child_requires_guardian_consent_and_is_isolated_between_parents() {
    let Some((app, _)) = setup().await else { return };
    let (t1, _) = register(&app).await;
    let (t2, _) = register(&app).await;

    let (s, _) = call(&app, Method::POST, "/api/v1/children", Some(&t1),
        Some(json!({"nickname": "Sara", "age_band": "6-9", "guardian_consent": false}))).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);

    let (s, child) = call(&app, Method::POST, "/api/v1/children", Some(&t1),
        Some(json!({"nickname": "Sara", "age_band": "6-9", "guardian_consent": true, "avatar": "🐯"}))).await;
    assert_eq!(s, StatusCode::CREATED, "{child}");
    let id = child["id"].as_str().unwrap();

    // En annan förälder kan inte se eller ändra barnet.
    let (s, _) = call(&app, Method::GET, &format!("/api/v1/children/{id}/summary"), Some(&t2), None).await;
    assert_eq!(s, StatusCode::NOT_FOUND);
    let (s, _) = call(&app, Method::DELETE, &format!("/api/v1/children/{id}"), Some(&t2), None).await;
    assert_eq!(s, StatusCode::NOT_FOUND);
    let (_, list) = call(&app, Method::GET, "/api/v1/children", Some(&t2), None).await;
    assert_eq!(list.as_array().unwrap().len(), 0);

    // Utan inloggning: 401.
    let (s, _) = call(&app, Method::GET, "/api/v1/children", None, None).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn progress_for_8_letters_and_20_words_shows_in_parent_summary() {
    let Some((app, _)) = setup().await else { return };
    let (t, _) = register(&app).await;
    let (_, child) = call(&app, Method::POST, "/api/v1/children", Some(&t),
        Some(json!({"nickname": "Dariush", "age_band": "10-15", "guardian_consent": true}))).await;
    let id = child["id"].as_str().unwrap().to_string();

    let letters = ["alef", "be", "pe", "te", "se", "jim", "che", "he-jimi"];
    for l in letters.iter().rev() {
        let (s, v) = call(&app, Method::POST, &format!("/api/v1/children/{id}/events"), Some(&t),
            Some(json!({"kind": "letter_traced", "item_id": format!("letter:{l}"), "score": 80, "local_date": today()}))).await;
        assert_eq!(s, StatusCode::CREATED, "{v}");
    }
    let (_, words) = call(&app, Method::GET, "/api/v1/content/fa-IR/words", None, None).await;
    let word_ids: Vec<String> = words["words"].as_array().unwrap().iter().map(|w| w["id"].as_str().unwrap().to_string()).collect();
    assert!(word_ids.len() >= 20);
    for w in word_ids.iter().take(20) {
        let (s, _) = call(&app, Method::POST, &format!("/api/v1/children/{id}/events"), Some(&t),
            Some(json!({"kind": "word_heard", "item_id": format!("word:{w}"), "local_date": today()}))).await;
        assert_eq!(s, StatusCode::CREATED);
    }

    // Ogiltiga händelser avvisas.
    for bad in [
        json!({"kind": "letter_traced", "item_id": "letter:finns-inte", "local_date": today()}),
        json!({"kind": "hacka", "item_id": "letter:alef", "local_date": today()}),
        json!({"kind": "letter_traced", "item_id": "letter:alef", "score": 101, "local_date": today()}),
        json!({"kind": "letter_traced", "item_id": "letter:alef", "local_date": "2020-01-01"}),
    ] {
        let (s, _) = call(&app, Method::POST, &format!("/api/v1/children/{id}/events"), Some(&t), Some(bad)).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
    }

    let (s, sum) = call(&app, Method::GET, &format!("/api/v1/children/{id}/summary?today={}", today()), Some(&t), None).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(sum["letters_traced"], json!(letters), "bokstäver i alfabetisk ordning");
    assert_eq!(sum["words_heard"].as_array().unwrap().len(), 20);
    assert_eq!(sum["streak"]["current"], 1);
    assert_eq!(sum["streak"]["active_today"], true);
    assert_eq!(sum["stars"], 8, "spårade bokstäver ger stjärnor, att bara lyssna gör det inte");
    let earned: Vec<&str> = sum["rewards"].as_array().unwrap().iter()
        .filter(|r| r["earned"] == true).map(|r| r["id"].as_str().unwrap()).collect();
    assert!(earned.contains(&"letters_8") && earned.contains(&"words_20"), "{earned:?}");
    assert_eq!(sum["last_14_days"].as_array().unwrap().len(), 14);
    assert_eq!(sum["last_14_days"][13]["count"], 28);
}

#[tokio::test]
async fn recall_answers_build_memory_and_stars() {
    let Some((app, _)) = setup().await else { return };
    let (t, _) = register(&app).await;
    let (_, child) = call(&app, Method::POST, "/api/v1/children", Some(&t),
        Some(json!({"nickname": "Nika", "age_band": "6-9", "guardian_consent": true}))).await;
    let id = child["id"].as_str().unwrap().to_string();
    let post = |item: &str, score: i64| json!({"kind": "recall", "item_id": item, "score": score, "local_date": today()});

    for (item, score) in [("word:nan", 100), ("word:nan", 100), ("letter:be", 0), ("word:baba", 0), ("word:baba", 100)] {
        let (s, v) = call(&app, Method::POST, &format!("/api/v1/children/{id}/events"), Some(&t), Some(post(item, score))).await;
        assert_eq!(s, StatusCode::CREATED, "{v}");
    }
    let (s, _) = call(&app, Method::POST, &format!("/api/v1/children/{id}/events"), Some(&t),
        Some(json!({"kind": "word_spoken", "item_id": "word:nan", "score": 100, "local_date": today()}))).await;
    assert_eq!(s, StatusCode::CREATED);
    for bad in [post("word:nan", 50), post("story:x", 100),
        json!({"kind": "word_spoken", "item_id": "letter:be", "local_date": today()}), json!({"kind": "recall", "item_id": "word:nan", "local_date": today()})] {
        let (s, _) = call(&app, Method::POST, &format!("/api/v1/children/{id}/events"), Some(&t), Some(bad)).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
    }

    let (s, sum) = call(&app, Method::GET, &format!("/api/v1/children/{id}/summary?today={}", today()), Some(&t), None).await;
    assert_eq!(s, StatusCode::OK);
    let memory = sum["memory"].as_array().unwrap();
    let get = |item: &str| memory.iter().find(|m| m["item_id"] == item).unwrap().clone();
    assert_eq!(get("word:nan")["level"], 1, "rätt två gånger samma dag räknas en gång");
    assert_eq!(get("word:nan")["correct"], 2);
    assert_eq!(get("word:baba")["level"], 1, "fel och sedan rätt");
    assert_eq!(get("letter:be")["level"], 0);
    assert_eq!(get("letter:be")["due"], today());
    assert_eq!(sum["due_today"], 1, "bara bokstaven som var fel ska övas igen i dag");
    assert_eq!(sum["mastered"], 0);
    assert_eq!(sum["stars"], 2, "att säga ett ord ger märken, inte stjärnor");
    assert_eq!(sum["words_spoken"], json!(["nan"]));

    let (s, path) = call(&app, Method::GET, "/api/v1/content/fa-IR/path", None, None).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(path["units"].as_array().unwrap().len(), 10);
    assert_eq!(path["units"][0]["letters"][0], "alef");
}

#[tokio::test]
async fn road_lessons_and_tests_give_stickers() {
    let Some((app, _)) = setup().await else { return };
    let (t, _) = register(&app).await;
    let (_, child) = call(&app, Method::POST, "/api/v1/children", Some(&t),
        Some(json!({"nickname": "Nika", "age_band": "6-9", "guardian_consent": true}))).await;
    let id = child["id"].as_str().unwrap().to_string();
    let url = format!("/api/v1/children/{id}/events");
    let ev = |kind: &str, item: &str, score: Option<i64>| json!({"kind": kind, "item_id": item, "score": score, "local_date": today()});
    for body in [ev("lesson_done", "lesson:alef:1", Some(100)), ev("lesson_done", "lesson:zebar:3", Some(80)),
        ev("recall", "mark:zebar", Some(100)), ev("test_done", "test:alef", Some(85)), ev("test_done", "test:alef", Some(90)),
        ev("test_done", "test:be", Some(60))] {
        let (s, v) = call(&app, Method::POST, &url, Some(&t), Some(body)).await;
        assert_eq!(s, StatusCode::CREATED, "{v}");
    }
    for bad in [ev("lesson_done", "lesson:alef:12", None), ev("lesson_done", "lesson:xyz:1", None), ev("lesson_done", "test:alef", None),
        ev("test_done", "test:alef", None), ev("test_done", "lesson:alef:1", Some(100)), ev("recall", "mark:sukun", Some(100))] {
        let (s, _) = call(&app, Method::POST, &url, Some(&t), Some(bad)).await;
        assert_eq!(s, StatusCode::BAD_REQUEST);
    }
    let (_, sum) = call(&app, Method::GET, &format!("/api/v1/children/{id}/summary?today={}", today()), Some(&t), None).await;
    assert_eq!(sum["lessons_done"], json!(["alef:1", "zebar:3"]));
    assert_eq!(sum["tests"], json!([{"stop": "alef", "best": 90, "passed": true}, {"stop": "be", "best": 60, "passed": false}]));
    assert_eq!(sum["stars"], 6, "ett klistermärke (5) och ett vokaltecken i minnet (1)");
}

fn multipart(fields: &[(&str, &str)], audio: &[u8]) -> (String, Vec<u8>) {
    let boundary = "----farsitestgrans";
    let mut body = Vec::new();
    for (k, v) in fields {
        body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").as_bytes());
    }
    body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"a.webm\"\r\nContent-Type: audio/webm;codecs=opus\r\n\r\n").as_bytes());
    body.extend(audio);
    body.extend(format!("\r\n--{boundary}--\r\n").as_bytes());
    (format!("multipart/form-data; boundary={boundary}"), body)
}

#[tokio::test]
async fn family_recordings_export_and_delete_everything() {
    let Some((app, pool)) = setup().await else { return };
    let (t, email) = register(&app).await;
    let (_, child) = call(&app, Method::POST, "/api/v1/children", Some(&t),
        Some(json!({"nickname": "Mina", "age_band": "6-9", "guardian_consent": true}))).await;
    let child_id = child["id"].as_str().unwrap().to_string();
    call(&app, Method::POST, &format!("/api/v1/children/{child_id}/events"), Some(&t),
        Some(json!({"kind": "word_heard", "item_id": "word:maman", "local_date": today()}))).await;

    let (ct, body) = multipart(&[("speaker_label", "Khale Mina"), ("item_id", "word:khale")], b"OggS-fake-audio");
    let req = Request::post("/api/v1/recordings").header(header::AUTHORIZATION, format!("Bearer {t}"))
        .header(header::CONTENT_TYPE, ct).body(Body::from(body)).unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::CREATED);
    let rec: Value = serde_json::from_slice(&res.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(rec["mime_type"], "audio/webm");
    let rec_id = rec["id"].as_str().unwrap().to_string();

    // Okänt ord avvisas.
    let (ct, body) = multipart(&[("speaker_label", "X"), ("item_id", "word:finns-inte")], b"x");
    let req = Request::post("/api/v1/recordings").header(header::AUTHORIZATION, format!("Bearer {t}"))
        .header(header::CONTENT_TYPE, ct).body(Body::from(body)).unwrap();
    assert_eq!(app.clone().oneshot(req).await.unwrap().status(), StatusCode::BAD_REQUEST);

    let (_, list) = call(&app, Method::GET, "/api/v1/recordings?item_id=word:khale", Some(&t), None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);

    let req = Request::get(format!("/api/v1/recordings/{rec_id}/audio")).header(header::AUTHORIZATION, format!("Bearer {t}")).body(Body::empty()).unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(&res.into_body().collect().await.unwrap().to_bytes()[..], b"OggS-fake-audio");

    let (s, export) = call(&app, Method::GET, "/api/v1/account/export", Some(&t), None).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(export["parent"]["email"], email);
    assert_eq!(export["children"].as_array().unwrap().len(), 1);
    assert_eq!(export["progress_events"].as_array().unwrap().len(), 1);
    assert_eq!(export["recordings"].as_array().unwrap().len(), 1);
    assert!(!export.to_string().contains("password_hash") && !export.to_string().contains("$argon2"), "lösenordshash får inte exporteras");

    // Fel lösenord raderar inget.
    let (s, _) = call(&app, Method::DELETE, "/api/v1/account", Some(&t), Some(json!({"password": "fel-losenord!"}))).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);

    let (s, _) = call(&app, Method::DELETE, "/api/v1/account", Some(&t), Some(json!({"password": "ett-langt-losenord"}))).await;
    assert_eq!(s, StatusCode::NO_CONTENT);

    let child_uuid = uuid::Uuid::parse_str(&child_id).unwrap();
    let rec_uuid = uuid::Uuid::parse_str(&rec_id).unwrap();
    let left: (i64, i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM parents WHERE lower(email) = lower($1)),
                (SELECT count(*) FROM children WHERE id = $2),
                (SELECT count(*) FROM progress_events WHERE child_id = $2),
                (SELECT count(*) FROM recordings WHERE id = $3)")
        .bind(&email).bind(child_uuid).bind(rec_uuid).fetch_one(&pool).await.unwrap();
    assert_eq!(left, (0, 0, 0, 0), "allt ska vara raderat");

    let (s, _) = call(&app, Method::GET, "/api/v1/account", Some(&t), None).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED, "sessionen ska vara borta");
}

#[tokio::test]
async fn content_and_openapi_are_public() {
    let Some((app, _)) = setup().await else { return };
    let (s, v) = call(&app, Method::GET, "/api/v1/content/fa-IR/alphabet", None, None).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(v["letters"].as_array().unwrap().len(), 32);
    let (s, _) = call(&app, Method::GET, "/api/v1/content/xx/alphabet", None, None).await;
    assert_eq!(s, StatusCode::NOT_FOUND);
    let (s, v) = call(&app, Method::GET, "/api/openapi.json", None, None).await;
    assert_eq!(s, StatusCode::OK);
    assert!(v["openapi"].as_str().unwrap().starts_with("3."));
}

#[tokio::test]
async fn account_holder_can_learn_on_own_profile_without_guardian_consent() {
    let Some((app, _)) = setup().await else { return };
    let (t, _) = register(&app).await;

    let (s, me) = call(&app, Method::POST, "/api/v1/children", Some(&t),
        Some(json!({"nickname": "Bamdad", "age_band": "adult"}))).await;
    assert_eq!(s, StatusCode::CREATED, "{me}");
    assert_eq!(me["age_band"], "adult");
    let id = me["id"].as_str().unwrap().to_string();

    // En egen profil kan inte göras om till en barnprofil (som kräver samtycke), eller tvärtom.
    let (s, _) = call(&app, Method::PATCH, &format!("/api/v1/children/{id}"), Some(&t), Some(json!({"age_band": "6-9"}))).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);
    let (_, kid) = call(&app, Method::POST, "/api/v1/children", Some(&t),
        Some(json!({"nickname": "Sara", "age_band": "6-9", "guardian_consent": true}))).await;
    let kid_id = kid["id"].as_str().unwrap().to_string();
    let (s, _) = call(&app, Method::PATCH, &format!("/api/v1/children/{kid_id}"), Some(&t), Some(json!({"age_band": "adult"}))).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);
    let (s, _) = call(&app, Method::PATCH, &format!("/api/v1/children/{kid_id}"), Some(&t), Some(json!({"age_band": "10-15"}))).await;
    assert_eq!(s, StatusCode::OK);

    let (s, v) = call(&app, Method::POST, &format!("/api/v1/children/{id}/events"), Some(&t),
        Some(json!({"kind": "letter_traced", "item_id": "letter:alef", "score": 90, "local_date": today()}))).await;
    assert_eq!(s, StatusCode::CREATED, "{v}");
}

// ---------- Inloggning med Google/Apple mot en låtsasleverantör ----------

mod fake_provider {
    use axum::routing::{get, post};
    use axum::{Form, Json, Router};
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use base64::Engine;
    use jsonwebtoken::{Algorithm, EncodingKey, Header};
    use serde_json::{json, Value};
    use sha2::{Digest, Sha256};
    use std::collections::HashMap;

    pub const ISSUER: &str = "https://issuer.test";
    pub const CLIENT_ID: &str = "farsi-test-client";
    const KEY_PEM: &str = include_str!("fixtures/test-only-oidc-key.pem");

    /// Koden som "leverantören" ger tillbaka bär med sig vad ID-tokenen ska innehålla.
    pub fn code(sub: &str, email: &str, verified: bool, nonce: &str, challenge: &str) -> String {
        URL_SAFE_NO_PAD.encode(json!({"sub": sub, "email": email, "email_verified": verified, "nonce": nonce, "challenge": challenge}).to_string())
    }

    fn jwks() -> Value {
        // Den publika delen av testnyckeln.
        let n = std::process::Command::new("openssl").args(["rsa", "-noout", "-modulus"]).arg("-in")
            .arg(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/test-only-oidc-key.pem")).output();
        let modulus = n.ok().and_then(|o| String::from_utf8(o.stdout).ok()).unwrap_or_default();
        let hex = modulus.trim().trim_start_matches("Modulus=");
        let bytes: Vec<u8> = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect();
        json!({"keys": [{"kty": "RSA", "kid": "test", "alg": "RS256", "use": "sig", "n": URL_SAFE_NO_PAD.encode(bytes), "e": "AQAB"}]})
    }

    async fn token(Form(form): Form<HashMap<String, String>>) -> Result<Json<Value>, axum::http::StatusCode> {
        let bad = axum::http::StatusCode::BAD_REQUEST;
        let claims: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(form.get("code").ok_or(bad)?).map_err(|_| bad)?).map_err(|_| bad)?;
        // PKCE: verifieraren måste höra ihop med utmaningen i inloggningsadressen.
        let verifier = form.get("code_verifier").ok_or(bad)?;
        if URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes())) != claims["challenge"] || form.get("client_secret").map(String::as_str) != Some("hemlis") {
            return Err(bad);
        }
        let now = chrono::Utc::now().timestamp();
        let mut header = Header::new(Algorithm::RS256);
        header.kid = Some("test".into());
        let id_token = jsonwebtoken::encode(&header,
            &json!({"iss": ISSUER, "aud": CLIENT_ID, "iat": now, "exp": now + 300, "sub": claims["sub"],
                    "email": claims["email"], "email_verified": claims["email_verified"], "nonce": claims["nonce"]}),
            &EncodingKey::from_rsa_pem(KEY_PEM.as_bytes()).unwrap()).unwrap();
        Ok(Json(json!({"id_token": id_token, "access_token": "x", "token_type": "Bearer"})))
    }

    /// Startar leverantören och returnerar dess adress.
    pub async fn start() -> String {
        let keys = jwks();
        let app = Router::new().route("/token", post(token)).route("/jwks", get(move || async move { Json(keys) }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        format!("http://{addr}")
    }
}

async fn setup_oauth() -> Option<(axum::Router, sqlx::PgPool)> {
    let base = fake_provider::start().await;
    let mut google = farsi_backend::oauth::Provider::google(fake_provider::CLIENT_ID.into(), "hemlis".into());
    google.token_url = format!("{base}/token");
    google.jwks_url = format!("{base}/jwks");
    google.issuers = vec![fake_provider::ISSUER.into()];
    setup_with(OAuthConfig { public_url: "https://app.test".into(), google: Some(google), apple: None }).await
}

async fn redirect(app: &axum::Router, req: Request<Body>) -> (StatusCode, String) {
    let res = app.clone().oneshot(req).await.unwrap();
    let loc = res.headers().get(header::LOCATION).map(|v| v.to_str().unwrap().to_string()).unwrap_or_default();
    (res.status(), loc)
}

fn query_param(url: &str, key: &str) -> String {
    let query = url.split_once('?').map(|(_, q)| q).unwrap_or(url);
    query.split('&').find_map(|kv| kv.strip_prefix(&format!("{key}="))).unwrap_or_default().to_string()
}

/// Hela inloggningen: start → (leverantören) → callback. Returnerar fragmentet i adressen tillbaka till appen.
async fn oauth_sign_in(app: &axum::Router, consent: bool, sub: &str, email: &str, verified: bool) -> String {
    let (s, to_provider) = redirect(app, Request::get(format!("/api/v1/auth/oauth/google/start?consent={consent}&lang=en")).body(Body::empty()).unwrap()).await;
    assert_eq!(s, StatusCode::SEE_OTHER);
    assert!(to_provider.starts_with("https://accounts.google.com/"), "{to_provider}");
    let code = fake_provider::code(sub, email, verified, &query_param(&to_provider, "nonce"), &query_param(&to_provider, "code_challenge"));
    let state = query_param(&to_provider, "state");
    let (s, back) = redirect(app, Request::get(format!("/api/v1/auth/oauth/google/callback?code={code}&state={state}")).body(Body::empty()).unwrap()).await;
    assert_eq!(s, StatusCode::SEE_OTHER);
    let fragment = back.strip_prefix("https://app.test/parent#").unwrap_or_else(|| panic!("fel adress: {back}"));
    fragment.to_string()
}

fn token_from(fragment: &str) -> String {
    fragment.strip_prefix("token=").unwrap_or_else(|| panic!("ingen token: {fragment}")).to_string()
}

#[tokio::test]
async fn sign_in_with_google_creates_account_only_with_consent() {
    let Some((app, _)) = setup_oauth().await else { return };
    let (s, v) = call(&app, Method::GET, "/api/v1/auth/providers", None, None).await;
    assert_eq!((s, v), (StatusCode::OK, json!({"google": true, "apple": false})));
    let (s, _) = call(&app, Method::GET, "/api/v1/auth/oauth/apple/start", None, None).await;
    assert_eq!(s, StatusCode::NOT_FOUND, "Apple är inte inställt");

    let sub = uuid::Uuid::new_v4().to_string();
    let email = unique_email();
    // Utan bekräftad 13+/villkor skapas inget konto.
    assert_eq!(oauth_sign_in(&app, false, &sub, &email, true).await, "oauth_error=needs_consent");

    let t = token_from(&oauth_sign_in(&app, true, &sub, &email.to_uppercase(), true).await);
    let (s, me) = call(&app, Method::GET, "/api/v1/account", Some(&t), None).await;
    assert_eq!(s, StatusCode::OK);
    assert_eq!(me["email"], email.as_str());
    assert_eq!(me["help_language"], "en");
    assert_eq!((me["has_password"].clone(), me["has_pin"].clone(), me["providers"].clone()), (json!(false), json!(false), json!(["google"])));

    // Nästa gång räcker det att logga in (samma konto, inget nytt samtycke behövs).
    let t2 = token_from(&oauth_sign_in(&app, false, &sub, &email, true).await);
    let (_, me2) = call(&app, Method::GET, "/api/v1/account", Some(&t2), None).await;
    assert_eq!(me2["id"], me["id"]);

    // Ett konto utan lösenord kan inte logga in med lösenord.
    let (s, _) = call(&app, Method::POST, "/api/v1/auth/login", None, Some(json!({"email": email, "password": ""}))).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn sign_in_rejects_replayed_state_wrong_nonce_and_cancel() {
    let Some((app, _)) = setup_oauth().await else { return };
    let (_, to_provider) = redirect(&app, Request::get("/api/v1/auth/oauth/google/start?consent=true").body(Body::empty()).unwrap()).await;
    let state = query_param(&to_provider, "state");
    let challenge = query_param(&to_provider, "code_challenge");

    // Fel nonce (t.ex. en ID-token från en annan inloggning) godkänns inte.
    let code = fake_provider::code("s1", &unique_email(), true, "annan-nonce", &challenge);
    let (_, back) = redirect(&app, Request::get(format!("/api/v1/auth/oauth/google/callback?code={code}&state={state}")).body(Body::empty()).unwrap()).await;
    assert_eq!(back, "https://app.test/parent#oauth_error=failed");
    // State kan bara användas en gång.
    let code = fake_provider::code("s1", &unique_email(), true, &query_param(&to_provider, "nonce"), &challenge);
    let (_, back) = redirect(&app, Request::get(format!("/api/v1/auth/oauth/google/callback?code={code}&state={state}")).body(Body::empty()).unwrap()).await;
    assert_eq!(back, "https://app.test/parent#oauth_error=expired");
    // Avbrutet hos leverantören (Apple skickar svaret som formulär).
    let req = Request::post("/api/v1/auth/oauth/google/callback")
        .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(Body::from("error=user_cancelled_authorize&state=x")).unwrap();
    let (s, back) = redirect(&app, req).await;
    assert_eq!((s, back.as_str()), (StatusCode::SEE_OTHER, "https://app.test/parent#oauth_error=cancelled"));
}

#[tokio::test]
async fn google_links_to_existing_account_only_with_verified_email() {
    let Some((app, _)) = setup_oauth().await else { return };
    let (t, email) = register(&app).await;
    assert_eq!(oauth_sign_in(&app, true, &uuid::Uuid::new_v4().to_string(), &email, false).await, "oauth_error=failed");
    let t2 = token_from(&oauth_sign_in(&app, false, &uuid::Uuid::new_v4().to_string(), &email, true).await);
    let (_, a) = call(&app, Method::GET, "/api/v1/account", Some(&t), None).await;
    let (_, b) = call(&app, Method::GET, "/api/v1/account", Some(&t2), None).await;
    assert_eq!(a["id"], b["id"]);
    assert_eq!((b["has_password"].clone(), b["providers"].clone()), (json!(true), json!(["google"])));
}

#[tokio::test]
async fn grown_up_pin_guards_account_without_password() {
    let Some((app, _)) = setup_oauth().await else { return };
    let t = token_from(&oauth_sign_in(&app, true, &uuid::Uuid::new_v4().to_string(), &unique_email(), true).await);
    let (s, _) = call(&app, Method::POST, "/api/v1/auth/verify", Some(&t), Some(json!({"password": ""}))).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);

    let (s, _) = call(&app, Method::PUT, "/api/v1/account/pin", Some(&t), Some(json!({"pin": "12"}))).await;
    assert_eq!(s, StatusCode::BAD_REQUEST);
    // Första PIN:en direkt efter inloggning.
    let (s, me) = call(&app, Method::PUT, "/api/v1/account/pin", Some(&t), Some(json!({"pin": "2468"}))).await;
    assert_eq!(s, StatusCode::OK, "{me}");
    assert_eq!(me["has_pin"], true);
    // Att byta PIN kräver den gamla.
    let (s, _) = call(&app, Method::PUT, "/api/v1/account/pin", Some(&t), Some(json!({"pin": "1111"}))).await;
    assert_eq!(s, StatusCode::UNAUTHORIZED);
    let (s, _) = call(&app, Method::PUT, "/api/v1/account/pin", Some(&t), Some(json!({"pin": "1357", "current": "2468"}))).await;
    assert_eq!(s, StatusCode::OK);

    let (s, _) = call(&app, Method::POST, "/api/v1/auth/verify", Some(&t), Some(json!({"password": "1357"}))).await;
    assert_eq!(s, StatusCode::NO_CONTENT);
    // Efter 5 fel låses spärren, även för rätt PIN.
    for _ in 0..5 {
        let (s, _) = call(&app, Method::POST, "/api/v1/auth/verify", Some(&t), Some(json!({"password": "0000"}))).await;
        assert_eq!(s, StatusCode::UNAUTHORIZED);
    }
    let (s, _) = call(&app, Method::POST, "/api/v1/auth/verify", Some(&t), Some(json!({"password": "1357"}))).await;
    assert_eq!(s, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn account_without_password_is_deleted_with_pin() {
    let Some((app, pool)) = setup_oauth().await else { return };
    let sub = uuid::Uuid::new_v4().to_string();
    let t = token_from(&oauth_sign_in(&app, true, &sub, &unique_email(), true).await);
    call(&app, Method::PUT, "/api/v1/account/pin", Some(&t), Some(json!({"pin": "8642"}))).await;
    let (s, _) = call(&app, Method::DELETE, "/api/v1/account", Some(&t), Some(json!({"password": "8642"}))).await;
    assert_eq!(s, StatusCode::NO_CONTENT);
    let (n,): (i64,) = sqlx::query_as("SELECT count(*) FROM identities WHERE subject = $1").bind(&sub).fetch_one(&pool).await.unwrap();
    assert_eq!(n, 0, "kopplingen till Google raderas med kontot");
}
