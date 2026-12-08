use crate::auth::AuthAccount;
use crate::routes::account::load_account;
use crate::domain::{memory, rewards, streak};
use crate::error::{ApiError, ApiResult};
use crate::AppState;
use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{Duration, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use utoipa::{IntoParams, ToSchema};

pub const EVENT_KINDS: [&str; 9] = ["letter_traced", "word_heard", "word_built", "sentence_built", "story_read", "recall", "word_spoken", "lesson_done", "test_done"];

/// Andel rätt (procent) som krävs på ett sluttest: 18 av 20.
pub const TEST_PASS_SCORE: i16 = 90;

#[derive(Debug, Deserialize, ToSchema)]
pub struct ProgressEventRequest {
    /// `letter_traced`, `word_heard`, `word_built`, `sentence_built`, `story_read` eller
    /// `recall` (ett svar i en minnesövning: `score` 100 = rätt, 0 = fel) eller
    /// `word_spoken` (personen sa ordet högt; rösten sparas inte),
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
#[utoipa::path(post, path = "/api/v1/progress/events", tag = "progress", security(("bearer" = [])), request_body = ProgressEventRequest,
    responses((status = 201), (status = 400, body = crate::error::ErrorBody)))]
pub async fn record_event(State(state): State<AppState>, auth: AuthAccount, Json(req): Json<ProgressEventRequest>) -> ApiResult<StatusCode> {
    let account = load_account(&state, auth.account_id).await?;
    if !EVENT_KINDS.contains(&req.kind.as_str()) {
        return Err(ApiError::bad_request("Okänd händelsetyp"));
    }
    if !state.content.is_known_item(&account.language_code, &req.item_id) {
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
    sqlx::query("INSERT INTO progress_events (account_id, kind, item_id, score, local_date) VALUES ($1,$2,$3,$4,$5)")
        .bind(auth.account_id).bind(&req.kind).bind(&req.item_id).bind(req.score).bind(req.local_date)
        .execute(&state.pool).await?;
    Ok(StatusCode::CREATED)
}

#[derive(Debug, Serialize, ToSchema)]
pub struct DayActivity {
    pub date: NaiveDate,
    pub count: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ProgressSummary {
    pub streak: streak::Streak,
    pub stars: u32,
    pub rewards: Vec<rewards::Reward>,
    /// Bokstavs-id:n som spårats (t.ex. `alef`).
    pub letters_traced: Vec<String>,
    /// Ord-id:n som lyssnats på.
    pub words_heard: Vec<String>,
    pub words_built: Vec<String>,
    /// Ord som personen sagt högt (säg och jämför, eller till någon hemma).
    pub words_spoken: Vec<String>,
    pub total_events: i64,
    /// Antal övningar per dag de senaste 14 dagarna (äldst först).
    pub last_14_days: Vec<DayActivity>,
    /// Hur väl personen minns varje bokstav och ord det övat i minnesövningar.
    pub memory: Vec<memory::MemoryItem>,
    /// Antal saker som ska repeteras i dag (eller tidigare).
    pub due_today: u32,
    /// Antal saker som sitter (låda 3 eller högre).
    pub mastered: u32,
    /// Klara lektioner på bokstavsvägen (`alef:1`, `zebar:2`).
    pub lessons_done: Vec<String>,
    /// Bästa resultat på varje sluttest som personen gjort.
    pub tests: Vec<TestResult>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct TestResult {
    /// Stoppet på vägen (bokstavs- eller vokaltecken-id).
    pub stop: String,
    /// Bästa resultat i procent.
    pub best: i16,
    /// Klarat (minst 18 av 20), och klistermärket är vunnet.
    pub passed: bool,
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct SummaryQuery {
    /// Det lokala datumet; standard är dagens UTC-datum.
    pub today: Option<NaiveDate>,
}

/// Framsteg, serier och belöningar för den inloggade.
#[utoipa::path(get, path = "/api/v1/progress/summary", tag = "progress", security(("bearer" = [])),
    params(SummaryQuery), responses((status = 200, body = ProgressSummary)))]
pub async fn summary(State(state): State<AppState>, auth: AuthAccount, Query(q): Query<SummaryQuery>) -> ApiResult<Json<ProgressSummary>> {
    let account = load_account(&state, auth.account_id).await?;
    let id = account.id;
    let today = q.today.unwrap_or_else(|| Utc::now().date_naive());

    let items: Vec<(String, String)> = sqlx::query_as("SELECT DISTINCT kind, item_id FROM progress_events WHERE account_id = $1 ORDER BY kind, item_id")
        .bind(id).fetch_all(&state.pool).await?;
    let days: Vec<(NaiveDate, i64)> = sqlx::query_as("SELECT local_date, count(*) FROM progress_events WHERE account_id = $1 GROUP BY local_date ORDER BY local_date")
        .bind(id).fetch_all(&state.pool).await?;

    let answers: Vec<(String, NaiveDate, Option<i16>)> = sqlx::query_as(
        "SELECT item_id, local_date, score FROM progress_events WHERE account_id = $1 AND kind = 'recall' ORDER BY local_date, created_at, id")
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
    if let Some(lc) = state.content.language(&account.language_code) {
        letters_traced.sort_by_key(|id| lc.alphabet.letters.iter().find(|l| &l.id == id).map(|l| l.order).unwrap_or(u32::MAX));
    }
    let words_heard = strip("word_heard", "word:");
    let words_built = strip("word_built", "word:");
    let words_spoken = strip("word_spoken", "word:");
    let lessons_done = strip("lesson_done", "lesson:");
    let best: Vec<(String, Option<i16>)> = sqlx::query_as(
        "SELECT item_id, max(score) FROM progress_events WHERE account_id = $1 AND kind = 'test_done' GROUP BY item_id ORDER BY item_id")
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
    Ok(Json(ProgressSummary {
        stars: rewards::stars(&stats),
        rewards: rewards::evaluate(&stats),
        total_events: days.iter().map(|(_, c)| c).sum(),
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
