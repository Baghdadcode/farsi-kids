-- Ett konto per person. Kontot är den som lär sig; det finns inga profiler under kontot
-- längre och ingen vuxenspärr (PIN). Barn under 13 år kan ha ett eget konto, men bara
-- med vårdnadshavarens samtycke (GDPR art. 8), som lämnas när kontot skapas.
--
-- Befintliga konton behåller EN profils framsteg: kontoinnehavarens egen profil om den
-- finns, annars den äldsta. Övriga barnprofiler och deras framsteg tas bort.

ALTER TABLE parents RENAME TO accounts;
ALTER INDEX parents_email_lower RENAME TO accounts_email_lower;
ALTER TABLE sessions RENAME COLUMN parent_id TO account_id;
ALTER INDEX sessions_parent RENAME TO sessions_account;
ALTER TABLE recordings RENAME COLUMN parent_id TO account_id;
ALTER INDEX recordings_parent RENAME TO recordings_account;
ALTER TABLE identities RENAME COLUMN parent_id TO account_id;
ALTER INDEX identities_parent RENAME TO identities_account;

-- Vad appen kallar personen (smeknamn går bra), åldersgrupp och språk.
-- Åldersgruppen styr svårighetsgraden och om samtycke från vårdnadshavare krävs.
ALTER TABLE accounts ADD COLUMN nickname TEXT NOT NULL DEFAULT '' CHECK (char_length(nickname) <= 30);
ALTER TABLE accounts ADD COLUMN age_group TEXT NOT NULL DEFAULT '13plus' CHECK (age_group IN ('under10', '10-12', '13plus'));
ALTER TABLE accounts ADD COLUMN language_code TEXT NOT NULL DEFAULT 'fa-IR' CHECK (language_code IN ('fa-IR', 'fa-AF', 'tg-TJ'));
ALTER TABLE accounts ADD COLUMN guardian_consent_at TIMESTAMPTZ;

CREATE TEMP TABLE kept_profiles ON COMMIT DROP AS
SELECT DISTINCT ON (parent_id) id, parent_id, nickname, age_band, language_code, guardian_consent_at
FROM children
ORDER BY parent_id, (age_band = 'adult') DESC, created_at, id;

UPDATE accounts a SET
    nickname = k.nickname,
    language_code = k.language_code,
    age_group = CASE k.age_band WHEN '6-9' THEN 'under10' WHEN '10-15' THEN '10-12' ELSE '13plus' END,
    guardian_consent_at = CASE WHEN k.age_band = 'adult' THEN NULL ELSE k.guardian_consent_at END
FROM kept_profiles k WHERE k.parent_id = a.id;

ALTER TABLE accounts ADD CONSTRAINT accounts_guardian_consent CHECK (age_group = '13plus' OR guardian_consent_at IS NOT NULL);

ALTER TABLE progress_events ADD COLUMN account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
UPDATE progress_events e SET account_id = k.parent_id FROM kept_profiles k WHERE e.child_id = k.id;
DELETE FROM progress_events WHERE account_id IS NULL;
ALTER TABLE progress_events ALTER COLUMN account_id SET NOT NULL;
DROP INDEX progress_child_date;
ALTER TABLE progress_events DROP COLUMN child_id;
CREATE INDEX progress_account_date ON progress_events (account_id, local_date);

DROP TABLE children;

-- Ingen vuxenspärr längre.
ALTER TABLE accounts DROP COLUMN pin_hash;
ALTER TABLE accounts DROP COLUMN gate_failures;
ALTER TABLE accounts DROP COLUMN gate_locked_until;

-- Det man valde på registreringssidan innan man gick till Google/Apple.
ALTER TABLE oauth_states ADD COLUMN nickname TEXT NOT NULL DEFAULT '';
ALTER TABLE oauth_states ADD COLUMN age_group TEXT NOT NULL DEFAULT '13plus';
ALTER TABLE oauth_states ADD COLUMN guardian_consent BOOLEAN NOT NULL DEFAULT false;
