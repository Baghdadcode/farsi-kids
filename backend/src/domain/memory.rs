//! Hur väl barnet minns varje bokstav och ord (repetition med ökande mellanrum).
//!
//! Varje sak ligger i en "låda" (Leitner) från 0 till 5. Ett rätt svar flyttar den
//! en låda upp, men bara en gång per dag och bara när det är dags att repetera,
//! så att det inte går att plugga in allt på en kväll. Ett fel svar flyttar den två
//! lådor ner (aldrig under 1 när barnet en gång kunnat den). Lådan avgör när saken
//! ska repeteras nästa gång: 1, 3, 7, 14 och 30 dagar.
//!
//! Lådorna lagras inte; de räknas fram ur barnets svar (händelser av typen `recall`).

use chrono::{Duration, NaiveDate};
use serde::Serialize;
use std::collections::BTreeMap;
use utoipa::ToSchema;

/// Dagar till nästa repetition för låda 0–5.
pub const INTERVAL_DAYS: [i64; 6] = [0, 1, 3, 7, 14, 30];
pub const MAX_LEVEL: u8 = 5;
/// Från den här lådan räknas saken som "sitter" (rätt på minst tre olika dagar).
pub const MASTERED_LEVEL: u8 = 3;

/// Ett svar i en minnesövning.
#[derive(Debug, Clone)]
pub struct Answer {
    pub item_id: String,
    pub date: NaiveDate,
    pub correct: bool,
}

#[derive(Debug, Clone, Serialize, ToSchema, PartialEq, Eq)]
pub struct MemoryItem {
    /// T.ex. `letter:be` eller `word:maman`.
    pub item_id: String,
    /// Låda 0–5. 0 = övas men inte rätt än, 1 = rätt en gång, 3 eller mer = sitter.
    pub level: u8,
    /// När saken ska repeteras (barnets lokala datum).
    pub due: NaiveDate,
    /// Senaste dagen barnet svarade på saken.
    pub last_seen: NaiveDate,
    pub correct: u32,
    pub wrong: u32,
}

impl MemoryItem {
    pub fn is_due(&self, today: NaiveDate) -> bool {
        self.due <= today
    }
    pub fn is_mastered(&self) -> bool {
        self.level >= MASTERED_LEVEL
    }
    pub fn is_remembered(&self) -> bool {
        self.level >= 1
    }
}

/// Spelar upp svaren i tidsordning och ger lådan för varje sak (sorterad på item-id).
pub fn replay(answers: &[Answer]) -> Vec<MemoryItem> {
    let mut items: BTreeMap<&str, MemoryItem> = BTreeMap::new();
    for a in answers {
        let item = items.entry(a.item_id.as_str()).or_insert_with(|| MemoryItem {
            item_id: a.item_id.clone(),
            level: 0,
            due: a.date,
            last_seen: a.date,
            correct: 0,
            wrong: 0,
        });
        if a.correct {
            item.correct += 1;
            // Upp en låda när det var dags (eller saken är ny); tidiga repetitioner gör inget.
            // (Efter en uppflyttning ligger nästa repetition minst en dag bort.)
            if item.level == 0 || a.date >= item.due {
                item.level = (item.level + 1).min(MAX_LEVEL);
                item.due = a.date + Duration::days(INTERVAL_DAYS[item.level as usize]);
            }
        } else {
            item.wrong += 1;
            if item.level > 0 {
                item.level = item.level.saturating_sub(2).max(1);
                item.due = a.date + Duration::days(INTERVAL_DAYS[item.level as usize]);
            } else {
                item.due = a.date;
            }
        }
        item.last_seen = a.date;
    }
    items.into_values().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 11, day).unwrap()
    }
    fn ans(item: &str, day: u32, correct: bool) -> Answer {
        Answer { item_id: item.into(), date: d(day), correct }
    }
    fn one(answers: &[Answer]) -> MemoryItem {
        let mut v = replay(answers);
        assert_eq!(v.len(), 1);
        v.remove(0)
    }

    #[test]
    fn first_right_answer_puts_item_in_box_one_due_tomorrow() {
        let m = one(&[ans("word:nan", 1, true)]);
        assert_eq!(m.level, 1);
        assert_eq!(m.due, d(2));
        assert!(m.is_remembered() && !m.is_mastered());
    }

    #[test]
    fn wrong_before_ever_right_stays_in_box_zero_and_is_due_now() {
        let m = one(&[ans("word:nan", 1, false), ans("word:nan", 1, false)]);
        assert_eq!(m.level, 0);
        assert_eq!(m.due, d(1));
        assert_eq!(m.wrong, 2);
    }

    #[test]
    fn cramming_on_one_day_only_counts_once() {
        let m = one(&[ans("letter:be", 1, true), ans("letter:be", 1, true), ans("letter:be", 1, true)]);
        assert_eq!(m.level, 1);
        assert_eq!(m.correct, 3);
    }

    #[test]
    fn reviews_on_time_climb_to_mastered_with_growing_gaps() {
        // Dag 1 → låda 1 (nästa dag 2) → låda 2 (dag 5) → låda 3 (dag 12).
        let m = one(&[ans("word:baba", 1, true), ans("word:baba", 2, true), ans("word:baba", 5, true)]);
        assert_eq!(m.level, 3);
        assert_eq!(m.due, d(12));
        assert!(m.is_mastered());
    }

    #[test]
    fn early_review_does_not_promote() {
        // Låda 2 är inte dags förrän dag 5.
        let m = one(&[ans("word:baba", 1, true), ans("word:baba", 2, true), ans("word:baba", 3, true)]);
        assert_eq!(m.level, 2);
        assert_eq!(m.due, d(5));
    }

    #[test]
    fn a_mistake_drops_two_boxes_but_not_below_one() {
        let m = one(&[ans("word:baba", 1, true), ans("word:baba", 2, true), ans("word:baba", 5, true), ans("word:baba", 12, false)]);
        assert_eq!(m.level, 1);
        assert_eq!(m.due, d(13));
        let m = one(&[ans("word:ab", 1, true), ans("word:ab", 2, false)]);
        assert_eq!(m.level, 1);
    }

    #[test]
    fn level_is_capped_at_five() {
        let days = [1, 2, 5, 12, 26, 26 + 30 + 1, 26 + 30 + 31];
        let answers: Vec<Answer> = days.iter().map(|&day| Answer {
            item_id: "word:gol".into(), date: d(1) + Duration::days(day - 1), correct: true,
        }).collect();
        assert_eq!(one(&answers).level, MAX_LEVEL);
    }

    #[test]
    fn items_are_kept_apart_and_sorted() {
        let v = replay(&[ans("word:nan", 1, true), ans("letter:be", 1, false)]);
        let ids: Vec<&str> = v.iter().map(|m| m.item_id.as_str()).collect();
        assert_eq!(ids, ["letter:be", "word:nan"]);
        assert!(v[0].is_due(d(1)));
        assert!(!v[1].is_due(d(1)) && v[1].is_due(d(2)));
    }
}
