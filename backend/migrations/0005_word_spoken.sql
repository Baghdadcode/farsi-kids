-- Barnet har sagt ett ord högt och tyckt att det lät som förebilden (eller sagt det
-- till någon hemma). Barnets egen röst spelas bara in lokalt i webbläsaren och
-- sparas aldrig; här lagras bara att ordet sades.
ALTER TABLE progress_events DROP CONSTRAINT progress_events_kind_check;
ALTER TABLE progress_events ADD CONSTRAINT progress_events_kind_check
    CHECK (kind IN ('letter_traced', 'word_heard', 'word_built', 'sentence_built', 'story_read', 'recall', 'word_spoken'));
