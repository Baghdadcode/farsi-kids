-- Datamodell för användardata. Läromedel (bokstäver, ord, sagor) ligger i /content
-- som filer och lagras inte här. Principen är minimal data: ingen riktig identitet
-- för barn, inga födelsedatum, ingen spårning.

-- Förälder/målsman: den enda som har inloggning.
CREATE TABLE parents (
    id               UUID PRIMARY KEY,
    email            TEXT NOT NULL,
    password_hash    TEXT NOT NULL,
    help_language    TEXT NOT NULL DEFAULT 'sv' CHECK (help_language IN ('sv', 'en')),
    terms_version    TEXT NOT NULL,
    terms_accepted_at TIMESTAMPTZ NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX parents_email_lower ON parents (lower(email));

-- Sessioner: bara hash av token sparas.
CREATE TABLE sessions (
    token_hash   BYTEA PRIMARY KEY,
    parent_id    UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_parent ON sessions (parent_id);

-- Barnprofil: smeknamn (pseudonym), nivå och språk. Ingen egen inloggning.
-- guardian_consent_at krävs alltid (målsmans samtycke, GDPR art. 8 för barn under 13).
CREATE TABLE children (
    id                   UUID PRIMARY KEY,
    parent_id            UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
    nickname             TEXT NOT NULL CHECK (char_length(nickname) BETWEEN 1 AND 30),
    age_band             TEXT NOT NULL CHECK (age_band IN ('6-9', '10-15')),
    language_code        TEXT NOT NULL DEFAULT 'fa-IR' CHECK (language_code IN ('fa-IR', 'fa-AF', 'tg-TJ')),
    avatar               TEXT NOT NULL DEFAULT '🦁' CHECK (char_length(avatar) <= 8),
    guardian_consent_at  TIMESTAMPTZ NOT NULL,
    consent_version      TEXT NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX children_parent ON children (parent_id);

-- Inlärningshändelser. item_id pekar på innehåll i /content (t.ex. "letter:alef").
-- local_date är barnets lokala datum (för serier/streaks).
CREATE TABLE progress_events (
    id          BIGSERIAL PRIMARY KEY,
    child_id    UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('letter_traced', 'word_heard', 'word_built', 'sentence_built', 'story_read')),
    item_id     TEXT NOT NULL CHECK (char_length(item_id) BETWEEN 1 AND 100),
    score       SMALLINT CHECK (score BETWEEN 0 AND 100),
    local_date  DATE NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX progress_child_date ON progress_events (child_id, local_date);

-- Släktläge: inspelningar av ord. Ljudet lagras i databasen så att "radera allt"
-- verkligen raderar allt (CASCADE). speaker_label är fri text, t.ex. "Khale Mina".
CREATE TABLE recordings (
    id             UUID PRIMARY KEY,
    parent_id      UUID NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
    language_code  TEXT NOT NULL DEFAULT 'fa-IR',
    item_id        TEXT CHECK (item_id IS NULL OR char_length(item_id) <= 100),
    custom_text    TEXT CHECK (custom_text IS NULL OR char_length(custom_text) <= 200),
    translit       TEXT CHECK (translit IS NULL OR char_length(translit) <= 200),
    speaker_label  TEXT NOT NULL CHECK (char_length(speaker_label) BETWEEN 1 AND 40),
    mime_type      TEXT NOT NULL,
    audio          BYTEA NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (item_id IS NOT NULL OR custom_text IS NOT NULL)
);
CREATE INDEX recordings_parent ON recordings (parent_id);
CREATE INDEX recordings_item ON recordings (parent_id, item_id);
