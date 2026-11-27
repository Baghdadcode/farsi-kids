-- Bokstavsvägen: en klar lektion (`lesson_done`, item `lesson:<stopp>:<n>`) och ett
-- sluttest (`test_done`, item `test:<stopp>`, score = andel rätt i procent).
-- Svar på frågor om vokaltecken sparas som `recall` med item `mark:<id>`.
ALTER TABLE progress_events DROP CONSTRAINT progress_events_kind_check;
ALTER TABLE progress_events ADD CONSTRAINT progress_events_kind_check
    CHECK (kind IN ('letter_traced', 'word_heard', 'word_built', 'sentence_built', 'story_read', 'recall', 'word_spoken', 'lesson_done', 'test_done'));
