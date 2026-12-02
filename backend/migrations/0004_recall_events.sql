-- Minnesövningar: barnet svarar på en fråga om en bokstav eller ett ord
-- (score 100 = rätt, 0 = fel). Hur väl barnet minns varje sak (Leitner-lådor och
-- när den ska repeteras) räknas fram ur dessa händelser och lagras inte separat.
ALTER TABLE progress_events DROP CONSTRAINT progress_events_kind_check;
ALTER TABLE progress_events ADD CONSTRAINT progress_events_kind_check
    CHECK (kind IN ('letter_traced', 'word_heard', 'word_built', 'sentence_built', 'story_read', 'recall'));
