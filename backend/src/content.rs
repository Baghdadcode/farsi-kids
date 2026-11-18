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

/// Allt innehåll för ett aktivt språk.
#[derive(Debug, Clone)]
pub struct LanguageContent {
    pub alphabet: Alphabet,
    pub words: WordList,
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
            by_language.insert(lang.code.clone(), LanguageContent { alphabet, words });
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
            "sentence" | "story" => id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'),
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
            })
            .sum()
    }
}

pub const AUDIO_EXTENSIONS: [&str; 5] = ["mp3", "m4a", "ogg", "webm", "wav"];

/// Kopplar ljudfiler till innehållet via filnamn, så att den som spelar in bara
/// behöver lägga filerna i `content/<språk>/audio/`:
///  - ord:      `<ord-id>.mp3`            t.ex. `maman.mp3`
///  - bokstav:  `letter-<bokstavs-id>.mp3` t.ex. `letter-alef.mp3`
///
/// Ett uttryckligt `audio`-fält i JSON vinner alltid.
pub fn link_audio_files(audio_dir: &Path, alphabet: &mut Alphabet, words: &mut WordList) {
    let find = |stem: &str| -> Option<String> {
        AUDIO_EXTENSIONS
            .iter()
            .map(|ext| format!("{stem}.{ext}"))
            .find(|name| audio_dir.join(name).is_file())
    };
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

    #[test]
    fn duplicate_letter_ids_are_rejected() {
        let mut c = repo_content();
        let fa = c.by_language.get_mut("fa-IR").unwrap();
        fa.alphabet.letters[1].id = "alef".into();
        assert!(c.validate().is_err());
    }
}
