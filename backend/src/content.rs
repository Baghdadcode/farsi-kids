//! Läromedel laddas från katalogen `content/` (separerad från koden) och
//! valideras vid start. Databasen lagrar bara användardata.

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::path::Path;
use utoipa::ToSchema;

#[derive(Debug, thiserror::Error)]
pub enum ContentError {
    #[error("kunde inte läsa {path}: {source}")]
    Io { path: String, source: std::io::Error },
    #[error("ogiltig JSON i {path}: {source}")]
    Json { path: String, source: serde_json::Error },
    #[error("ogiltigt innehåll: {0}")]
    Invalid(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Rtl,
    Ltr,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Language {
    /// BCP 47-kod, t.ex. `fa-IR`, `fa-AF` (dari), `tg-TJ` (tadzjikiska).
    pub code: String,
    pub name: String,
    pub name_sv: String,
    pub name_en: String,
    /// ISO 15924 skriftkod (`Arab`, `Cyrl`).
    pub script: String,
    pub direction: Direction,
    /// `persian` eller `latin`.
    pub digits: String,
    /// `active` eller `planned`.
    pub status: String,
    pub content_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct LanguagesFile {
    pub languages: Vec<Language>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Joining {
    /// Binder åt båda håll (4 former).
    Dual,
    /// Binder bara till föregående bokstav (2 former), t.ex. ا د ر ز و.
    Right,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Translations {
    pub sv: String,
    pub en: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Example {
    pub word: String,
    pub translit: String,
    pub meaning: Translations,
    pub emoji: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Letter {
    pub id: String,
    pub order: u32,
    pub char: String,
    pub name_translit: String,
    pub joining: Joining,
    pub example: Example,
    /// Relativ sökväg till ljudfil i content/<språk>/, eller null om inspelning saknas.
    pub audio: Option<String>,
    /// `ok` eller `needs_review`.
    pub review: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Alphabet {
    pub language: String,
    pub letters: Vec<Letter>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Category {
    pub id: String,
    pub emoji: String,
    pub label: Translations,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Word {
    pub id: String,
    pub category: String,
    pub word: String,
    /// Ordet med vokaltecken (zebar, zir, pish, tashdid) för nybörjare. Samma bokstäver som `word`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vowelled: Option<String>,
    pub translit: String,
    pub meaning: Translations,
    pub emoji: String,
    /// `brief` (från projektbeskrivningen) eller `draft`.
    pub source: String,
    pub audio: Option<String>,
    pub review: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct WordList {
    pub language: String,
    pub categories: Vec<Category>,
    pub words: Vec<Word>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct UiStrings {
    #[schema(value_type = Object)]
    pub review: BTreeMap<String, String>,
    #[schema(value_type = Object)]
    pub strings: BTreeMap<String, BTreeMap<String, String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Sentence {
    pub id: String,
    /// `6-9` eller `10-15`.
    pub level: String,
    /// Orden i läsordning.
    pub words: Vec<String>,
    pub translation: Translations,
    pub emoji: String,
    pub audio: Option<String>,
    pub review: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, ToSchema)]
pub struct SentenceList {
    pub language: String,
    pub sentences: Vec<Sentence>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct StoryWord {
    pub text: String,
    /// Hänvisning till ordlistan (`word:<id>`) så att ett tryck spelar ordets ljud.
    pub item_id: Option<String>,
    /// Tid i sekunder i berättelsens ljudfil (för text som följer med).
    pub start: Option<f32>,
    pub end: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct StoryLine {
    pub words: Vec<StoryWord>,
    pub translation: Option<Translations>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct Story {
    pub id: String,
    /// `story` eller `song`.
    pub kind: String,
    pub title: String,
    pub title_translation: Translations,
    pub level: String,
    pub emoji: String,
    pub audio: Option<String>,
    pub lines: Vec<StoryLine>,
    pub review: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, ToSchema)]
pub struct StoryList {
    pub language: String,
    pub stories: Vec<Story>,
}

/// En enhet på lärstigen: några nya bokstäver. Orden som går att läsa med dem
/// (och bokstäverna från tidigare enheter) räknas fram av appen.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PathUnit {
    pub id: String,
    pub emoji: String,
    /// Bokstavs-id:n i den ordning de lärs ut.
    pub letters: Vec<String>,
}

/// Lärstigen: bokstäverna i undervisningsordning, uppdelade i enheter.
#[derive(Debug, Clone, Default, Serialize, Deserialize, ToSchema)]
pub struct LearningPath {
    pub language: String,
    #[serde(default = "needs_review")]
    pub review: String,
    pub units: Vec<PathUnit>,
}

fn needs_review() -> String {
    "needs_review".into()
}

/// Allt innehåll för ett aktivt språk.
#[derive(Debug, Clone)]
pub struct LanguageContent {
    pub alphabet: Alphabet,
    pub words: WordList,
    pub sentences: SentenceList,
    pub stories: StoryList,
    pub path: LearningPath,
}

#[derive(Debug, Clone)]
pub struct Content {
    pub root: std::path::PathBuf,
    pub languages: LanguagesFile,
    pub ui: UiStrings,
    pub by_language: BTreeMap<String, LanguageContent>,
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<T, ContentError> {
    let p = path.display().to_string();
    let text = std::fs::read_to_string(path).map_err(|source| ContentError::Io { path: p.clone(), source })?;
    serde_json::from_str(&text).map_err(|source| ContentError::Json { path: p, source })
}

impl Content {
    pub fn load(root: &Path) -> Result<Self, ContentError> {
        let languages: LanguagesFile = read_json(&root.join("languages.json"))?;
        let ui: UiStrings = read_json(&root.join("ui.json"))?;
        let mut by_language = BTreeMap::new();
        for lang in languages.languages.iter().filter(|l| l.status == "active") {
            let dir = root.join(&lang.content_path);
            let mut alphabet: Alphabet = read_json(&dir.join("alphabet.json"))?;
            let mut words: WordList = read_json(&dir.join("words.json"))?;
            link_audio_files(&dir.join("audio"), &mut alphabet, &mut words);
            // Meningar och sagor är valfria filer.
            let optional = |name: &str| dir.join(name).is_file();
            let mut sentences: SentenceList = if optional("sentences.json") {
                read_json(&dir.join("sentences.json"))?
            } else {
                SentenceList { language: lang.code.clone(), sentences: vec![] }
            };
            let mut stories: StoryList = if optional("stories.json") {
                read_json(&dir.join("stories.json"))?
            } else {
                StoryList { language: lang.code.clone(), stories: vec![] }
            };
            // Utan path.json blir stigen alfabetet i grupper om fyra.
            let path: LearningPath = if optional("path.json") {
                read_json(&dir.join("path.json"))?
            } else {
                default_path(&lang.code, &alphabet)
            };
            let audio_dir = dir.join("audio");
            for s in sentences.sentences.iter_mut().filter(|s| s.audio.is_none()) {
                s.audio = find_audio(&audio_dir, &format!("sentence-{}", s.id));
            }
            for s in stories.stories.iter_mut().filter(|s| s.audio.is_none()) {
                s.audio = find_audio(&audio_dir, &format!("story-{}", s.id));
            }
            by_language.insert(lang.code.clone(), LanguageContent { alphabet, words, sentences, stories, path });
        }
        let content = Content { root: root.to_path_buf(), languages, ui, by_language };
        content.validate()?;
        Ok(content)
    }

    pub fn validate(&self) -> Result<(), ContentError> {
        let invalid = |m: String| Err(ContentError::Invalid(m));
        if self.by_language.is_empty() {
            return invalid("inget aktivt språk".into());
        }
        for (code, lc) in &self.by_language {
            if lc.alphabet.language != *code || lc.words.language != *code {
                return invalid(format!("{code}: språkkod i filerna stämmer inte"));
            }
            let mut ids = HashSet::new();
            let mut orders = HashSet::new();
            for l in &lc.alphabet.letters {
                if l.char.chars().count() != 1 {
                    return invalid(format!("{code}: bokstaven {} måste vara exakt ett tecken", l.id));
                }
                if !ids.insert(l.id.as_str()) {
                    return invalid(format!("{code}: dubblett-id {}", l.id));
                }
                if !orders.insert(l.order) {
                    return invalid(format!("{code}: dubblett-ordning {}", l.order));
                }
                if !matches!(l.review.as_str(), "ok" | "needs_review") {
                    return invalid(format!("{code}: okänd granskningsstatus för {}", l.id));
                }
            }
            let n = lc.alphabet.letters.len() as u32;
            if (1..=n).any(|o| !orders.contains(&o)) {
                return invalid(format!("{code}: ordningen måste vara 1..{n} utan luckor"));
            }
            let cats: HashSet<&str> = lc.words.categories.iter().map(|c| c.id.as_str()).collect();
            let mut wids = HashSet::new();
            for w in &lc.words.words {
                if !wids.insert(w.id.as_str()) {
                    return invalid(format!("{code}: dubblett-ord-id {}", w.id));
                }
                if !cats.contains(w.category.as_str()) {
                    return invalid(format!("{code}: okänd kategori {} för {}", w.category, w.id));
                }
                if w.word.trim().is_empty() || w.translit.trim().is_empty() {
                    return invalid(format!("{code}: ord {} saknar text", w.id));
                }
                if let Some(v) = &w.vowelled {
                    if strip_vowel_marks(v) != w.word {
                        return invalid(format!("{code}: vokaliserade ordet för {} har andra bokstäver än ordet", w.id));
                    }
                }
            }
            if lc.path.language != *code {
                return invalid(format!("{code}: språkkod i path.json stämmer inte"));
            }
            let mut unit_ids = HashSet::new();
            let mut path_letters = HashSet::new();
            for u in &lc.path.units {
                if !unit_ids.insert(u.id.as_str()) || !valid_slug(&u.id) || u.letters.is_empty() {
                    return invalid(format!("{code}: ogiltig, tom eller dubblett-enhet {} på lärstigen", u.id));
                }
                for l in &u.letters {
                    if !ids.contains(l.as_str()) {
                        return invalid(format!("{code}: okänd bokstav {l} på lärstigen"));
                    }
                    if !path_letters.insert(l.as_str()) {
                        return invalid(format!("{code}: bokstaven {l} finns två gånger på lärstigen"));
                    }
                }
            }
            if !lc.path.units.is_empty() && path_letters.len() != ids.len() {
                return invalid(format!("{code}: lärstigen måste ta med alla {} bokstäver", ids.len()));
            }
            let known_word = |item: &str| item.strip_prefix("word:").is_some_and(|id| wids.contains(id));
            let mut sids = HashSet::new();
            for s in &lc.sentences.sentences {
                if !sids.insert(s.id.as_str()) || !valid_slug(&s.id) {
                    return invalid(format!("{code}: ogiltigt eller dubblett-menings-id {}", s.id));
                }
                if s.words.len() < 2 || s.words.iter().any(|w| w.trim().is_empty()) {
                    return invalid(format!("{code}: meningen {} måste ha minst två ord", s.id));
                }
                if !matches!(s.level.as_str(), "6-9" | "10-15") {
                    return invalid(format!("{code}: okänd nivå för meningen {}", s.id));
                }
            }
            let mut stids = HashSet::new();
            for st in &lc.stories.stories {
                if !stids.insert(st.id.as_str()) || !valid_slug(&st.id) {
                    return invalid(format!("{code}: ogiltigt eller dubblett-sago-id {}", st.id));
                }
                if !matches!(st.kind.as_str(), "story" | "song") || st.lines.is_empty() {
                    return invalid(format!("{code}: sagan {} har okänd typ eller saknar rader", st.id));
                }
                for w in st.lines.iter().flat_map(|l| &l.words) {
                    if w.text.trim().is_empty() {
                        return invalid(format!("{code}: tomt ord i {}", st.id));
                    }
                    if let Some(item) = &w.item_id {
                        if !known_word(item) {
                            return invalid(format!("{code}: {} i {} finns inte i ordlistan", item, st.id));
                        }
                    }
                    if let (Some(a), Some(b)) = (w.start, w.end) {
                        if a < 0.0 || b < a {
                            return invalid(format!("{code}: ogiltig tid för \"{}\" i {}", w.text, st.id));
                        }
                    }
                }
            }
        }
        Ok(())
    }

    pub fn language(&self, code: &str) -> Option<&LanguageContent> {
        self.by_language.get(code)
    }

    /// Kontrollerar att ett item-id (`letter:<id>`, `word:<id>`, `recording:<uuid>`,
    /// `sentence:<id>`, `story:<id>`) är välformat och, för bokstäver/ord, finns i innehållet.
    pub fn is_known_item(&self, language: &str, item_id: &str) -> bool {
        let Some((kind, id)) = item_id.split_once(':') else { return false };
        if id.is_empty() || id.len() > 80 {
            return false;
        }
        let Some(lc) = self.language(language) else { return false };
        match kind {
            "letter" => lc.alphabet.letters.iter().any(|l| l.id == id),
            "word" => lc.words.words.iter().any(|w| w.id == id),
            "recording" => uuid::Uuid::parse_str(id).is_ok(),
            "sentence" => lc.sentences.sentences.iter().any(|s| s.id == id),
            "story" => lc.stories.stories.iter().any(|s| s.id == id),
            "mark" => VOWEL_MARKS.contains(&id),
            // Bokstavsvägen: ett stopp är en bokstav eller ett vokaltecken.
            "test" => is_stop(lc, id),
            "lesson" => match id.rsplit_once(':') {
                Some((stop, n)) => is_stop(lc, stop) && matches!(n.parse::<u8>(), Ok(1..=MAX_LESSONS)),
                None => false,
            },
            _ => false,
        }
    }

    /// Antal objekt som fortfarande behöver granskas av modersmålstalare.
    pub fn review_backlog(&self) -> usize {
        self.by_language
            .values()
            .map(|lc| {
                lc.alphabet.letters.iter().filter(|l| l.review != "ok").count()
                    + lc.words.words.iter().filter(|w| w.review != "ok").count()
                    + lc.sentences.sentences.iter().filter(|s| s.review != "ok").count()
                    + lc.stories.stories.iter().filter(|s| s.review != "ok").count()
                    + usize::from(lc.path.review != "ok")
            })
            .sum()
    }
}

/// Tar bort persiska/arabiska vokaltecken (U+064B–U+0652) och tatweel.
pub fn strip_vowel_marks(s: &str) -> String {
    s.chars().filter(|c| !('\u{064B}'..='\u{0652}').contains(c) && *c != '\u{0640}').collect()
}

/// Standardstig när `path.json` saknas: alfabetet i grupper om fyra.
pub fn default_path(code: &str, alphabet: &Alphabet) -> LearningPath {
    let mut letters: Vec<&Letter> = alphabet.letters.iter().collect();
    letters.sort_by_key(|l| l.order);
    LearningPath {
        language: code.to_string(),
        review: "ok".into(),
        units: letters
            .chunks(4)
            .enumerate()
            .map(|(i, chunk)| PathUnit {
                id: format!("u{}", i + 1),
                emoji: "⭐".into(),
                letters: chunk.iter().map(|l| l.id.clone()).collect(),
            })
            .collect(),
    }
}

pub const AUDIO_EXTENSIONS: [&str; 5] = ["mp3", "m4a", "ogg", "webm", "wav"];

/// Kopplar ljudfiler till innehållet via filnamn, så att den som spelar in bara
/// behöver lägga filerna i `content/<språk>/audio/`:
///  - ord:      `<ord-id>.mp3`            t.ex. `maman.mp3`
///  - bokstav:  `letter-<bokstavs-id>.mp3` t.ex. `letter-alef.mp3`
///
/// Ett uttryckligt `audio`-fält i JSON vinner alltid.
fn valid_slug(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn find_audio(audio_dir: &Path, stem: &str) -> Option<String> {
    AUDIO_EXTENSIONS
        .iter()
        .map(|ext| format!("{stem}.{ext}"))
        .find(|name| audio_dir.join(name).is_file())
}

pub fn link_audio_files(audio_dir: &Path, alphabet: &mut Alphabet, words: &mut WordList) {
    let find = |stem: &str| find_audio(audio_dir, stem);
    for l in alphabet.letters.iter_mut().filter(|l| l.audio.is_none()) {
        l.audio = find(&format!("letter-{}", l.id));
    }
    for w in words.words.iter_mut().filter(|w| w.audio.is_none()) {
        w.audio = find(&w.id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audio_files_are_linked_by_filename() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../content/fa-IR");
        let mut alphabet: Alphabet = read_json(&root.join("alphabet.json")).unwrap();
        let mut words: WordList = read_json(&root.join("words.json")).unwrap();
        let dir = std::env::temp_dir().join(format!("farsi-audio-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("maman.mp3"), b"x").unwrap();
        std::fs::write(dir.join("letter-be.m4a"), b"x").unwrap();
        std::fs::write(dir.join("baba.txt"), b"x").unwrap();
        words.words.iter_mut().find(|w| w.id == "nan").unwrap().audio = Some("eget-namn.ogg".into());

        link_audio_files(&dir, &mut alphabet, &mut words);

        let word = |id: &str| words.words.iter().find(|w| w.id == id).unwrap().audio.clone();
        assert_eq!(word("maman").as_deref(), Some("maman.mp3"));
        assert_eq!(word("baba"), None, "fel filändelse ignoreras");
        assert_eq!(word("nan").as_deref(), Some("eget-namn.ogg"), "uttryckligt fält vinner");
        assert_eq!(alphabet.letters[1].audio.as_deref(), Some("letter-be.m4a"));
        assert_eq!(alphabet.letters[0].audio, None);
        std::fs::remove_dir_all(dir).ok();
    }

    fn repo_content() -> Content {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../content");
        Content::load(&root).expect("innehållet i /content ska vara giltigt")
    }

    #[test]
    fn persian_alphabet_has_32_letters_in_order() {
        let c = repo_content();
        let fa = c.language("fa-IR").unwrap();
        assert_eq!(fa.alphabet.letters.len(), 32);
        let chars: String = fa.alphabet.letters.iter().map(|l| l.char.as_str()).collect();
        assert_eq!(chars, "ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی");
    }

    #[test]
    fn non_joining_letters_are_marked_right_joining() {
        let c = repo_content();
        let right: String = c.language("fa-IR").unwrap().alphabet.letters.iter()
            .filter(|l| l.joining == Joining::Right).map(|l| l.char.as_str()).collect();
        assert_eq!(right, "ادذرزژو");
    }

    #[test]
    fn has_at_least_20_home_words_including_brief_words() {
        let c = repo_content();
        let words = &c.language("fa-IR").unwrap().words.words;
        assert!(words.len() >= 20);
        for id in ["maman", "baba", "nan", "chai", "khale", "amoo", "madarbozorg"] {
            assert!(words.iter().any(|w| w.id == id), "saknar {id}");
        }
    }

    #[test]
    fn languages_include_dari_and_tajik_with_directions() {
        let c = repo_content();
        let get = |code: &str| c.languages.languages.iter().find(|l| l.code == code).unwrap();
        assert_eq!(get("fa-IR").direction, Direction::Rtl);
        assert_eq!(get("fa-AF").direction, Direction::Rtl);
        assert_eq!(get("tg-TJ").direction, Direction::Ltr);
        assert_eq!(get("tg-TJ").script, "Cyrl");
    }

    #[test]
    fn item_ids_are_checked_against_content() {
        let c = repo_content();
        assert!(c.is_known_item("fa-IR", "letter:alef"));
        assert!(c.is_known_item("fa-IR", "word:maman"));
        assert!(!c.is_known_item("fa-IR", "letter:nope"));
        assert!(!c.is_known_item("fa-IR", "maman"));
        assert!(!c.is_known_item("xx", "letter:alef"));
        assert!(c.is_known_item("fa-IR", "recording:3f0c1a8e-0b7e-4b8a-9a43-2d6f0c3a5b11"));
        assert!(!c.is_known_item("fa-IR", "recording:not-a-uuid"));
    }

    #[test]
    fn unreviewed_content_is_reported() {
        assert!(repo_content().review_backlog() > 0);
    }

    fn tr() -> Translations {
        Translations { sv: "x".into(), en: "x".into() }
    }

    /// Testberättelse byggd av ord som redan finns i ordlistan (inget nytt persiskt innehåll).
    fn test_story(item: &str, start: f32, end: f32) -> Story {
        Story {
            id: "test".into(), kind: "story".into(), title: "سلام".into(), title_translation: tr(), level: "6-9".into(),
            emoji: "📖".into(), audio: None, review: "needs_review".into(),
            lines: vec![StoryLine { translation: None, words: vec![
                StoryWord { text: "سلام".into(), item_id: Some("word:salam".into()), start: Some(0.0), end: Some(0.5) },
                StoryWord { text: "مامان".into(), item_id: Some(item.into()), start: Some(start), end: Some(end) },
            ] }],
        }
    }

    #[test]
    fn stories_and_sentences_are_validated() {
        let mut c = repo_content();
        let fa = c.by_language.get_mut("fa-IR").unwrap();
        fa.stories.stories.push(test_story("word:maman", 0.5, 1.0));
        fa.sentences.sentences.push(Sentence {
            id: "s1".into(), level: "10-15".into(), words: vec!["سلام".into(), "مامان".into()],
            translation: tr(), emoji: "👋".into(), audio: None, review: "needs_review".into(),
        });
        assert!(c.validate().is_ok());
        assert!(c.is_known_item("fa-IR", "story:test"));
        assert!(c.is_known_item("fa-IR", "sentence:s1"));
        assert!(!c.is_known_item("fa-IR", "story:finns-inte"));

        let fa = c.by_language.get_mut("fa-IR").unwrap();
        fa.stories.stories[0] = test_story("word:finns-inte", 0.5, 1.0);
        assert!(c.validate().is_err(), "okänt ord i saga");
        c.by_language.get_mut("fa-IR").unwrap().stories.stories[0] = test_story("word:maman", 2.0, 1.0);
        assert!(c.validate().is_err(), "slut före start");
        let fa = c.by_language.get_mut("fa-IR").unwrap();
        fa.stories.stories.clear();
        fa.sentences.sentences[0].words.truncate(1);
        assert!(c.validate().is_err(), "mening med ett ord");
    }

    #[test]
    fn missing_optional_files_give_empty_lists() {
        let c = repo_content();
        let fa = c.language("fa-IR").unwrap();
        assert_eq!(fa.stories.language, "fa-IR");
        assert_eq!(fa.sentences.language, "fa-IR");
    }

    #[test]
    fn learning_path_covers_every_letter_once_starting_with_easy_letters() {
        let c = repo_content();
        let fa = c.language("fa-IR").unwrap();
        let all: Vec<&str> = fa.path.units.iter().flat_map(|u| u.letters.iter().map(String::as_str)).collect();
        assert_eq!(all.len(), 32);
        assert_eq!(&all[..4], ["alef", "be", "dal", "mim"]);

        let mut c = repo_content();
        c.by_language.get_mut("fa-IR").unwrap().path.units[1].letters.push("alef".into());
        assert!(c.validate().is_err(), "samma bokstav två gånger");
        let mut c = repo_content();
        c.by_language.get_mut("fa-IR").unwrap().path.units[0].letters.pop();
        assert!(c.validate().is_err(), "en bokstav saknas");
        let mut c = repo_content();
        c.by_language.get_mut("fa-IR").unwrap().path.units[0].letters[0] = "nope".into();
        assert!(c.validate().is_err(), "okänd bokstav");
    }

    #[test]
    fn vowelled_words_have_the_same_letters() {
        let c = repo_content();
        let words = &c.language("fa-IR").unwrap().words.words;
        let salam = words.iter().find(|w| w.id == "salam").unwrap();
        assert_eq!(salam.vowelled.as_deref(), Some("سَلام"));
        let mut c = repo_content();
        let w = c.by_language.get_mut("fa-IR").unwrap().words.words.iter_mut().find(|w| w.id == "salam").unwrap();
        w.vowelled = Some("سَلامی".into());
        assert!(c.validate().is_err());
    }

    #[test]
    fn default_path_groups_the_alphabet_in_fours() {
        let c = repo_content();
        let p = default_path("fa-IR", &c.language("fa-IR").unwrap().alphabet);
        assert_eq!(p.units.len(), 8);
        assert_eq!(p.units[0].letters, ["alef", "be", "pe", "te"]);
        let mut c = c;
        c.by_language.get_mut("fa-IR").unwrap().path = p;
        assert!(c.validate().is_ok());
    }

    #[test]
    fn duplicate_letter_ids_are_rejected() {
        let mut c = repo_content();
        let fa = c.by_language.get_mut("fa-IR").unwrap();
        fa.alphabet.letters[1].id = "alef".into();
        assert!(c.validate().is_err());
    }
}

/// De korta vokaltecknen som har egna stopp på bokstavsvägen (zebar ـَ, zir ـِ, pish ـُ).
pub const VOWEL_MARKS: [&str; 3] = ["zebar", "zir", "pish"];
/// Flest lektioner ett stopp på vägen kan ha.
pub const MAX_LESSONS: u8 = 8;

fn is_stop(lc: &LanguageContent, id: &str) -> bool {
    VOWEL_MARKS.contains(&id) || lc.alphabet.letters.iter().any(|l| l.id == id)
}
