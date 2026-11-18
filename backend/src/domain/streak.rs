//! Serier (streaks): antal dagar i rad med minst en övning.

use chrono::{Duration, NaiveDate};
use serde::Serialize;
use std::collections::BTreeSet;
use utoipa::ToSchema;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
pub struct Streak {
    /// Pågående serie. Räknas även om barnet inte övat ännu i dag men gjorde det i går.
    pub current: u32,
    pub longest: u32,
    pub active_today: bool,
}

pub fn compute(days: impl IntoIterator<Item = NaiveDate>, today: NaiveDate) -> Streak {
    let set: BTreeSet<NaiveDate> = days.into_iter().filter(|d| *d <= today).collect();
    let active_today = set.contains(&today);

    let mut longest = 0u32;
    let mut run = 0u32;
    let mut prev: Option<NaiveDate> = None;
    for d in &set {
        run = match prev {
            Some(p) if *d - p == Duration::days(1) => run + 1,
            _ => 1,
        };
        longest = longest.max(run);
        prev = Some(*d);
    }

    let start = if active_today { Some(today) } else {
        let y = today - Duration::days(1);
        set.contains(&y).then_some(y)
    };
    let mut current = 0;
    if let Some(mut d) = start {
        while set.contains(&d) {
            current += 1;
            d -= Duration::days(1);
        }
    }
    Streak { current, longest, active_today }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn empty_history_has_no_streak() {
        assert_eq!(compute([], d("2026-11-19")), Streak { current: 0, longest: 0, active_today: false });
    }

    #[test]
    fn counts_consecutive_days_ending_today() {
        let s = compute([d("2026-11-17"), d("2026-11-18"), d("2026-11-19")], d("2026-11-19"));
        assert_eq!(s, Streak { current: 3, longest: 3, active_today: true });
    }

    #[test]
    fn streak_survives_until_end_of_today() {
        let s = compute([d("2026-11-17"), d("2026-11-18")], d("2026-11-19"));
        assert_eq!(s.current, 2);
        assert!(!s.active_today);
    }

    #[test]
    fn gap_breaks_current_but_keeps_longest() {
        let days = [d("2026-11-01"), d("2026-11-02"), d("2026-11-03"), d("2026-11-04"), d("2026-11-19")];
        let s = compute(days, d("2026-11-19"));
        assert_eq!(s.current, 1);
        assert_eq!(s.longest, 4);
    }

    #[test]
    fn missed_yesterday_resets_current() {
        let s = compute([d("2026-11-16"), d("2026-11-17")], d("2026-11-19"));
        assert_eq!(s.current, 0);
        assert_eq!(s.longest, 2);
    }

    #[test]
    fn duplicates_and_future_dates_are_ignored() {
        let s = compute([d("2026-11-19"), d("2026-11-19"), d("2026-11-25")], d("2026-11-19"));
        assert_eq!(s, Streak { current: 1, longest: 1, active_today: true });
    }
}
