//! Belöningar härleds ur framstegen i stället för att lagras (minimal data).

use serde::Serialize;
use utoipa::ToSchema;

#[derive(Debug, Clone, Default)]
pub struct Stats {
    pub distinct_letters_traced: u32,
    pub distinct_words_heard: u32,
    pub distinct_words_built: u32,
    pub longest_streak: u32,
}

#[derive(Debug, Clone, Serialize, ToSchema, PartialEq, Eq)]
pub struct Reward {
    pub id: &'static str,
    pub emoji: &'static str,
    pub label_sv: &'static str,
    pub label_en: &'static str,
    pub target: u32,
    pub progress: u32,
    pub earned: bool,
}

struct Def {
    id: &'static str,
    emoji: &'static str,
    label_sv: &'static str,
    label_en: &'static str,
    target: u32,
    metric: fn(&Stats) -> u32,
}

const DEFS: &[Def] = &[
    Def { id: "first_letter", emoji: "✏️", label_sv: "Första bokstaven", label_en: "First letter", target: 1, metric: |s| s.distinct_letters_traced },
    Def { id: "letters_8", emoji: "🌟", label_sv: "8 bokstäver", label_en: "8 letters", target: 8, metric: |s| s.distinct_letters_traced },
    Def { id: "letters_16", emoji: "🚀", label_sv: "16 bokstäver", label_en: "16 letters", target: 16, metric: |s| s.distinct_letters_traced },
    Def { id: "alphabet", emoji: "🏆", label_sv: "Hela alfabetet", label_en: "Whole alphabet", target: 32, metric: |s| s.distinct_letters_traced },
    Def { id: "words_5", emoji: "👂", label_sv: "5 ord hörda", label_en: "5 words heard", target: 5, metric: |s| s.distinct_words_heard },
    Def { id: "words_20", emoji: "🎧", label_sv: "20 ord hörda", label_en: "20 words heard", target: 20, metric: |s| s.distinct_words_heard },
    Def { id: "builder_5", emoji: "🧱", label_sv: "5 ord byggda", label_en: "5 words built", target: 5, metric: |s| s.distinct_words_built },
    Def { id: "streak_3", emoji: "🔥", label_sv: "3 dagar i rad", label_en: "3-day streak", target: 3, metric: |s| s.longest_streak },
    Def { id: "streak_7", emoji: "🌈", label_sv: "7 dagar i rad", label_en: "7-day streak", target: 7, metric: |s| s.longest_streak },
];

pub fn evaluate(stats: &Stats) -> Vec<Reward> {
    DEFS.iter()
        .map(|d| {
            let value = (d.metric)(stats);
            Reward {
                id: d.id,
                emoji: d.emoji,
                label_sv: d.label_sv,
                label_en: d.label_en,
                target: d.target,
                progress: value.min(d.target),
                earned: value >= d.target,
            }
        })
        .collect()
}

/// En stjärna per unik bokstav, unikt hört ord och unikt byggt ord.
pub fn stars(stats: &Stats) -> u32 {
    stats.distinct_letters_traced + stats.distinct_words_heard + stats.distinct_words_built
}

#[cfg(test)]
mod tests {
    use super::*;

    fn earned(stats: &Stats) -> Vec<&'static str> {
        evaluate(stats).into_iter().filter(|r| r.earned).map(|r| r.id).collect()
    }

    #[test]
    fn nothing_earned_at_start() {
        assert!(earned(&Stats::default()).is_empty());
        assert_eq!(stars(&Stats::default()), 0);
    }

    #[test]
    fn eight_letters_and_twenty_words_unlock_badges() {
        let s = Stats { distinct_letters_traced: 8, distinct_words_heard: 20, distinct_words_built: 0, longest_streak: 3 };
        assert_eq!(earned(&s), vec!["first_letter", "letters_8", "words_5", "words_20", "streak_3"]);
        assert_eq!(stars(&s), 28);
    }

    #[test]
    fn progress_is_capped_at_target() {
        let s = Stats { distinct_letters_traced: 40, ..Default::default() };
        let first = evaluate(&s).into_iter().find(|r| r.id == "first_letter").unwrap();
        assert_eq!(first.progress, 1);
    }
}
