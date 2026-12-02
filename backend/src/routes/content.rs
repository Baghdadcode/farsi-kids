use crate::content::{Alphabet, LanguagesFile, LearningPath, SentenceList, StoryList, UiStrings, WordList};
use crate::error::{ApiError, ApiResult};
use crate::AppState;
use axum::extract::{Path, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use axum::Json;

/// Språk som datamodellen känner till (persiska, dari, tadzjikiska).
#[utoipa::path(get, path = "/api/v1/content/languages", tag = "content", responses((status = 200, body = LanguagesFile)))]
pub async fn languages(State(state): State<AppState>) -> Json<LanguagesFile> {
    Json(state.content.languages.clone())
}

/// Gränssnittstexter (persiska + hjälpspråk).
#[utoipa::path(get, path = "/api/v1/content/ui", tag = "content", responses((status = 200, body = UiStrings)))]
pub async fn ui(State(state): State<AppState>) -> Json<UiStrings> {
    Json(state.content.ui.clone())
}

/// Alfabetet för ett språk.
#[utoipa::path(get, path = "/api/v1/content/{lang}/alphabet", tag = "content", params(("lang" = String, Path, example = "fa-IR")),
    responses((status = 200, body = Alphabet), (status = 404, body = crate::error::ErrorBody)))]
pub async fn alphabet(State(state): State<AppState>, Path(lang): Path<String>) -> ApiResult<Json<Alphabet>> {
    state.content.language(&lang).map(|l| Json(l.alphabet.clone())).ok_or_else(ApiError::not_found)
}

/// Ordlistan för ett språk.
#[utoipa::path(get, path = "/api/v1/content/{lang}/words", tag = "content", params(("lang" = String, Path, example = "fa-IR")),
    responses((status = 200, body = WordList), (status = 404, body = crate::error::ErrorBody)))]
pub async fn words(State(state): State<AppState>, Path(lang): Path<String>) -> ApiResult<Json<WordList>> {
    state.content.language(&lang).map(|l| Json(l.words.clone())).ok_or_else(ApiError::not_found)
}

/// Korta meningar för meningsbygge.
#[utoipa::path(get, path = "/api/v1/content/{lang}/sentences", tag = "content", params(("lang" = String, Path, example = "fa-IR")),
    responses((status = 200, body = SentenceList), (status = 404, body = crate::error::ErrorBody)))]
pub async fn sentences(State(state): State<AppState>, Path(lang): Path<String>) -> ApiResult<Json<SentenceList>> {
    state.content.language(&lang).map(|l| Json(l.sentences.clone())).ok_or_else(ApiError::not_found)
}

/// Sagor och sånger (med tider för text som följer uppläsningen).
#[utoipa::path(get, path = "/api/v1/content/{lang}/stories", tag = "content", params(("lang" = String, Path, example = "fa-IR")),
    responses((status = 200, body = StoryList), (status = 404, body = crate::error::ErrorBody)))]
pub async fn stories(State(state): State<AppState>, Path(lang): Path<String>) -> ApiResult<Json<StoryList>> {
    state.content.language(&lang).map(|l| Json(l.stories.clone())).ok_or_else(ApiError::not_found)
}

/// Lärstigen: bokstäverna i undervisningsordning, i enheter.
#[utoipa::path(get, path = "/api/v1/content/{lang}/path", tag = "content", params(("lang" = String, Path, example = "fa-IR")),
    responses((status = 200, body = LearningPath), (status = 404, body = crate::error::ErrorBody)))]
pub async fn path(State(state): State<AppState>, Path(lang): Path<String>) -> ApiResult<Json<LearningPath>> {
    state.content.language(&lang).map(|l| Json(l.path.clone())).ok_or_else(ApiError::not_found)
}

pub fn safe_audio_name(name: &str) -> bool {
    let ok_chars = name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    let ok_ext = [".mp3", ".ogg", ".webm", ".m4a", ".wav"].iter().any(|e| name.ends_with(e));
    ok_chars && ok_ext && !name.starts_with('.') && !name.contains("..") && name.len() <= 100
}

/// Inspelat ljud som hör till innehållet (content/<språk>/audio/).
#[utoipa::path(get, path = "/api/v1/content/{lang}/audio/{file}", tag = "content",
    params(("lang" = String, Path), ("file" = String, Path)), responses((status = 200, content_type = "audio/*", body = Vec<u8>), (status = 404)))]
pub async fn audio(State(state): State<AppState>, Path((lang, file)): Path<(String, String)>) -> ApiResult<Response> {
    let Some(language) = state.content.languages.languages.iter().find(|l| l.code == lang) else {
        return Err(ApiError::not_found());
    };
    if !safe_audio_name(&file) {
        return Err(ApiError::not_found());
    }
    let path = state.content.root.join(&language.content_path).join("audio").join(&file);
    let bytes = tokio::fs::read(&path).await.map_err(|_| ApiError::not_found())?;
    let mime = match file.rsplit('.').next() {
        Some("mp3") => "audio/mpeg",
        Some("ogg") => "audio/ogg",
        Some("webm") => "audio/webm",
        Some("m4a") => "audio/mp4",
        _ => "audio/wav",
    };
    Ok(([(header::CONTENT_TYPE, mime), (header::CACHE_CONTROL, "public, max-age=604800")], bytes).into_response())
}

#[cfg(test)]
mod tests {
    use super::safe_audio_name;

    #[test]
    fn audio_names_cannot_escape_directory() {
        assert!(safe_audio_name("maman.mp3"));
        assert!(safe_audio_name("letter-alef_1.ogg"));
        assert!(!safe_audio_name("../secret.mp3"));
        assert!(!safe_audio_name("a/b.mp3"));
        assert!(!safe_audio_name("maman.exe"));
        assert!(!safe_audio_name(".hidden.mp3"));
    }
}
