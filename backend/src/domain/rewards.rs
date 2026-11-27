//! Belöningar härleds ur framstegen i stället för att lagras (minimal data).

use serde::Serialize;
use utoipa::ToSchema;

#[derive(Debug, Clone, Default)]
pub struct Stats {
    pub distinct_letters_traced: u32,
    pub distinct_words_heard: u32,
    pub distinct_words_built: u32,
    /// Ord som barnet sagt högt.
    pub distinct_words_spoken: u32,
    pub longest_streak: u32,
    /// Saker (bokstäver och ord) som barnet svarat rätt på i en minnesövning.
    pub remembered: u32,
    /// Saker som sitter: rätt på minst tre olika dagar med ökande mellanrum.
    pub mastered: u32,
    /// Klistermärken från klarade sluttest på bokstavsvägen.
    pub stickers: u32,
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
    Def { id: "speaker_5", emoji: "🗣️", label_sv: "5 ord sagda högt", label_en: "5 words said aloud", target: 5, metric: |s| s.distinct_words_spoken },
    Def { id: "remember_10", emoji: "🧠", label_sv: "10 saker i minnet", label_en: "10 things remembered", target: 10, metric: |s| s.remembered },
    Def { id: "mastered_5", emoji: "💎", label_sv: "5 saker sitter", label_en: "5 things mastered", target: 5, metric: |s| s.mastered },
    Def { id: "mastered_25", emoji: "👑", label_sv: "25 saker sitter", label_en: "25 things mastered", target: 25, metric: |s| s.mastered },
    Def { id: "sticker_1", emoji: "🏅", label_sv: "Första klistermärket", label_en: "First sticker", target: 1, metric: |s| s.stickers },
    Def { id: "sticker_all", emoji: "📒", label_sv: "Hela albumet", label_en: "The whole album", target: 35, metric: |s| s.stickers },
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

/// Stjärnor räknar vad barnet faktiskt kan, inte vad det tryckt på:
/// en per spårad bokstav och byggt ord (eget arbete), en per sak barnet svarat rätt
/// på i en minnesövning och en till när saken sitter, och fem per klarat sluttest.
/// Att bara lyssna ger inga stjärnor.
pub fn stars(stats: &Stats) -> u32 {
    stats.distinct_letters_traced + stats.distinct_words_built + stats.remembered + stats.mastered + 5 * stats.stickers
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
        let s = Stats { distinct_letters_traced: 8, distinct_words_heard: 20, longest_streak: 3, ..Default::default() };
        assert_eq!(earned(&s), vec!["first_letter", "letters_8", "words_5", "words_20", "streak_3"]);
        assert_eq!(stars(&s), 8, "att lyssna ger inga stjärnor");
    }

    #[test]
    fn stars_follow_memory() {
        let s = Stats { remembered: 12, mastered: 5, ..Default::default() };
        assert_eq!(stars(&s), 17);
        assert_eq!(earned(&s), vec!["remember_10", "mastered_5"]);
        let s = Stats { stickers: 2, ..Default::default() };
        assert_eq!(stars(&s), 10, "fem stjärnor per klistermärke");
    }

    #[test]
    fn progress_is_capped_at_target() {
        let s = Stats { distinct_letters_traced: 40, ..Default::default() };
        let first = evaluate(&s).into_iter().find(|r| r.id == "first_letter").unwrap();
        assert_eq!(first.progress, 1);
    }
}
