use crate::auth::AuthParent;
use crate::domain::{memory, rewards, streak};
use crate::error::{ApiError, ApiResult};
use crate::{AppState, CONSENT_VERSION};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Duration, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

pub const AGE_BANDS: [&str; 3] = ["6-9", "10-15", "adult"];
/// Kontoinnehavarens egen profil (13 år eller äldre).
pub const ADULT: &str = "adult";
pub const EVENT_KINDS: [&str; 9] = ["letter_traced", "word_heard", "word_built", "sentence_built", "story_read", "recall", "word_spoken", "lesson_done", "test_done"];

/// Andel rätt (procent) som krävs på ett sluttest: 18 av 20.
pub const TEST_PASS_SCORE: i16 = 90;

#[derive(Debug, Serialize, ToSchema, sqlx::FromRow)]
pub struct Child {
    pub id: Uuid,
    pub nickname: String,
    /// `6-9`, `10-15` eller `adult` (kontoinnehavarens egen profil).
    pub age_band: String,
    pub language_code: String,
    pub avatar: String,
    pub guardian_consent_at: DateTime<Utc>,
    pub consent_version: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateChildRequest {
    /// Smeknamn, inte riktigt namn (1–30 tecken).
    pub nickname: String,
    pub age_band: String,
    #[serde(default = "default_language")]
    pub language_code: String,
    pub avatar: Option<String>,
    /// Måste vara `true` för en barnprofil: jag är vårdnadshavare och samtycker till
    /// behandlingen av barnets uppgifter (krävs för barn under 13 år enligt GDPR art. 8).
    /// Behövs inte för en egen profil (`age_band` = `adult`).
    #[serde(default)]
    pub guardian_consent: bool,
}

fn default_language() -> String {
    "fa-IR".into()
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateChildRequest {
    pub nickname: Option<String>,
    pub age_band: Option<String>,
    pub avatar: Option<String>,
}

const CHILD_COLS: &str = "id, nickname, age_band, language_code, avatar, guardian_consent_at, consent_version, created_at";

pub async fn list_for_parent(state: &AppState, parent_id: Uuid) -> ApiResult<Vec<Child>> {
    Ok(sqlx::query_as::<_, Child>(&format!("SELECT {CHILD_COLS} FROM children WHERE parent_id = $1 ORDER BY created_at"))
        .bind(parent_id)
        .fetch_all(&state.pool)
        .await?)
}

pub async fn load_owned(state: &AppState, parent_id: Uuid, child_id: Uuid) -> ApiResult<Child> {
    sqlx::query_as::<_, Child>(&format!("SELECT {CHILD_COLS} FROM children WHERE id = $1 AND parent_id = $2"))
        .bind(child_id)
        .bind(parent_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(ApiError::not_found)
}

fn validate_nickname(n: &str) -> ApiResult<String> {
    let n = n.trim();
    let len = n.chars().count();
    if len == 0 || len > 30 {
        return Err(ApiError::bad_request("Smeknamnet måste vara 1–30 tecken"));
    }
    Ok(n.to_string())
}

fn validate_age_band(a: &str) -> ApiResult<()> {
    if AGE_BANDS.contains(&a) { Ok(()) } else { Err(ApiError::bad_request("age_band måste vara 6-9, 10-15 eller adult")) }
}

fn validate_avatar(a: &str) -> ApiResult<()> {
    let n = a.chars().count();
    if (1..=8).contains(&n) && !a.chars().any(|c| c.is_ascii_alphanumeric()) {
        Ok(())
    } else {
        Err(ApiError::bad_request("Avatar måste vara en emoji"))
    }
}

/// Lista barnprofiler.
#[utoipa::path(get, path = "/api/v1/children", tag = "children", security(("bearer" = [])), responses((status = 200, body = [Child])))]
pub async fn list(State(state): State<AppState>, auth: AuthParent) -> ApiResult<Json<Vec<Child>>> {
    Ok(Json(list_for_parent(&state, auth.parent_id).await?))
}

/// Skapa barnprofil (kräver målsmans samtycke).
#[utoipa::path(post, path = "/api/v1/children", tag = "children", security(("bearer" = [])), request_body = CreateChildRequest,
    responses((status = 201, body = Child), (status = 400, body = crate::error::ErrorBody)))]
pub async fn create(State(state): State<AppState>, auth: AuthParent, Json(req): Json<CreateChildRequest>) -> ApiResult<(StatusCode, Json<Child>)> {
    let nickname = validate_nickname(&req.nickname)?;
    validate_age_band(&req.age_band)?;
    // En egen profil (vuxen/13+) kräver inget målsmanssamtycke; barnprofiler gör det alltid.
    if req.age_band != ADULT && !req.guardian_consent {
        return Err(ApiError::bad_request("Målsmans samtycke krävs"));
    }
    if !state.content.languages.languages.iter().any(|l| l.code == req.language_code) {
        return Err(ApiError::bad_request("Okänt språk"));
    }
    let avatar = req.avatar.unwrap_or_else(|| "🦁".into());
    validate_avatar(&avatar)?;
    let count: (i64,) = sqlx::query_as("SELECT count(*) FROM children WHERE parent_id = $1").bind(auth.parent_id).fetch_one(&state.pool).await?;
    if count.0 >= 10 {
        return Err(ApiError::bad_request("Max 10 barnprofiler per konto"));
    }
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO children (id, parent_id, nickname, age_band, language_code, avatar, guardian_consent_at, consent_version) VALUES ($1,$2,$3,$4,$5,$6,now(),$7)")
        .bind(id)
        .bind(auth.parent_id)
        .bind(nickname)
        .bind(&req.age_band)
        .bind(&req.language_code)
        .bind(avatar)
        .bind(CONSENT_VERSION)
        .execute(&state.pool)
        .await?;
    Ok((StatusCode::CREATED, Json(load_owned(&state, auth.parent_id, id).await?)))
}

/// Ändra barnprofil.
#[utoipa::path(patch, path = "/api/v1/children/{id}", tag = "children", security(("bearer" = [])), request_body = UpdateChildRequest,
    params(("id" = Uuid, Path)), responses((status = 200, body = Child), (status = 404, body = crate::error::ErrorBody)))]
pub async fn update(State(state): State<AppState>, auth: AuthParent, Path(id): Path<Uuid>, Json(req): Json<UpdateChildRequest>) -> ApiResult<Json<Child>> {
    let current = load_owned(&state, auth.parent_id, id).await?;
    let nickname = match &req.nickname { Some(n) => validate_nickname(n)?, None => current.nickname };
    let age_band = req.age_band.unwrap_or(current.age_band.clone());
    validate_age_band(&age_band)?;
    // En egen profil kan inte bli en barnprofil (eller tvärtom): barnprofiler kräver samtycke när de skapas.
    if (age_band == ADULT) != (current.age_band == ADULT) {
        return Err(ApiError::bad_request("En egen profil kan inte ändras till en barnprofil eller tvärtom"));
    }
    let avatar = req.avatar.unwrap_or(current.avatar);
    validate_avatar(&avatar)?;
    sqlx::query("UPDATE children SET nickname = $1, age_band = $2, avatar = $3 WHERE id = $4 AND parent_id = $5")
        .bind(nickname).bind(age_band).bind(avatar).bind(id).bind(auth.parent_id)
        .execute(&state.pool).await?;
    Ok(Json(load_owned(&state, auth.parent_id, id).await?))
}

/// Radera en barnprofil och all dess framstegsdata.
#[utoipa::path(delete, path = "/api/v1/children/{id}", tag = "children", security(("bearer" = [])),
    params(("id" = Uuid, Path)), responses((status = 204), (status = 404, body = crate::error::ErrorBody)))]
pub async fn delete(State(state): State<AppState>, auth: AuthParent, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    let res = sqlx::query("DELETE FROM children WHERE id = $1 AND parent_id = $2").bind(id).bind(auth.parent_id).execute(&state.pool).await?;
    if res.rows_affected() == 0 { Err(ApiError::not_found()) } else { Ok(StatusCode::NO_CONTENT) }
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct ProgressEventRequest {
    /// `letter_traced`, `word_heard`, `word_built`, `sentence_built`, `story_read` eller
    /// `recall` (ett svar i en minnesövning: `score` 100 = rätt, 0 = fel) eller
    /// `word_spoken` (barnet sa ordet högt; rösten sparas inte),
    /// `lesson_done` (en lektion på bokstavsvägen, `lesson:<stopp>:<n>`) eller
    /// `test_done` (ett sluttest, `test:<stopp>`, `score` = procent rätt).
    pub kind: String,
    /// T.ex. `letter:alef` eller `word:maman`.
    pub item_id: String,
    /// 0–100, t.ex. hur väl bokstaven spårades.
    pub score: Option<i16>,
    /// Barnets lokala datum (YYYY-MM-DD). Används för serier.
    pub local_date: NaiveDate,
}

/// Registrera en övning.
#[utoipa::path(post, path = "/api/v1/children/{id}/events", tag = "progress", security(("bearer" = [])), request_body = ProgressEventRequest,
    params(("id" = Uuid, Path)), responses((status = 201), (status = 400, body = crate::error::ErrorBody), (status = 404, body = crate::error::ErrorBody)))]
pub async fn record_event(State(state): State<AppState>, auth: AuthParent, Path(id): Path<Uuid>, Json(req): Json<ProgressEventRequest>) -> ApiResult<StatusCode> {
    let child = load_owned(&state, auth.parent_id, id).await?;
    if !EVENT_KINDS.contains(&req.kind.as_str()) {
        return Err(ApiError::bad_request("Okänd händelsetyp"));
    }
    if !state.content.is_known_item(&child.language_code, &req.item_id) {
        return Err(ApiError::bad_request("Okänt item_id"));
    }
    if let Some(s) = req.score {
        if !(0..=100).contains(&s) {
            return Err(ApiError::bad_request("score måste vara 0–100"));
        }
    }
    if req.kind == "recall" && !matches!(req.score, Some(0) | Some(100)) {
        return Err(ApiError::bad_request("recall kräver score 0 (fel) eller 100 (rätt)"));
    }
    if req.kind == "recall" && !["letter:", "word:", "mark:"].iter().any(|p| req.item_id.starts_with(p)) {
        return Err(ApiError::bad_request("recall gäller bara bokstäver, ord och vokaltecken"));
    }
    if req.kind == "lesson_done" && !req.item_id.starts_with("lesson:") {
        return Err(ApiError::bad_request("lesson_done gäller bara lektioner"));
    }
    if req.kind == "test_done" && (!req.item_id.starts_with("test:") || req.score.is_none()) {
        return Err(ApiError::bad_request("test_done kräver ett test och score"));
    }
    if req.kind == "word_spoken" && !req.item_id.starts_with("word:") {
        return Err(ApiError::bad_request("word_spoken gäller bara ord"));
    }
    let today = Utc::now().date_naive();
    if req.local_date < today - Duration::days(1) || req.local_date > today + Duration::days(1) {
        return Err(ApiError::bad_request("local_date måste vara dagens datum"));
    }
    sqlx::query("INSERT INTO progress_events (child_id, kind, item_id, score, local_date) VALUES ($1,$2,$3,$4,$5)")
        .bind(id).bind(&req.kind).bind(&req.item_id).bind(req.score).bind(req.local_date)
        .execute(&state.pool).await?;
    Ok(StatusCode::CREATED)
}

#[derive(Debug, Serialize, ToSchema)]
pub struct DayActivity {
    pub date: NaiveDate,
    pub count: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ChildSummary {
    pub child: Child,
    pub streak: streak::Streak,
    pub stars: u32,
    pub rewards: Vec<rewards::Reward>,
    /// Bokstavs-id:n som spårats (t.ex. `alef`).
    pub letters_traced: Vec<String>,
    /// Ord-id:n som lyssnats på.
    pub words_heard: Vec<String>,
    pub words_built: Vec<String>,
    /// Ord som barnet sagt högt (säg och jämför, eller till någon hemma).
    pub words_spoken: Vec<String>,
    pub total_events: i64,
    /// Antal övningar per dag de senaste 14 dagarna (äldst först).
    pub last_14_days: Vec<DayActivity>,
    /// Hur väl barnet minns varje bokstav och ord det övat i minnesövningar.
    pub memory: Vec<memory::MemoryItem>,
    /// Antal saker som ska repeteras i dag (eller tidigare).
    pub due_today: u32,
    /// Antal saker som sitter (låda 3 eller högre).
    pub mastered: u32,
    /// Klara lektioner på bokstavsvägen (`alef:1`, `zebar:2`).
    pub lessons_done: Vec<String>,
    /// Bästa resultat på varje sluttest som barnet gjort.
    pub tests: Vec<TestResult>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct TestResult {
    /// Stoppet på vägen (bokstavs- eller vokaltecken-id).
    pub stop: String,
    /// Bästa resultat i procent.
    pub best: i16,
    /// Klarat (minst 18 av 20), och klistermärket är barnets.
    pub passed: bool,
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct SummaryQuery {
    /// Barnets lokala datum; standard är dagens UTC-datum.
    pub today: Option<NaiveDate>,
}

/// Framsteg för förälderns översikt och barnets belöningar.
#[utoipa::path(get, path = "/api/v1/children/{id}/summary", tag = "progress", security(("bearer" = [])),
    params(("id" = Uuid, Path), SummaryQuery), responses((status = 200, body = ChildSummary), (status = 404, body = crate::error::ErrorBody)))]
pub async fn summary(State(state): State<AppState>, auth: AuthParent, Path(id): Path<Uuid>, Query(q): Query<SummaryQuery>) -> ApiResult<Json<ChildSummary>> {
    let child = load_owned(&state, auth.parent_id, id).await?;
    let today = q.today.unwrap_or_else(|| Utc::now().date_naive());

    let items: Vec<(String, String)> = sqlx::query_as("SELECT DISTINCT kind, item_id FROM progress_events WHERE child_id = $1 ORDER BY kind, item_id")
        .bind(id).fetch_all(&state.pool).await?;
    let days: Vec<(NaiveDate, i64)> = sqlx::query_as("SELECT local_date, count(*) FROM progress_events WHERE child_id = $1 GROUP BY local_date ORDER BY local_date")
        .bind(id).fetch_all(&state.pool).await?;

    let answers: Vec<(String, NaiveDate, Option<i16>)> = sqlx::query_as(
        "SELECT item_id, local_date, score FROM progress_events WHERE child_id = $1 AND kind = 'recall' ORDER BY local_date, created_at, id")
        .bind(id).fetch_all(&state.pool).await?;
    let answers: Vec<memory::Answer> = answers
        .into_iter()
        .map(|(item_id, date, score)| memory::Answer { item_id, date, correct: score.unwrap_or(0) >= 50 })
        .collect();
    let memory = memory::replay(&answers);

    let strip = |kind: &str, prefix: &str| -> Vec<String> {
        items.iter().filter(|(k, _)| k == kind).filter_map(|(_, i)| i.strip_prefix(prefix).map(str::to_string)).collect()
    };
    // Ordningen följer alfabetet, inte bokstavsordningen i databasen.
    let mut letters_traced = strip("letter_traced", "letter:");
    if let Some(lc) = state.content.language(&child.language_code) {
        letters_traced.sort_by_key(|id| lc.alphabet.letters.iter().find(|l| &l.id == id).map(|l| l.order).unwrap_or(u32::MAX));
    }
    let words_heard = strip("word_heard", "word:");
    let words_built = strip("word_built", "word:");
    let words_spoken = strip("word_spoken", "word:");
    let lessons_done = strip("lesson_done", "lesson:");
    let best: Vec<(String, Option<i16>)> = sqlx::query_as(
        "SELECT item_id, max(score) FROM progress_events WHERE child_id = $1 AND kind = 'test_done' GROUP BY item_id ORDER BY item_id")
        .bind(id).fetch_all(&state.pool).await?;
    let tests: Vec<TestResult> = best
        .into_iter()
        .filter_map(|(item, score)| {
            let best = score.unwrap_or(0);
            item.strip_prefix("test:").map(|stop| TestResult { stop: stop.to_string(), best, passed: best >= TEST_PASS_SCORE })
        })
        .collect();

    let streak = streak::compute(days.iter().map(|(d, _)| *d), today);
    let stats = rewards::Stats {
        distinct_letters_traced: letters_traced.len() as u32,
        distinct_words_heard: words_heard.len() as u32,
        distinct_words_built: words_built.len() as u32,
        distinct_words_spoken: words_spoken.len() as u32,
        longest_streak: streak.longest,
        remembered: memory.iter().filter(|m| m.is_remembered()).count() as u32,
        mastered: memory.iter().filter(|m| m.is_mastered()).count() as u32,
        stickers: tests.iter().filter(|t| t.passed).count() as u32,
    };
    let per_day: BTreeMap<NaiveDate, i64> = days.iter().cloned().collect();
    let last_14_days = (0..14)
        .rev()
        .map(|i| {
            let date = today - Duration::days(i);
            DayActivity { date, count: per_day.get(&date).copied().unwrap_or(0) }
        })
        .collect();
    Ok(Json(ChildSummary {
        stars: rewards::stars(&stats),
        rewards: rewards::evaluate(&stats),
        total_events: days.iter().map(|(_, c)| c).sum(),
        child,
        streak,
        letters_traced,
        words_heard,
        words_built,
        words_spoken,
        last_14_days,
        due_today: memory.iter().filter(|m| m.is_due(today)).count() as u32,
        mastered: stats.mastered,
        memory,
        lessons_done,
        tests,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nickname_rules() {
        assert_eq!(validate_nickname("  Sara ").unwrap(), "Sara");
        assert!(validate_nickname("").is_err());
        assert!(validate_nickname(&"x".repeat(31)).is_err());
    }

    #[test]
    fn avatar_must_be_emoji() {
        assert!(validate_avatar("🦁").is_ok());
        assert!(validate_avatar("abc").is_err());
        assert!(validate_avatar("").is_err());
    }

    #[test]
    fn age_bands() {
        assert!(validate_age_band("6-9").is_ok());
        assert!(validate_age_band("10-15").is_ok());
        assert!(validate_age_band("adult").is_ok());
        assert!(validate_age_band("16-99").is_err());
    }
}
