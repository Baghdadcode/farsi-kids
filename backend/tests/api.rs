//! Integrationstester mot en riktig PostgreSQL.
//! Kräver `TEST_DATABASE_URL` (eller `DATABASE_URL`). Utan databas hoppas testerna över
//! med ett meddelande, om inte `REQUIRE_DB_TESTS=1` är satt (då misslyckas de).

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use farsi_backend::{content::Content, router, AppState};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use std::path::Path;
use std::sync::Arc;
use tower::ServiceExt;

async fn setup() -> Option<(axum::Router, sqlx::PgPool)> {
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
    Some((router(AppState { pool: pool.clone(), content: Arc::new(content) }), pool))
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
    assert_eq!(sum["stars"], 28);
    let earned: Vec<&str> = sum["rewards"].as_array().unwrap().iter()
        .filter(|r| r["earned"] == true).map(|r| r["id"].as_str().unwrap()).collect();
    assert!(earned.contains(&"letters_8") && earned.contains(&"words_20"), "{earned:?}");
    assert_eq!(sum["last_14_days"].as_array().unwrap().len(), 14);
    assert_eq!(sum["last_14_days"][13]["count"], 28);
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
    assert!(export.to_string().find("password").is_none(), "lösenordshash får inte exporteras");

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
